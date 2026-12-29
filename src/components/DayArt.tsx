/**
 * The neutral drawings on the home page: a day's route with a photo, a stamp
 * and a coupon, and the same day as a Wrapped slide. Decorative, drawn here so
 * they stay sharp at any size and belong to no one.
 */

const INK = "hsl(var(--foreground))";
const LILAC = "hsl(var(--primary))";
const ROSE = "hsl(var(--rose))";
const PAPER = "hsl(var(--card))";
const LINE = "hsl(var(--border))";

const Pin = ({ x, y, color }: { x: number; y: number; color: string }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M0 0C-13 -16 -17 -22 -17 -31A17 17 0 1 1 17 -31C17 -22 13 -16 0 0Z" fill={color} />
    <circle cy="-31" r="6.5" fill={PAPER} />
  </g>
);

const Cup = () => (
  <g>
    <path d="M-20 -14H20L16 20Q15 25 10 25H-10Q-15 25 -16 20Z" fill={PAPER} />
    <path d="M20 -8Q36 -8 33 5Q31 14 17 13" fill="none" stroke={PAPER} strokeWidth="5" />
    <path d="M-7 -23Q-12 -31 -6 -38M7 -23Q2 -31 8 -38" fill="none" stroke={PAPER} strokeWidth="3" strokeLinecap="round" opacity="0.8" />
  </g>
);

export const DayArt = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 460 460" role="img" aria-label="A drawing of a day out: three stops on a route, a photo, a stamp and a coupon" data-art="day" className={className}>
    <defs>
      <linearGradient id="day-sky" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="hsl(var(--lilac-light))" />
        <stop offset="1" stopColor="hsl(var(--rose-light))" />
      </linearGradient>
      <linearGradient id="day-photo" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={LILAC} />
        <stop offset="1" stopColor={ROSE} />
      </linearGradient>
    </defs>
    <rect width="460" height="460" fill="url(#day-sky)" />

    {/* streets behind the route */}
    <g fill="none" stroke={PAPER} strokeWidth="14" opacity="0.65">
      <path d="M-10 120H470M-10 300H470M110 -10V470M320 -10V470" />
    </g>

    {/* the route and its stops */}
    <path d="M70 396C70 300 190 330 200 250S330 210 392 92" fill="none" stroke={LILAC} strokeWidth="5" strokeDasharray="2 13" strokeLinecap="round" />
    <Pin x={70} y={396} color={LILAC} />
    <Pin x={200} y={252} color={LILAC} />
    <Pin x={392} y={92} color={ROSE} />

    {/* a photo from the day */}
    <g transform="translate(46 46) rotate(-5)">
      <rect width="164" height="178" rx="6" fill={PAPER} stroke={LINE} />
      <rect x="12" y="12" width="140" height="122" rx="3" fill="url(#day-photo)" />
      <g transform="translate(80 84)"><Cup /></g>
      <path d="M34 156H112" stroke={LINE} strokeWidth="5" strokeLinecap="round" />
    </g>

    {/* a stamp, pressed a little crooked */}
    <g transform="translate(352 226) rotate(11)" fill="none" stroke={ROSE}>
      <circle r="58" strokeWidth="4" />
      <circle r="48" strokeWidth="2" strokeDasharray="4 5" />
      <path d="M-20 1L-6 16L22 -15" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
    </g>

    {/* a coupon with its stub */}
    <g transform="translate(168 322) rotate(-3)">
      <path d="M10 0H250Q260 0 260 10V34A12 12 0 0 0 260 58V82Q260 92 250 92H10Q0 92 0 82V58A12 12 0 0 0 0 34V10Q0 0 10 0Z" fill={PAPER} stroke={LINE} />
      <path d="M192 10V82" stroke={LINE} strokeWidth="3" strokeDasharray="5 6" />
      <path d="M26 30H134M26 48H108" stroke={INK} strokeWidth="7" strokeLinecap="round" opacity="0.78" />
      <path d="M26 68H78" stroke={ROSE} strokeWidth="5" strokeLinecap="round" />
      <path d="M226 61C210 49 207 43 207 38A9.5 9.5 0 0 1 226 35A9.5 9.5 0 0 1 245 38C245 43 242 49 226 61Z" fill={ROSE} />
    </g>
  </svg>
);

export const WrappedArt = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 260 325" role="img" aria-label="A drawing of a Wrapped slide with the day's route and three totals" data-art="wrapped" preserveAspectRatio="xMidYMid slice" className={className}>
    <defs>
      <linearGradient id="wrapped-sky" x1="0" y1="0" x2="0.6" y2="1">
        <stop offset="0" stopColor={LILAC} />
        <stop offset="1" stopColor={ROSE} />
      </linearGradient>
    </defs>
    <rect width="260" height="325" fill="url(#wrapped-sky)" />
    <circle cx="214" cy="74" r="66" fill={PAPER} opacity="0.12" />
    <path d="M36 168C62 96 104 178 138 124S204 104 222 62" fill="none" stroke={PAPER} strokeWidth="4" strokeDasharray="1 11" strokeLinecap="round" />
    {[[36, 168], [138, 124], [222, 62]].map(([x, y]) => (
      <circle key={x} cx={x} cy={y} r="8" fill={PAPER} />
    ))}
    <rect x="24" y="200" width="212" height="100" rx="12" fill={PAPER} />
    {[["Stops", 150], ["Photos", 112], ["Coupons", 72]].map(([label, width], i) => (
      <g key={label} transform={`translate(40 ${226 + i * 28})`}>
        <text fontFamily="var(--font-mono)" fontSize="11" fill={INK} dy="4">{label}</text>
        <rect x="66" y="-4" width="114" height="8" rx="4" fill={LINE} />
        <rect x="66" y="-4" width={(Number(width) * 114) / 180} height="8" rx="4" fill={i === 2 ? ROSE : LILAC} />
      </g>
    ))}
  </svg>
);
