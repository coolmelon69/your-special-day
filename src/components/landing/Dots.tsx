import { cn } from "@/lib/utils";

interface DotsProps {
  /** Where they go, how far they spread and, as a text colour, what colour they are. */
  className: string;
  gap?: number;
  radius?: number;
}

/** A patch of printed dots. */
const Dots = ({ className, gap = 11, radius = 1.5 }: DotsProps) => (
  <div
    aria-hidden="true"
    className={cn("pointer-events-none absolute", className)}
    style={{
      backgroundImage: `radial-gradient(currentColor ${radius}px, transparent ${radius}px)`,
      backgroundSize: `${gap}px ${gap}px`,
    }}
  />
);

export default Dots;
