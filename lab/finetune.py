"""Fine-tunes a small language model with LoRA, or puts the result in Ollama.

    python finetune.py train   <run folder>     reads job.json, writes state.json, adapter/
    python finetune.py install <run folder>     merges, writes a GGUF file, gives it to Ollama

Started by agent/lab.mjs, which only passes folders it made and values it checked. Everything the
page shows is in state.json (install.json for the second one), always written whole.
SIGTERM stops cleanly between two steps.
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
MAX_NEW = 160  # length of the answers shown before and after
SHOWN = 6  # held-out questions answered before and after
HOT = 87  # °C: above, wait a little between two steps


class Stopped(BaseException):
    pass


def on_term(*_):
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


def gpu_temp():
    try:
        out = subprocess.run(["nvidia-smi", "--query-gpu=temperature.gpu", "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=5)
        return int(out.stdout.split()[0])
    except Exception:
        return None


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


def answer(model, tok, system, question, end):
    import torch

    enc = tok(chat(tok, system, question)[-6000:], add_special_tokens=False, return_tensors="pt").to(model.device)
    with torch.no_grad(), torch.autocast(model.device.type, dtype=torch.float16, enabled=model.device.type == "cuda"):
        out = model.generate(**enc, max_new_tokens=MAX_NEW, do_sample=False, temperature=None, top_p=None, top_k=None, repetition_penalty=1.05, eos_token_id=end, pad_token_id=end)
    return tok.decode(out[0][enc["input_ids"].shape[1] :], skip_special_tokens=True).strip()


def train(folder: Path):
    job = json.loads((folder / "job.json").read_text())
    st = State(folder / "state.json", status="running", phase="loading", step=0, steps=job["steps"], loss=[], evalLoss=[], eta=None, gpuTemp=gpu_temp(), error=None, answers=[], startedAt=now(), endedAt=None)
    try:
        run_training(job, folder, st)
        st.set(status="done", phase="done", eta=None, endedAt=now(), gpuTemp=gpu_temp())
    except Stopped:
        st.set(status="stopped", eta=None, endedAt=now())
    except BaseException as e:
        text = str(e).strip().split("\n")[0][:400] or type(e).__name__
        if "out of memory" in text.lower():
            text = "La carte graphique n'a pas assez de mémoire pour ce modèle avec ces textes."
        st.set(status="failed", error=text, eta=None, endedAt=now())
        raise


def run_training(job, folder, st):
    import torch
    from peft import LoraConfig, get_peft_model

    if not torch.cuda.is_available():
        raise RuntimeError("Aucune carte graphique utilisable.")
    random.seed(7)
    torch.manual_seed(7)
    tok, model = load(job, "cuda", torch.float16)
    model.config.use_cache = True
    end = tok.convert_tokens_to_ids("<|im_end|>")
    system = job["system"]
    held = job["test"][:SHOWN]

    st.set(phase="before")
    model.eval()
    answers = []
    for r in held:
        answers.append({"prompt": r["prompt"], "expected": r["answer"], "before": answer(model, tok, system, r["prompt"], end), "after": None})
        st.set(answers=answers)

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
    opt = torch.optim.AdamW(params, lr=job["lr"], weight_decay=0.01)
    steps = job["steps"]
    warm = max(1, min(20, steps // 10))
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: (s + 1) / warm if s < warm else 0.05 + 0.95 * 0.5 * (1 + math.cos(math.pi * (s - warm) / max(1, steps - warm))))
    scaler = torch.amp.GradScaler("cuda", init_scale=2.0**12)

    def loss_on(some):
        with torch.autocast("cuda", dtype=torch.float16):
            return model(**batch_of(some, end, "cuda"), use_cache=False).loss

    def evaluate(step):
        if not tests:
            return
        model.eval()
        total = weight = 0.0
        with torch.no_grad():
            for i in range(0, len(tests), 4):
                part = tests[i : i + 4]
                n = sum(sum(x != -100 for x in lab) for _, lab in part)
                total += float(loss_on(part)) * n
                weight += n
        model.train()
        st.v["evalLoss"].append({"step": step, "loss": round(total / max(1, weight), 4)})
        st.save(True)

    st.set(phase="training")
    model.train()
    evaluate(0)
    every = max(1, min(50, round(steps / 12)))
    keep = max(1, math.ceil(steps / 300))
    order: list[int] = []
    recent: list[float] = []
    size, split = job["batch"], 1
    started = time.monotonic()
    for step in range(1, steps + 1):
        while len(order) < size:
            order += random.sample(range(len(rows)), len(rows))
        picked = [rows[i] for i in order[:size]]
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
        torch.nn.utils.clip_grad_norm_(params, 1.0)
        scaler.step(opt)
        scaler.update()
        opt.zero_grad(set_to_none=True)
        sched.step()
        recent = (recent + [got])[-keep:]
        if step % keep == 0 or step == steps:
            st.v["loss"].append({"step": step, "loss": round(sum(recent) / len(recent), 4)})
        if step % 10 == 1:
            st.v["gpuTemp"] = gpu_temp()
            while (st.v["gpuTemp"] or 0) >= HOT:
                time.sleep(4)
                st.set(force=True, gpuTemp=gpu_temp())
        st.set(step=step, eta=round((time.monotonic() - started) / step * (steps - step)))
        if step % every == 0 or step == steps:
            evaluate(step)

    st.set(phase="after", eta=None)
    model.eval()
    if job["checkpoint"]:
        base = model.get_base_model()
        (getattr(base, "activation_checkpointing_disable", None) or base.gradient_checkpointing_disable)()
    for a in answers:
        a["after"] = answer(model, tok, system, a["prompt"], end)
        st.set(answers=answers)
    st.set(phase="saving")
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


def install(folder: Path):
    job = json.loads((folder / "job.json").read_text())
    order = json.loads((folder / "install-job.json").read_text())
    out = folder / "model.gguf"
    st = State(folder / "install.json", status="running", progress=0.02, name=order["name"], error=None)
    made = False
    try:
        import hashlib

        import torch
        from huggingface_hub import snapshot_download
        from peft import PeftModel

        tok, model = load(job, "cpu", torch.float32)
        model = PeftModel.from_pretrained(model, folder / "adapter").merge_and_unload()
        st.set(force=True, progress=0.2)
        source = Path(snapshot_download(job["hf"], revision=job["revision"], local_files_only=True, allow_patterns=["*.json", "*.txt"]))
        write_gguf(model, tok, source, out, order["name"], lambda p: st.set(progress=round(0.2 + 0.5 * p, 3)))
        del model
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
    {"train": train, "install": install}[sys.argv[1]](Path(sys.argv[2]).resolve())
