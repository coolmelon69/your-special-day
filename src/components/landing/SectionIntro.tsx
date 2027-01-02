import { Eyebrow } from "@/components/editorial";
import DisplayHeading from "@/components/editorial/DisplayHeading";
import Reveal from "./Reveal";
import { SECTION_HEADING } from "./styles";

interface SectionIntroProps {
  /** The heading's id, for the section's aria-labelledby. */
  id: string;
  eyebrow: string;
  no: string;
  title: React.ReactNode;
  children: React.ReactNode;
}

const SectionIntro = ({ id, eyebrow, no, title, children }: SectionIntroProps) => (
  <Reveal className="max-w-[680px]">
    <Eyebrow no={no}>{eyebrow}</Eyebrow>
    <DisplayHeading as="h2" id={id} className={SECTION_HEADING}>
      {title}
      <span className="dot-accent">.</span>
    </DisplayHeading>
    <p className="mt-4 text-[15px] leading-[1.65] text-launch-ink md:text-[16.5px]">{children}</p>
  </Reveal>
);

export default SectionIntro;
