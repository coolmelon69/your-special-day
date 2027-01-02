import { useEffect, useState } from "react";
import { Magnetic } from "@/components/editorial/Magnetic";
import { PRIMARY_CTA } from "./styles";
import { cn } from "@/lib/utils";

interface PrimaryCtaProps {
  href: string;
  children: React.ReactNode;
  className?: string;
}

const PrimaryCta = ({ href, children, className }: PrimaryCtaProps) => {
  const [magnetic, setMagnetic] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(hover: hover) and (pointer: fine)");
    const sync = () => setMagnetic(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const link = (
    <a href={href} className={cn(PRIMARY_CTA, className)}>
      {children}
    </a>
  );

  return magnetic ? <Magnetic strength={0.28}>{link}</Magnetic> : link;
};

export default PrimaryCta;
