import { RelicArt } from "./RelicArt";

/** A relic of the cabinet that rises at the foot of the window, and goes back down. */
export function Prop({ art }: { art: string }) {
  return (
    <div className="secret-prop night" aria-hidden="true">
      <RelicArt id={art} />
    </div>
  );
}
