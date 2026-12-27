import { DisplayHeading } from "@/components/editorial";
import { splitHeading, type HeroCopy } from "@/utils/heroCopy";

interface HeroHeadingProps {
  copy: Pick<HeroCopy, "heading" | "pink">;
  as?: "h1" | "h2";
  className?: string;
}

/** The headline as styled text. Shared by the main page and the admin preview,
 *  so what the admin sees is what gets shown. */
const HeroHeading = ({ copy, as, className }: HeroHeadingProps) => (
  <DisplayHeading as={as} className={className}>
    {splitHeading(copy.heading, copy.pink).map((part, i) =>
      part.kind === "pink" ? (
        <em key={i}>{part.text}</em>
      ) : part.kind === "dot" ? (
        <span key={i} className="dot-accent">{part.text}</span>
      ) : (
        part.text
      )
    )}
  </DisplayHeading>
);

export default HeroHeading;
