/** Keyboard lights: what goes to a keyboard, and what the "Lumières" page shows. Keys are KeyboardEvent.code. */

export interface LightPicture {
  keys: Record<string, string>;
  /** The keys that are not named. */
  base: string;
}
/** A short light over the picture; the whole keyboard without `keys`. */
export interface LightFlash {
  color: string;
  ms: number;
  keys?: string[];
}
/** A ring that spreads from a key; from the middle without `from`. */
export interface LightWave {
  color: string;
  ms: number;
  from?: string;
}
export type LightEffect = { flash: LightFlash } | { wave: LightWave };
/** `off` gives the keyboard back to its own lighting. */
export type LightMessage = LightPicture | LightEffect | { off: true };

export type LightScene = "typing" | "focus" | "build" | "alert" | "deadline" | "games" | "realm" | "mood";
export interface LightSettings {
  /** Output id → chosen by hand; absent: decided by itself. */
  outputs: Record<string, boolean>;
  scenes: Record<LightScene, boolean>;
  /** 0.1 to 1. */
  brightness: number;
  /** Nothing lights up between these hours, except typing. */
  quiet: { on: boolean; from: string; to: string };
}
export interface LightOutput {
  id: string;
  kind: "pc" | "laptop";
  name: string;
  enabled: boolean;
  connected: boolean;
  /** Since when it is connected, or when it was last there. */
  at: string | null;
  /** The laptop: how it is lit, or why it is not. */
  detail?: string;
}
export interface LightsState {
  settings: LightSettings;
  outputs: LightOutput[];
  /** What holds the keyboard now. */
  scene: LightScene | null;
}
/** What the page may tell the lights: moments that only the browser sees. */
export interface LightMoment {
  kind: "stamp" | "level" | "blow" | "slain" | "relic" | "secret" | "focus" | "page" | "gone";
  stat?: string;
}
