"""Fine-tunes a small language model with LoRA, or puts the result in Ollama.

    python finetune.py train   <run folder>     reads job.json, writes state.json, adapter/
                                                goes on from rest.pt when there is one
    python finetune.py install <run folder>     merges, writes a GGUF file, gives it to Ollama
    python finetune.py export  <run folder>     merges, leaves a GGUF file and its Modelfile in export/

Started by agent/lab.mjs, which only passes folders it made and values it checked. Everything the
page shows is in state.json (install.json, export.json for the others), always written whole.
SIGTERM stops cleanly between two steps, and what was learned is kept to go on later.
"""

import json
import math
import os
import random
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

MAX_TOKENS = 512  # question and answer together
MAX_NEW = 160  # longest answer written before and after
EXAM = 40  # held-out questions answered before and after: they make the score
HOT, COOL = 84, 74  # °C: the training pauses above the first, and goes on below the second


class Stopped(BaseException):
    pass


class Term:
    """During the training itself, a stop waits for the end of the step: what is kept must be whole."""

    asked = False
    patient = False


def on_term(*_):
    Term.asked = True
    if not Term.patient:
        raise Stopped


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class State:
    """A small JSON file, replaced in one go so that a reader never sees half of it."""

    def __init__(self, path: Path, **first):
        self.path = path
        self.v = first
        self.at = 0.0
        self.save(True)

    def set(self, force=False, **kv):
        self.v.update(kv)
        self.save(force or "phase" in kv or "status" in kv)

    def save(self, force=False):
        if not force and time.monotonic() - self.at < 0.8:
            return
        self.at = time.monotonic()
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.v, ensure_ascii=False))
        os.replace(tmp, self.path)


def gauges():
    """Temperature (°C), power (W) and memory (bytes) of the card; None for what it does not say."""

    def number(x):
        try:
            return float(x)
        except ValueError:
            return None

    try:
        out = subprocess.run(["nvidia-smi", "--query-gpu=temperature.gpu,power.draw,memory.used", "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=5)
        t, w, m = ([number(x) for x in out.stdout.strip().split("\n")[0].split(",")] + [None] * 3)[:3]
        return {"temp": None if t is None else int(t), "power": w, "memory": None if m is None else int(m * 1048576)}
    except Exception:
        return {"temp": None, "power": None, "memory": None}


def gpu_temp():
    return gauges()["temp"]


class Guard:
    """Pauses the training while the card is too hot, or, at night, while the machine is wanted elsewhere."""

    def __init__(self, st, job):
        self.st = st
        self.hot, self.cool = job.get("hot", HOT), job.get("cool", COOL)
        self.gentle = bool(job.get("gentle"))
        self.waited = 0.0
        self.last = gauges()
        if self.gentle:
            os.nice(10)

    def why(self, paused):
        self.last = gauges()
        t = self.st.v["gpuTemp"] = self.last["temp"]
        if t is not None:
            self.st.v["heat"] = (self.st.v["heat"] + [t])[-120:]
            if t >= (self.cool if paused == "heat" else self.hot):
                return "heat"
        if self.gentle and os.getloadavg()[0] > (os.cpu_count() or 1) * (0.6 if paused == "busy" else 0.85):
            return "busy"
        return None

    def check(self):
        why = self.why(None)
        if not why:
            return
        since = time.monotonic()
        while why and not Term.asked:
            self.st.set(force=True, paused=why)
            time.sleep(3)
            why = self.why(why)
        self.waited += time.monotonic() - since
        self.st.set(force=True, paused=None)


def changes(model):
    """How much each layer was changed by its adapters: size of the change over size of the frozen weights."""
    import torch
    from peft.tuners.lora import LoraLayer

    keys, deltas = [], []
    if not hasattr(model, "_frozen_sizes"):
        model._frozen_sizes = {}  # they never move: measured once
    frozen = model._frozen_sizes
    with torch.no_grad():
        for name, m in model.named_modules():
            if not isinstance(m, LoraLayer) or ".layers." not in name:
                continue
            a = m.lora_A["default"].weight.float()
            b = m.lora_B["default"].weight.float()
            # |BA|² without writing the big matrix.
            deltas.append(((b.T @ b) * (a @ a.T)).sum() * m.scaling["default"] ** 2)
            keys.append((int(name.split(".layers.", 1)[1].split(".", 1)[0]), "attention" if "self_attn" in name else "memory", name))
            if name not in frozen:
                frozen[name] = float(m.get_base_layer().weight.float().pow(2).sum())
        values = torch.stack(deltas).tolist() if deltas else []
    sums: dict[tuple[int, str], list[float]] = {}
    for (layer, kind, name), d in zip(keys, values):
        part = sums.setdefault((layer, kind), [0.0, 0.0])
        part[0] += d
        part[1] += frozen[name]
    n = 1 + max((k[0] for k in sums), default=-1)
    of = lambda i, k: round(math.sqrt(max(0.0, sums[i, k][0]) / sums[i, k][1]) * 100, 4) if (i, k) in sums else 0
    return {k: [of(i, k) for i in range(n)] for k in ("attention", "memory")}


def load(job, device, dtype):
    from transformers import AutoModelForCausalLM, AutoTokenizer

    where = {"revision": job["revision"], "trust_remote_code": False}
    tok = AutoTokenizer.from_pretrained(job["hf"], **where)
    model = AutoModelForCausalLM.from_pretrained(job["hf"], dtype=dtype, use_safetensors=True, **where)
    return tok, model.to(device)


def chat(tok, system, question):
    """The exact text the model reads before it answers."""
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": question}]
    return tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)


def default_system(tok):
    """What the chat template says when no instruction is given: Ollama must say the same."""
    text = tok.apply_chat_template([{"role": "user", "content": "x"}], tokenize=False)
    start = "<|im_start|>system\n"
    return text.split(start, 1)[1].split("<|im_end|>", 1)[0] if text.startswith(start) else ""


def encode(tok, system, row, end):
    head = tok(chat(tok, system, row["prompt"]), add_special_tokens=False)["input_ids"]
    tail = tok(row["answer"].strip(), add_special_tokens=False)["input_ids"] + [end]
    if len(tail) > MAX_TOKENS - 32:
        tail = tail[: MAX_TOKENS - 32]
    head = head[-(MAX_TOKENS - len(tail)) :]
    return head + tail, [-100] * len(head) + tail


def batch_of(rows, pad, device):
    import torch

    n = max(len(i) for i, _ in rows)
    ids = torch.tensor([i + [pad] * (n - len(i)) for i, _ in rows], device=device)
    labels = torch.tensor([lab + [-100] * (n - len(lab)) for _, lab in rows], device=device)
    mask = torch.tensor([[1] * len(i) + [0] * (n - len(i)) for i, _ in rows], device=device)
    return {"input_ids": ids, "attention_mask": mask, "labels": labels}


def losses_of(model, rows, pad):
    """How badly each example is still known: the mean error on the words of its answer."""
    import torch

    out = []
    with torch.no_grad(), torch.autocast(model.device.type, dtype=torch.float16, enabled=model.device.type == "cuda"):
        for i in range(0, len(rows), 4):
            b = batch_of(rows[i : i + 4], pad, model.device)
            labels = b.pop("labels")[:, 1:]
            logits = model(**b, use_cache=False).logits[:, :-1]
            for line, want in zip(logits, labels):
                on = want != -100
                out.append(float(torch.nn.functional.cross_entropy(line[on].float(), want[on])))
    return out


def answers_to(model, tok, system, questions, end, longest, each):
    """Greedy answers, eight questions at a time; `each` hears about every one of them, and how sure it was."""
    import torch
    from transformers import LogitsProcessor, LogitsProcessorList

    class Sure(LogitsProcessor):
        """Listens without touching: the chance given to the word that will be chosen."""

        def __init__(self):
            self.steps = []

        def __call__(self, input_ids, scores):
            self.steps.append(torch.log_softmax(scores.float(), -1).max(-1).values)
            return scores

    tok.padding_side = "left"
    if tok.pad_token_id is None:
        tok.pad_token_id = end
    for i in range(0, len(questions), 8):
        texts = [chat(tok, system, q)[-6000:] for q in questions[i : i + 8]]
        enc = tok(texts, add_special_tokens=False, return_tensors="pt", padding=True).to(model.device)
        sure = Sure()
        with torch.no_grad(), torch.autocast(model.device.type, dtype=torch.float16, enabled=model.device.type == "cuda"):
            out = model.generate(**enc, max_new_tokens=longest, do_sample=False, temperature=None, top_p=None, top_k=None, repetition_penalty=1.05, eos_token_id=end, pad_token_id=tok.pad_token_id, logits_processor=LogitsProcessorList([sure]))
        chances = torch.stack(sure.steps, 1).tolist()
        for k, line in enumerate(out):
            said = line[enc["input_ids"].shape[1] :]
            n = (said == end).nonzero()
            n = int(n[0]) + 1 if len(n) else len(said)
            known = chances[k][:n]
            each(i + k, tok.decode(said, skip_special_tokens=True).strip(), round(math.exp(sum(known) / max(1, len(known))), 3))


def train(folder: Path):
    job = json.loads((folder / "job.json").read_text())
    first = dict(status="running", phase="loading", step=0, steps=job["steps"], loss=[], evalLoss=[], track=[], eta=None, gpuTemp=gpu_temp(), heat=[], paused=None, exam=False, examDone=0, examTotal=0, seen=0, speed=None, arch=None, change=None, reading=None, kept=None, error=None, answers=[], hard=None, sure=None, pace=None, resume=None, startedAt=now(), endedAt=None)
    if (folder / "rest.pt").exists():
        try:
            old = json.loads((folder / "state.json").read_text())
            first |= {k: old[k] for k in ("step", "loss", "evalLoss", "track", "heat", "seen", "arch", "change", "answers", "resume", "startedAt") if k in old}
        except (OSError, ValueError):
            pass
    st = State(folder / "state.json", **first)
    try:
        run_training(job, folder, st)
        (folder / "rest.pt").unlink(missing_ok=True)
        st.set(status="done", phase="done", resume=None, eta=None, endedAt=now(), gpuTemp=gpu_temp())
    except Stopped:
        st.set(status="stopped", eta=None, paused=None, exam=False, endedAt=now())
    except BaseException as e:
        text = str(e).strip().split("\n")[0][:400] or type(e).__name__
        if "out of memory" in text.lower():
            text = "La carte graphique n'a pas assez de mémoire pour ce modèle avec ces textes."
        st.set(status="failed", error=text, eta=None, paused=None, exam=False, endedAt=now())
        raise


def run_training(job, folder, st):
    import torch
    from peft import LoraConfig, get_peft_model, get_peft_model_state_dict, set_peft_model_state_dict

    if not torch.cuda.is_available():
        raise RuntimeError("Aucune carte graphique utilisable.")
    random.seed(7)
    torch.manual_seed(7)
    tok, model = load(job, "cuda", torch.float16)
    model.config.use_cache = True
    end = tok.convert_tokens_to_ids("<|im_end|>")
    system = job["system"]
    held = job["test"][:EXAM]
    questions = [r["prompt"] for r in held]
    lengths = [len(tok(r["answer"], add_special_tokens=False)["input_ids"]) for r in job["train"] + held]
    longest = min(MAX_NEW, max(16, int(max(lengths) * 1.4) + 4))
    guard = Guard(st, job)
    rest = None
    if (folder / "rest.pt").exists():
        rest = torch.load(folder / "rest.pt", map_location="cpu", weights_only=True)
    c = model.config
    st.v["arch"] = {"layers": c.num_hidden_layers, "hidden": c.hidden_size, "heads": c.num_attention_heads, "words": c.vocab_size, "frozen": sum(p.numel() for p in model.parameters()), "added": 0}

    model.eval()
    sure: list[float] = [0.0] * len(held)
    answers = [{"prompt": r["prompt"], "expected": r["answer"], "before": "", "after": None} for r in held]

    def told(key):
        def each(i, text, chance):
            answers[i][key] = text
            sure[i] = chance
            st.set(answers=answers[: i + 1] if key == "before" else answers, examDone=i + 1, gpuTemp=gpu_temp() if i % 8 == 0 else st.v["gpuTemp"])

        return each

    done = {a["prompt"]: a["before"] for a in st.v["answers"]} if rest else {}
    if rest and all(q in done for q in questions):
        for a in answers:
            a["before"] = done[a["prompt"]]
        st.set(answers=answers, examTotal=len(held))
    else:
        st.set(phase="before", examTotal=len(held), examDone=0)
        answers_to(model, tok, system, questions, end, longest, told("before"))

    rows = [encode(tok, system, r, end) for r in job["train"]]
    tests = [encode(tok, system, r, end) for r in job["test"][:64]]
    model = get_peft_model(
        model,
        LoraConfig(r=job["rank"], lora_alpha=job["rank"] * 2, lora_dropout=0.05, bias="none", task_type="CAUSAL_LM", target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]),
    )  # the small added matrices stay in 32 bits, the frozen model in 16
    if job["checkpoint"]:
        model.enable_input_require_grads()
        base = model.get_base_model()
        (getattr(base, "activation_checkpointing_enable", None) or base.gradient_checkpointing_enable)()
    params = [p for p in model.parameters() if p.requires_grad]
    st.v["arch"]["added"] = sum(p.numel() for p in params)
    opt = torch.optim.AdamW(params, lr=job["lr"], weight_decay=0.01, fused=True)
    steps = job["steps"]
    warm = max(1, min(20, steps // 10))
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: (s + 1) / warm if s < warm else 0.05 + 0.95 * 0.5 * (1 + math.cos(math.pi * (s - warm) / max(1, steps - warm))))
    scaler = torch.amp.GradScaler("cuda", init_scale=2.0**12)

    def loss_on(some):
        with torch.autocast("cuda", dtype=torch.float16):
            return model(**batch_of(some, end, "cuda"), use_cache=False).loss

    best = {"loss": math.inf, "step": 0, "weights": None}

    def evaluate(step):
        if not tests:
            return
        st.set(force=True, exam=True)
        model.eval()
        total = weight = 0.0
        with torch.no_grad():
            for i in range(0, len(tests), 4):
                part = tests[i : i + 4]
                n = sum(sum(x != -100 for x in lab) for _, lab in part)
                total += float(loss_on(part)) * n
                weight += n
        model.train()
        got = total / max(1, weight)
        st.v["evalLoss"].append({"step": step, "loss": round(got, 4)})
        if step and got < best["loss"]:
            best.update(loss=got, step=step, weights={k: v.detach().cpu().clone() for k, v in get_peft_model_state_dict(model).items()})
        st.set(force=True, exam=False)

    def keep_rest(step):
        """Everything needed to go on from here, written whole or not at all."""
        tmp = folder / "rest.new"
        torch.save({"step": step, "weights": {k: v.detach().cpu() for k, v in get_peft_model_state_dict(model).items()}, "opt": opt.state_dict(), "sched": sched.state_dict(), "scaler": scaler.state_dict(), "order": order, "best": best, "tokens": tokens, "spent": spent()}, tmp)
        os.replace(tmp, folder / "rest.pt")
        st.v["resume"] = step

    first = 1
    order: list[int] = []
    tokens, before = 0, 0.0  # read so far, and the seconds of the parts before a cut
    if rest:
        set_peft_model_state_dict(model, rest["weights"])
        opt.load_state_dict(rest["opt"])
        sched.load_state_dict(rest["sched"])
        scaler.load_state_dict(rest["scaler"])
        best, order, first, tokens, before = rest["best"], rest["order"], rest["step"] + 1, rest["tokens"], rest["spent"]
        random.seed(7 + first)
        for key in ("loss", "evalLoss", "track"):  # what came after the last thing kept did not happen
            st.v[key] = [p for p in st.v[key] if p["step"] < first]
        del rest
    st.set(phase="training", step=first - 1)
    model.train()
    if first == 1:
        evaluate(0)
    every = max(1, min(50, round(steps / 12)))
    keep = max(1, math.ceil(steps / 300))
    look = max(1, steps // 60)
    save_every = max(10, steps // 10)
    recent: list[float] = []
    Term.patient = True
    size, split = job["batch"], 1
    started = time.monotonic()
    spent = lambda: before + time.monotonic() - started - guard.waited
    window: list[tuple[float, int]] = []  # when, tokens read: the real speed
    for step in range(first, steps + 1):
        while len(order) < size:
            order += random.sample(range(len(rows)), len(rows))
        picked = [rows[i] for i in order[:size]]
        shown = job["train"][order[0]]
        st.v["reading"] = {"prompt": shown["prompt"][:140], "answer": shown["answer"][:90]}
        order = order[size:]
        while True:
            try:
                got = 0.0
                for k in range(split):
                    part = picked[k::split]
                    if part:
                        loss = loss_on(part) * len(part) / len(picked)
                        scaler.scale(loss).backward()
                        got += float(loss.detach())
                break
            except torch.OutOfMemoryError:
                opt.zero_grad(set_to_none=True)
                torch.cuda.empty_cache()
                if split >= size:
                    raise
                split *= 2
        if not math.isfinite(got):
            raise RuntimeError("L'erreur est devenue infinie : baisse la vitesse d'apprentissage.")
        scaler.unscale_(opt)
        grad = float(torch.nn.utils.clip_grad_norm_(params, 1.0))
        lr = sched.get_last_lr()[0]
        scaler.step(opt)
        scaler.update()
        opt.zero_grad(set_to_none=True)
        sched.step()
        recent = (recent + [got])[-keep:]
        if step % keep == 0 or step == steps:
            st.v["loss"].append({"step": step, "loss": round(sum(recent) / len(recent), 4)})
        at = time.monotonic()
        read = sum(len(i) for i, _ in picked)
        tokens += read
        window = (window + [(at, read)])[-12:]
        if len(window) > 2:
            st.v["speed"] = round(sum(n for _, n in window[1:]) / max(1e-3, window[-1][0] - window[0][0]))
        st.v["seen"] += len(picked)
        if step % look == 0 or step == steps:
            st.v["change"] = changes(model)
        if step % 5 == 1:
            guard.check()
            if guard.waited:
                window = []
        if step % keep == 0 or step == steps:
            # The first steps of a mixed-precision training can overflow, and are then skipped: no size to show.
            st.v["track"].append({"step": step, "lr": lr, "grad": round(grad, 3) if math.isfinite(grad) else 0, "speed": st.v["speed"], **guard.last})
        st.set(step=step, eta=round(spent() / step * (steps - step)))
        if step % every == 0 or step == steps:
            evaluate(step)
        if Term.asked:
            keep_rest(step)
            raise Stopped
        if step % save_every == 0 and step < steps:
            keep_rest(step)
    Term.patient = False
    st.v["pace"] = {"speed": round(tokens / max(1e-3, spent())), "seconds": round(spent())}

    # The last step is not always the best: what the test liked most is what is kept.
    if best["weights"] and best["step"] != steps:
        set_peft_model_state_dict(model, best["weights"])
        st.v["change"] = changes(model)
    st.set(phase="after", eta=None, speed=None, reading=None, kept=best["step"] or steps, examDone=0)
    model.eval()
    if job["checkpoint"]:
        base = model.get_base_model()
        (getattr(base, "activation_checkpointing_disable", None) or base.gradient_checkpointing_disable)()
    # The examples it still knows worst: often a wrong answer, or one that contradicts another.
    some = random.sample(range(len(rows)), min(400, len(rows)))
    known = sorted(zip(losses_of(model, [rows[i] for i in some], end), some), reverse=True)[:12]
    st.v["hard"] = [{"prompt": job["train"][i]["prompt"][:400], "answer": job["train"][i]["answer"][:300], "loss": round(v, 3)} for v, i in known]
    model.config.use_cache = True
    answers_to(model, tok, system, questions, end, longest, told("after"))
    st.set(phase="saving", sure=sure)
    model.save_pretrained(folder / "adapter")


# ── Ollama ──

# Ollama asks for its own template language; this one writes what the tokenizer's template writes.
TEMPLATE = """{{- if .System }}<|im_start|>system
{{ .System }}<|im_end|>
{{ end }}{{- range .Messages }}{{- if ne .Role "system" }}<|im_start|>{{ .Role }}
{{ .Content }}<|im_end|>
{{ end }}{{- end }}<|im_start|>assistant
"""


def write_gguf(model, tok, source: Path, out: Path, name: str, on_tensor):
    """The merged model in the file format of llama.cpp: 8 bits for the matrices, 32 for the rest."""
    import gguf
    import numpy as np
    import torch

    c = model.config
    arch = {"qwen2": gguf.MODEL_ARCH.QWEN2, "llama": gguf.MODEL_ARCH.LLAMA}[c.model_type]
    w = gguf.GGUFWriter(out, gguf.MODEL_ARCH_NAMES[arch])
    heads, kv = c.num_attention_heads, c.num_key_value_heads
    w.add_name(name)
    w.add_block_count(c.num_hidden_layers)
    w.add_context_length(c.max_position_embeddings)
    w.add_embedding_length(c.hidden_size)
    w.add_feed_forward_length(c.intermediate_size)
    w.add_head_count(heads)
    w.add_head_count_kv(kv)
    w.add_layer_norm_rms_eps(c.rms_norm_eps)
    w.add_rope_freq_base(float((getattr(c, "rope_parameters", None) or {}).get("rope_theta") or getattr(c, "rope_theta", 10000.0)))
    if c.model_type == "llama":
        w.add_rope_dimension_count(c.hidden_size // heads)
        w.add_vocab_size(c.vocab_size)
    w.add_file_type(gguf.LlamaFileType.MOSTLY_Q8_0)
    w.add_quantization_version(gguf.GGML_QUANT_VERSION)

    byid = {i: t for t, i in tok.get_vocab().items()}
    added = tok.added_tokens_decoder
    tokens, kinds = [], []
    for i in range(c.vocab_size):
        if i not in byid:
            tokens.append(f"[PAD{i}]")
            kinds.append(gguf.TokenType.UNUSED)
        else:
            tokens.append(byid[i])
            kinds.append(gguf.TokenType.NORMAL if i not in added else gguf.TokenType.CONTROL if added[i].special else gguf.TokenType.USER_DEFINED)
    w.add_tokenizer_model("gpt2")
    w.add_tokenizer_pre({"qwen2": "qwen2", "llama": "smollm"}[c.model_type])
    w.add_token_list(tokens)
    w.add_token_types(kinds)
    special = gguf.SpecialVocab(source, load_merges=True)
    special.chat_template = None
    special.add_to_gguf(w)

    def permute(t, n):  # llama.cpp orders the rotary halves of Llama models differently
        return t.reshape(n, 2, t.shape[0] // n // 2, *t.shape[1:]).swapaxes(1, 2).reshape(t.shape)

    names = gguf.get_tensor_name_map(arch, c.num_hidden_layers)
    weights = model.state_dict()
    for k, (key, t) in enumerate(weights.items()):
        if key.endswith("rotary_emb.inv_freq") or (key == "lm_head.weight" and c.tie_word_embeddings):
            continue
        new = names.get_name(key, try_suffixes=(".weight", ".bias"))
        if not new:
            raise RuntimeError(f"unknown tensor {key}")
        t = t.to(torch.float32).cpu()
        if c.model_type == "llama" and key.endswith(("q_proj.weight", "k_proj.weight")):
            t = permute(t, heads if key.endswith("q_proj.weight") else kv)
        a = t.contiguous().numpy()
        if a.ndim >= 2 and a.shape[-1] % 32 == 0:
            kind = gguf.GGMLQuantizationType.Q8_0
            a = gguf.quants.quantize(a, kind)
            w.add_tensor(new, a, raw_dtype=kind)
        else:
            w.add_tensor(new, a.astype(np.float32))
        on_tensor((k + 1) / len(weights))
    w.write_header_to_file()
    w.write_kv_data_to_file()
    w.write_tensors_to_file()
    w.close()


def ollama(url, path, payload=None, data=None, method="POST", timeout=600):
    body = json.dumps(payload).encode() if payload is not None else data
    req = urllib.request.Request(url + path, data=body, method=method)
    if payload is not None:
        req.add_header("content-type", "application/json")
    elif data is not None:
        req.add_header("content-type", "application/octet-stream")
        req.add_header("content-length", str(os.fstat(data.fileno()).st_size))
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        try:
            why = json.loads(e.read()).get("error", "")
        except Exception:
            why = ""
        raise RuntimeError(f"Ollama : {why or e.code}") from None


def merged(job, folder, out, name, st, share):
    """The base model with what was learned, in one GGUF file; the first `share` of the progress."""
    import torch
    from huggingface_hub import snapshot_download
    from peft import PeftModel

    tok, model = load(job, "cpu", torch.float32)
    model = PeftModel.from_pretrained(model, folder / "adapter").merge_and_unload()
    st.set(force=True, progress=round(share * 0.28, 3))
    source = Path(snapshot_download(job["hf"], revision=job["revision"], local_files_only=True, allow_patterns=["*.json", "*.txt"]))
    write_gguf(model, tok, source, out, name, lambda p: st.set(progress=round(share * (0.28 + 0.72 * p), 3)))
    return tok


def export(folder: Path):
    """For llama.cpp, or for Ollama on another machine."""
    job = json.loads((folder / "job.json").read_text())
    name = json.loads((folder / "export-job.json").read_text())["name"]
    st = State(folder / "export.json", status="running", progress=0.02, error=None, file=None, size=0)
    out = folder / "export"
    out.mkdir(exist_ok=True)
    file = out / f"{name}.gguf"
    try:
        tok = merged(job, folder, file.with_suffix(".part"), name, st, 0.97)
        system = job["system"] or default_system(tok)
        quoted = system.replace('"' * 3, "'" * 3)
        (out / "Modelfile").write_text(f'FROM ./{file.name}\nTEMPLATE """{TEMPLATE}"""\nSYSTEM """{quoted}"""\nPARAMETER stop "<|im_end|>"\nPARAMETER stop "<|im_start|>"\nPARAMETER temperature 0.3\nPARAMETER repeat_penalty 1.05\nPARAMETER num_ctx 4096\n')
        os.replace(file.with_suffix(".part"), file)
        st.set(status="done", progress=1, file=file.name, size=file.stat().st_size)
    except BaseException as e:
        file.with_suffix(".part").unlink(missing_ok=True)
        st.set(status="stopped" if isinstance(e, Stopped) else "failed", error=None if isinstance(e, Stopped) else (str(e).strip().split("\n")[0][:400] or type(e).__name__))
        if not isinstance(e, Stopped):
            raise


def install(folder: Path):
    job = json.loads((folder / "job.json").read_text())
    order = json.loads((folder / "install-job.json").read_text())
    out = folder / "model.gguf"
    st = State(folder / "install.json", status="running", progress=0.02, name=order["name"], error=None)
    made = False
    try:
        import hashlib

        tok = merged(job, folder, out, order["name"], st, 0.7)
        with out.open("rb") as f:
            digest = "sha256:" + hashlib.file_digest(f, "sha256").hexdigest()
        st.set(force=True, progress=0.75)
        try:
            ollama(order["ollama"], f"/api/blobs/{digest}", method="HEAD")
        except RuntimeError:
            # Only when it does not have the file yet: it cuts the line on a file it knows.
            with out.open("rb") as f:
                ollama(order["ollama"], f"/api/blobs/{digest}", data=f)
        st.set(force=True, progress=0.85)
        ollama(
            order["ollama"],
            "/api/create",
            {
                "model": order["name"],
                "files": {"model.gguf": digest},
                "template": TEMPLATE,
                "system": job["system"] or default_system(tok),
                "parameters": {"stop": ["<|im_end|>", "<|im_start|>"], "temperature": 0.3, "repeat_penalty": 1.05, "num_ctx": 4096},
                "stream": False,
            },
        )
        made = True
        st.set(force=True, progress=0.93)
        # It is installed only if it answers.
        r = json.loads(ollama(order["ollama"], "/api/generate", {"model": order["name"], "prompt": (job["test"] or job["train"])[0]["prompt"], "stream": False, "options": {"num_predict": 40}, "keep_alive": "1m"}))
        if not r.get("response", "").strip():
            raise RuntimeError("Ollama a pris le modèle, mais il ne répond rien.")
        st.set(status="done", progress=1)
    except BaseException as e:
        if made:
            try:
                ollama(order["ollama"], "/api/delete", {"model": order["name"]}, method="DELETE")
            except Exception:
                pass
        st.set(status="stopped" if isinstance(e, Stopped) else "failed", error=None if isinstance(e, Stopped) else (str(e).strip().split("\n")[0][:400] or type(e).__name__))
        if not isinstance(e, Stopped):
            raise
    finally:
        out.unlink(missing_ok=True)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, on_term)
    {"train": train, "install": install, "export": export}[sys.argv[1]](Path(sys.argv[2]).resolve())
