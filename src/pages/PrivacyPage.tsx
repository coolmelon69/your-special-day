import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { DisplayHeading, Eyebrow } from "@/components/editorial";
import { CONTACT_EMAIL, POLICY_DATE, POLICY_SECTIONS, POLICY_SUMMARY } from "@/utils/privacyPolicy";

const LINK = "text-primary underline underline-offset-4";

/** "Google: provides fonts" -> bold "Google:", then the rest. */
const Item = ({ text }: { text: string }) => {
  const colon = text.indexOf(":");
  return (
    <li className="border-l border-border pl-4">
      <strong className="font-semibold text-foreground">{text.slice(0, colon + 1)}</strong>
      {text.slice(colon + 1)}
    </li>
  );
};

/** The policy. The wording lives in utils/privacyPolicy.ts, checked against the code. */
const PrivacyPage = () => (
  <>
    <Helmet>
      <title>Privacy - Your Special Day</title>
      <meta name="description" content="What Your Special Day saves about you, who can see it, and how to delete it." />
    </Helmet>

    <main className="min-h-screen bg-background">
      <div className="container mx-auto max-w-2xl px-6 py-10 md:py-16">
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to the site
        </Link>

        {CONTACT_EMAIL === null && (
          <p role="note" className="mt-6 rounded-[10px] border border-rose/40 bg-rose/10 px-4 py-3 text-sm text-foreground">
            Draft. This isn't final yet, and a contact address is still to come.
          </p>
        )}

        <header className="mt-8">
          <Eyebrow>Privacy</Eyebrow>
          <DisplayHeading className="mt-4">
            What we <em>keep</em><span className="dot-accent">.</span>
          </DisplayHeading>
          <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{POLICY_DATE}</p>
          <div className="mt-6 space-y-3 text-lg text-foreground">
            {POLICY_SUMMARY.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        </header>

        {POLICY_SECTIONS.map((section) => (
          <section key={section.id} id={section.id} className="mt-12 scroll-mt-8">
            <h2 className="font-serif text-2xl font-bold text-foreground">{section.title}</h2>
            <div className="mt-3 space-y-3 leading-relaxed text-muted-foreground">
              {section.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
            {section.items && (
              <ul className="mt-5 space-y-4 leading-relaxed text-muted-foreground">
                {section.items.map((item) => (
                  <Item key={item} text={item} />
                ))}
              </ul>
            )}
            {section.id === "deleting" && (
              <p className="mt-5">
                <Link to="/delete-account" className={LINK}>
                  Delete my account
                </Link>
              </p>
            )}
            {section.id === "your-choices" && CONTACT_EMAIL !== null && (
              <p className="mt-5">
                <a href={`mailto:${CONTACT_EMAIL}`} className={LINK}>
                  {CONTACT_EMAIL}
                </a>
              </p>
            )}
          </section>
        ))}
      </div>
    </main>
  </>
);

export default PrivacyPage;
