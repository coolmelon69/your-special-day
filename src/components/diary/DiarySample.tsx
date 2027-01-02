import { Heart } from "lucide-react";

/** What a page from a partner looks like, for a diary with nothing in it. Only a picture: nothing on it can be pressed or read out. */
const DiarySample = () => (
  <div
    data-testid="diary-sample"
    aria-hidden="true"
    ref={(node) => node?.setAttribute("inert", "")}
    className="mt-6 w-full max-w-[16.5rem] rounded-xl border border-border border-l-[3px] border-l-rose bg-rose-light/40 p-4 text-left shadow-lavender"
  >
    <p className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-rose">
      <Heart className="h-3 w-3" />
      They wrote
    </p>
    <p className="mt-2 font-mono text-[9px] uppercase tracking-[0.14em] text-quiet">Today</p>
    <p className="mt-2 inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 font-mono text-[9px] uppercase tracking-wide text-quiet">
      <span className="text-[11px]">😌</span> Calm
    </p>
    <p className="mt-2 font-serif text-lg font-semibold leading-tight text-foreground">The walk after dinner</p>
    <p className="mt-1.5 text-xs leading-relaxed text-foreground">
      We took the long way home, past the river lights, and talked about the next café we want to try.
    </p>
    <p className="mt-3 flex justify-between border-t border-border px-1 pt-3 text-xs">
      {["❤️", "😂", "😮", "🥹", "🔥"].map((face) => (
        <span key={face}>{face}</span>
      ))}
    </p>
  </div>
);

export default DiarySample;
