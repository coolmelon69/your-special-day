/** The launch page's little drawings. They own their colours, the way a picture does. */

const STAMP_INK = "#c94f8d";

export const FilmPhotoSvg = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 180 136" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="landing-sky" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#5c3a67" />
        <stop offset="48%" stopColor="#b86b7f" />
        <stop offset="100%" stopColor="#f2be90" />
      </linearGradient>
      <linearGradient id="landing-table" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#4e3446" />
        <stop offset="100%" stopColor="#2c1d2a" />
      </linearGradient>
      <radialGradient id="landing-sun" cx="76%" cy="28%" r="40%">
        <stop offset="0%" stopColor="#fff0c9" stopOpacity="0.92" />
        <stop offset="55%" stopColor="#f6b584" stopOpacity="0.35" />
        <stop offset="100%" stopColor="#f6b584" stopOpacity="0" />
      </radialGradient>
    </defs>
    <rect width="180" height="136" fill="url(#landing-sky)" />
    <rect width="180" height="136" fill="url(#landing-sun)" />
    <path d="M22 92 L22 38 Q90 6 158 38 L158 92 Z" fill="rgba(255,244,228,0.14)" stroke="rgba(255,244,228,0.3)" strokeWidth="1" />
    <rect x="0" y="88" width="180" height="48" fill="url(#landing-table)" />
    <line x1="0" y1="88" x2="180" y2="88" stroke="rgba(255,224,196,0.32)" strokeWidth="1" />
    <g transform="translate(46, 56)">
      <rect x="0" y="10" width="24" height="32" rx="4" fill="#f7e6d4" fillOpacity="0.92" />
      <rect x="2" y="18" width="20" height="22" rx="2.5" fill="#9c6345" />
      <rect x="2" y="12" width="20" height="9" rx="2" fill="#f4dfc8" />
      <line x1="15" y1="0" x2="11" y2="26" stroke="#362650" strokeWidth="1.8" strokeLinecap="round" />
    </g>
    <g transform="translate(92, 62)">
      <rect x="0" y="8" width="26" height="28" rx="4" fill="#f7e6d4" fillOpacity="0.92" />
      <rect x="2" y="15" width="22" height="19" rx="2.5" fill="#7c9c6b" />
      <rect x="2" y="10" width="22" height="7" rx="2" fill="#f3ebd8" />
      <line x1="10" y1="-1" x2="14" y2="22" stroke="#362650" strokeWidth="1.8" strokeLinecap="round" />
    </g>
    <ellipse cx="136" cy="96" rx="14" ry="4" fill="rgba(255,236,220,0.28)" />
    <circle cx="136" cy="34" r="2.2" fill="#fff5de" fillOpacity="0.8" />
    <circle cx="146" cy="46" r="1.4" fill="#fff5de" fillOpacity="0.6" />
  </svg>
);

export const RubberStampSvg = ({ size = 134 }: { size?: number }) => (
  <svg viewBox="0 0 134 134" width={size} height={size} xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <path id="landing-top-arc" d="M 23,67 A 44,44 0 1,1 111,67" />
      <path id="landing-bot-arc" d="M 19,69 A 48,48 0 0,0 115,69" />
    </defs>
    <circle cx="67" cy="67" r="60" fill="none" stroke="hsl(var(--rose))" strokeWidth="2" strokeOpacity="0.88" />
    <circle cx="67" cy="67" r="54" fill="none" stroke="hsl(var(--rose))" strokeWidth="1" strokeDasharray="3 2.5" strokeOpacity="0.72" />
    <circle cx="67" cy="67" r="35" fill="none" stroke="hsl(var(--rose))" strokeWidth="1" strokeOpacity="0.55" />
    <text fill="hsl(var(--rose))" fontFamily="DM Mono, monospace" fontSize="8.2" fontWeight="500" letterSpacing="1.8">
      <textPath href="#landing-top-arc" startOffset="50%" textAnchor="middle">
        GPS VERIFIED
      </textPath>
    </text>
    <text fill="hsl(var(--rose))" fontFamily="DM Mono, monospace" fontSize="7.6" fontWeight="500" letterSpacing="1.2">
      <textPath href="#landing-bot-arc" startOffset="50%" textAnchor="middle">
        1:04 PM · Nº 03
      </textPath>
    </text>
    <text x="67" y="63" textAnchor="middle" fill={STAMP_INK} fontFamily="Cormorant Garamond, serif" fontSize="14.5" fontWeight="700" fontStyle="italic">
      Kopi
    </text>
    <text x="67" y="77" textAnchor="middle" fill={STAMP_INK} fontFamily="Cormorant Garamond, serif" fontSize="14.5" fontWeight="700" fontStyle="italic">
      Break
    </text>
  </svg>
);

export const MiniStampSvg = () => (
  <svg viewBox="0 0 96 96" width="84" height="84" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="48" cy="48" r="42" fill="none" stroke="hsl(var(--rose))" strokeWidth="1.8" />
    <circle cx="48" cy="48" r="36" fill="none" stroke="hsl(var(--rose))" strokeWidth="1" strokeDasharray="2.5 2" />
    <text x="48" y="43" textAnchor="middle" className="fill-launch-rose" fontFamily="DM Mono, monospace" fontSize="7.5" letterSpacing="1.2">
      GPS VERIFIED
    </text>
    <text x="48" y="57" textAnchor="middle" fill={STAMP_INK} fontFamily="Cormorant Garamond, serif" fontSize="13" fontWeight="700" fontStyle="italic">
      Stamped ✓
    </text>
  </svg>
);

export const QrMark = () => (
  <svg width="36" height="36" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="2" y="2" width="10" height="10" rx="2" stroke="hsl(var(--primary))" strokeWidth="2" />
    <rect x="5" y="5" width="4" height="4" fill="hsl(var(--primary))" />
    <rect x="24" y="2" width="10" height="10" rx="2" stroke="hsl(var(--primary))" strokeWidth="2" />
    <rect x="27" y="5" width="4" height="4" fill="hsl(var(--primary))" />
    <rect x="2" y="24" width="10" height="10" rx="2" stroke="hsl(var(--primary))" strokeWidth="2" />
    <rect x="5" y="27" width="4" height="4" fill="hsl(var(--primary))" />
    <rect x="16" y="16" width="5" height="5" fill="hsl(var(--rose))" />
    <rect x="24" y="24" width="10" height="4" fill="hsl(var(--primary))" />
    <rect x="24" y="30" width="4" height="4" fill="hsl(var(--primary))" />
  </svg>
);

export const Tape = ({ className }: { className?: string }) => (
  <span
    aria-hidden="true"
    className={className}
    style={{
      clipPath:
        "polygon(0 8%, 7% 0, 16% 8%, 28% 1%, 42% 9%, 57% 2%, 72% 8%, 86% 1%, 100% 7%, 100% 93%, 88% 100%, 74% 92%, 59% 99%, 44% 92%, 29% 99%, 15% 92%, 0 95%)",
    }}
  />
);

/** The day's route across the receipt. */
export const RouteSvg = () => (
  <svg viewBox="0 0 180 34" width="160" height="34" aria-hidden="true">
    <path d="M8 26 C38 6, 62 28, 92 14 S144 4, 172 18" fill="none" className="stroke-primary" strokeWidth="2.2" strokeLinecap="round" />
    <circle cx="8" cy="26" r="4" className="fill-rose" />
    <circle cx="92" cy="14" r="3.5" className="fill-primary" />
    <circle cx="172" cy="18" r="4" className="fill-rose" />
  </svg>
);

export const MiniRouteSvg = () => (
  <svg viewBox="0 0 64 40" width="64" height="40" aria-hidden="true">
    <path d="M6 32 Q22 8 36 22 T58 8" fill="none" className="stroke-primary" strokeWidth="2" strokeLinecap="round" />
    <circle cx="6" cy="32" r="3" className="fill-rose" />
    <circle cx="58" cy="8" r="3" className="fill-primary" />
  </svg>
);
