import type { LightMessage } from "@nocturne/shared";

/**
 * One line to the server for the keyboard lights, open only while someone uses it. Nobody waits for
 * it: a message that cannot go is forgotten, except the last picture, said again when the line is back.
 */
export class LightLine {
  private ws: WebSocket | null = null;
  private last: string | null = null;
  private lastAt = 0;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(private o: { watch?: (m: LightMessage) => void; state?: (up: boolean) => void } = {}) {
    this.open();
  }

  private open() {
    if (this.closed) return;
    const ws = (this.ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/lights/live${this.o.watch ? "?watch=1" : ""}`));
    ws.onopen = () => {
      this.tries = 0;
      this.o.state?.(true);
      if (this.last) ws.send(this.last);
    };
    if (this.o.watch) ws.onmessage = (e) => this.o.watch!(JSON.parse(String(e.data)) as LightMessage);
    ws.onclose = () => {
      if (this.ws !== ws || this.closed) return;
      this.ws = null;
      if (this.tries) this.o.state?.(false);
      this.timer = setTimeout(() => this.open(), Math.min(30_000, 1000 * 2 ** this.tries++));
    };
  }
  private say(s: string) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(s);
  }

  send(m: LightMessage) {
    const s = JSON.stringify(m);
    if ("flash" in m || "wave" in m) return this.say(s);
    if ("off" in m) {
      if (this.last) this.say(s);
      this.last = null;
      return;
    }
    // The same picture is only said again to keep it alive.
    if (s === this.last && performance.now() - this.lastAt < 60_000) return;
    this.last = s;
    this.lastAt = performance.now();
    this.say(s);
  }
  close() {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
    this.ws = null;
  }
}
