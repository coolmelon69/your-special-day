import { Eyebrow, Pill } from "@/components/editorial";
import Reveal from "./Reveal";
import { ROSE_TAG } from "./styles";
import { cn } from "@/lib/utils";

export interface FeatureTag {
  label: string;
  variant?: "accent" | "rose" | "tag";
}

export interface FeatureShowcaseRowProps {
  no: string;
  eyebrow: string;
  title: React.ReactNode;
  description: string;
  tags: FeatureTag[];
  reverse?: boolean;
  visual: React.ReactNode;
  stageClassName?: string;
}

const FeatureShowcaseRow = ({
  no,
  eyebrow,
  title,
  description,
  tags,
  reverse = false,
  visual,
  stageClassName,
}: FeatureShowcaseRowProps) => (
  <Reveal>
    <article className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-16">
      <div className={cn("order-2", reverse ? "lg:order-2" : "lg:order-1")}>
        <Eyebrow no={no}>{eyebrow}</Eyebrow>
        <h3 className="display mt-4 font-serif text-[28px] font-medium leading-[1.1] tracking-[-0.02em] text-foreground lg:text-[34px]">
          {title}
        </h3>
        <p className="mt-4 max-w-[480px] text-[15.5px] leading-[1.68] text-launch-ink">{description}</p>
        <div className="mt-[22px] flex flex-wrap gap-2">
          {tags.map((tag) => (
            <Pill
              key={tag.label}
              variant={tag.variant ?? "tag"}
              className={cn(
                "font-mono text-[10px] font-medium uppercase tracking-[0.1em]",
                tag.variant === "rose" && ROSE_TAG,
                tag.variant === "accent" && "bg-launch-violet-light text-primary",
                (!tag.variant || tag.variant === "tag") && "border-border bg-white text-muted-foreground"
              )}
            >
              {tag.label}
            </Pill>
          ))}
        </div>
      </div>
      <div
        aria-hidden="true"
        className={cn(
          "relative order-1 overflow-hidden rounded-[20px] border border-border bg-[linear-gradient(160deg,white_0%,theme(colors.launch.wash.DEFAULT)_100%)] p-5 shadow-romantic lg:order-2 lg:rounded-3xl lg:p-8",
          reverse ? "lg:order-1" : "lg:order-2",
          stageClassName
        )}
      >
        {visual}
      </div>
    </article>
  </Reveal>
);

export default FeatureShowcaseRow;
