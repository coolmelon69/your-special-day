import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { Eyebrow } from "@/components/editorial";

const LINKS = [
  { to: "/stamps", label: "Stamps" },
  { to: "/coupons", label: "Coupons" },
  { to: "/cafes", label: "Cafés" },
  { to: "/privacy", label: "Privacy" },
];

/** On every page, for every couple, so it names the site and nobody in it.
 *  `compact` is for the visitor's homepage, which has said the rest already. */
const Footer = ({ compact = false }: { compact?: boolean }) => {
  const year = new Date().getFullYear();

  if (compact) {
    return (
      <footer className="mx-auto flex w-full max-w-[1200px] flex-col items-center gap-2 px-6 py-7 font-mono text-xs text-quiet md:flex-row md:justify-between md:px-10">
        <p>{year} · Your Special Day</p>
        <nav aria-label="Footer" className="flex gap-6">
          {LINKS.filter(({ to }) => to === "/cafes" || to === "/privacy").map(({ to, label }) => (
            <Link
              key={to}
              to={to}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {label}
            </Link>
          ))}
        </nav>
      </footer>
    );
  }

  return (
    <footer className="border-t border-border bg-accent/30">
      {/* Extra bottom room so the fixed camera button never lands on the colophon. */}
      <div className="container px-6 pb-28 pt-14 md:pt-16">
        <motion.div
          className="grid gap-10 md:grid-cols-[1.4fr_1fr] md:items-end"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <div>
            <Eyebrow>Your Special Day</Eyebrow>
            <p className="display mt-4 max-w-[26ch] font-serif text-2xl leading-snug text-foreground md:text-3xl">
              Plan your day together and keep it in <em>one place</em>
              <span className="dot-accent">.</span>
            </p>
          </div>

          <div className="space-y-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground md:text-right">
            <nav aria-label="Footer" className="flex flex-wrap gap-x-5 md:justify-end">
              {LINKS.map(({ to, label }) => (
                <Link
                  key={to}
                  to={to}
                  className="tap-44 inline-flex min-h-11 items-center underline underline-offset-4 transition-colors hover:text-foreground"
                >
                  {label}
                </Link>
              ))}
            </nav>
            <p>{year} · Your Special Day</p>
          </div>
        </motion.div>
      </div>
    </footer>
  );
};

export default Footer;
