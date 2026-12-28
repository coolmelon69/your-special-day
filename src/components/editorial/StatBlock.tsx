import { cn } from "@/lib/utils";

interface StatBlockProps {
  value: React.ReactNode;
  /** Small superscript-style unit, e.g. "/ 6". */
  unit?: string;
  label: string;
  className?: string;
  valueClassName?: string;
  labelClassName?: string;
}

/** Big serif stat number + muted label. */
const StatBlock = ({ value, unit, label, className, valueClassName, labelClassName }: StatBlockProps) => (
  <div className={className}>
    <div className={cn("stat-num num", valueClassName)}>
      {value}
      {unit && <span className="text-[0.5em] opacity-70 ml-0.5 text-muted-foreground">{unit}</span>}
    </div>
    <p className={cn("text-sm text-muted-foreground mt-2 max-w-[24ch]", labelClassName)}>{label}</p>
  </div>
);

export default StatBlock;
