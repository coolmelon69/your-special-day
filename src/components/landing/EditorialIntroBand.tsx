import { Eyebrow, StatBlock } from "@/components/editorial";
import Reveal from "./Reveal";

const STATS = [
  { value: "06", label: "Interactive keepsake chapters" },
  { value: "2 phones", label: "Synced live in real time" },
  { value: "No install", label: "Opens straight in the browser" },
] as const;

const EditorialIntroBand = () => (
  <section className="border-y border-border bg-accent/55 py-[60px] md:py-[88px]" aria-labelledby="idea-heading">
    <Reveal className="mx-auto max-w-[820px] px-5 text-left md:px-6 md:text-center">
      <div id="idea-heading" className="md:flex md:justify-center">
        <Eyebrow>The Idea</Eyebrow>
      </div>
      <p className="mt-[22px] font-serif text-[27px] font-medium leading-[1.26] tracking-[-0.02em] text-foreground md:text-[36px] md:leading-[1.24]">
        Dates shouldn't disappear into a camera roll. Plan the stops, hide the surprises, and leave behind a{" "}
        <em className="italic text-rose">living issue</em> of the day you spent together.
      </p>
      <div className="mt-8 grid grid-cols-1 gap-5 border-t border-[#d9d0e4] pt-6 md:mt-12 md:grid-cols-3 md:gap-6 md:pt-9">
        {STATS.map((stat, index) => (
          <StatBlock
            key={stat.label}
            value={stat.value}
            label={stat.label}
            className={`flex items-baseline justify-between gap-3 border-b border-border pb-3.5 text-left last:border-b-0 last:pb-0 md:block md:border-b-0 md:pb-0 md:text-center ${index === STATS.length - 1 ? "border-b-0 pb-0" : ""}`}
            valueClassName="text-[36px] font-medium leading-none tracking-[-0.03em] md:text-[48px]"
            labelClassName="mt-0 max-w-none text-right font-mono text-[10px] uppercase tracking-[0.08em] md:mt-2.5 md:text-center md:text-[11px]"
          />
        ))}
      </div>
    </Reveal>
  </section>
);

export default EditorialIntroBand;
