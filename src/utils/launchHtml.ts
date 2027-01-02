/**
 * The launch page's title, words and picture, for the browser tab and for the
 * preview a shared link gets.
 *
 * WhatsApp and the others read the page's file and never run its code, so the
 * build writes the launch page a file of its own (see vite.config.ts), and
 * vercel.json serves it at /launch.
 *
 * Import-free, so it can run under plain node and in the build.
 */
export const LAUNCH_TITLE = "Your Special Day: Plan a Date Day Together";
export const LAUNCH_DESCRIPTION =
  "Plan a date day with your partner. Check in with GPS stamps, take 35mm-style photos, hide gift coupons, share a diary, and replay the day in Wrapped.";
const PREVIEW_DESCRIPTION =
  "Plan the stops with your partner, hide a few surprises, and keep the day in one place you can open again later.";

/** Previews need the whole address. The file is public/launch-share.jpg. */
export const LAUNCH_IMAGE = "https://special-day-alpha.vercel.app/launch-share.jpg";
const LAUNCH_IMAGE_ALT = "Your Special Day: a date plan on a phone, with a film photo, a stamp and a coupon around it.";

const REPLACED: Array<[attribute: string, name: string, content: string]> = [
  ["name", "description", LAUNCH_DESCRIPTION],
  ["property", "og:title", LAUNCH_TITLE],
  ["property", "og:description", PREVIEW_DESCRIPTION],
  ["name", "twitter:card", "summary_large_image"],
  ["name", "twitter:title", LAUNCH_TITLE],
  ["name", "twitter:description", PREVIEW_DESCRIPTION],
];

const PICTURE = `
    <meta property="og:image" content="${LAUNCH_IMAGE}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${LAUNCH_IMAGE_ALT}" />
    <meta name="twitter:image" content="${LAUNCH_IMAGE}" />
  </head>`;

/** The site's page with the launch page's tags. Stops the build if a tag it should replace is gone. */
export const launchHtml = (siteHtml: string): string => {
  const swap = (html: string, old: RegExp, tag: string) => {
    if (!old.test(html)) throw new Error(`index.html has no ${old}, so launch.html can't be made from it`);
    return html.replace(old, () => tag);
  };
  const named = REPLACED.reduce(
    (html, [attribute, name, content]) =>
      swap(html, new RegExp(`<meta ${attribute}="${name}"[^>]*>`), `<meta ${attribute}="${name}" content="${content}" />`),
    swap(siteHtml, /<title>[^<]*<\/title>/, `<title>${LAUNCH_TITLE}</title>`),
  );
  return swap(named, /\s*<\/head>/, PICTURE);
};
