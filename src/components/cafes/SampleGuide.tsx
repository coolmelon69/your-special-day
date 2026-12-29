import CafeSignIn from "@/components/cafes/CafeSignIn";
import { SAMPLE_LISTS } from "@/utils/cafeGuide";

/** The café page for someone who isn't signed in: made-up lists that show what
 *  one looks like, and how to start their own. */
const SampleGuide = () => (
  <section aria-labelledby="sample-guide">
    <h2 id="sample-guide" className="font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
      A sample guide
    </h2>
    <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {SAMPLE_LISTS.map((list) => (
        <li key={list.name} className="min-w-0 rounded-lg border border-border bg-card p-5 md:p-6">
          <span className="text-3xl leading-none" aria-hidden>
            {list.icon}
          </span>
          <h3 className="mt-4 font-serif text-2xl font-bold leading-tight md:text-3xl">{list.name}</h3>
          <p className="mt-1.5 font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
            {list.tried} tried · {list.toGo} to go
          </p>
          <p className="mt-5 flex items-baseline justify-between gap-3 border-t border-border pt-3 text-rose">
            <span className="min-w-0 truncate font-serif text-base italic">{list.winner}</span>
            <span className="shrink-0 font-mono text-[11px] tabular-nums">{list.score.toFixed(1)}</span>
          </p>
        </li>
      ))}
    </ul>
    <CafeSignIn title="Start your own guide" className="mt-8">
      Keep a list for each craving, score every place you try, and share it all with your partner.
    </CafeSignIn>
  </section>
);

export default SampleGuide;
