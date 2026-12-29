import { Pill } from "@/components/editorial";
import { FilmPhotoSvg, QrMark, RubberStampSvg, Tape } from "./KeepsakeArt";

const StageDots = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute bottom-3.5 right-4 h-[72px] w-24 bg-[radial-gradient(rgba(144,83,198,0.2)_1.5px,transparent_1.5px)] [background-size:10px_10px]"
  />
);

export const ItineraryVisual = () => (
  <>
    <StageDots />
    <div className="relative z-[2] flex flex-col gap-2.5">
      <div className="mb-1 flex items-center justify-between">
        <span className="rounded-full border border-[#dfd1ee] bg-[#efe7f7] px-[9px] py-1 font-mono text-[9.5px] font-medium uppercase tracking-[0.08em] text-primary">
          4 / 6 Stamps Collected
        </span>
        <span className="font-mono text-[10px] text-muted-foreground">LIVE ROUTE</span>
      </div>
      <div className="mb-1.5 flex gap-[5px]">
        {["done", "done", "done", "now", "", ""].map((state, i) => (
          <div key={i} className={`h-1 flex-1 rounded-full ${state === "done" ? "bg-primary" : state === "now" ? "bg-rose" : "bg-[#e5deee]"}`} />
        ))}
      </div>
      <div className="flex items-center justify-between rounded-[14px] border border-border bg-background px-4 py-[13px]">
        <div>
          <div className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">01 · 9:00 AM</div>
          <div className="font-serif text-[19px] font-semibold leading-[1.15] text-foreground">Breakfast Quest</div>
        </div>
        <span className="rounded-full bg-rose-light px-2 py-1 font-mono text-[8.5px] font-medium uppercase tracking-[0.08em] text-[#b4467d]">Stamped ✓</span>
      </div>
      <div className="flex items-center justify-between rounded-[14px] border border-primary/45 bg-white px-4 py-[13px] shadow-[0_8px_20px_-12px_rgba(144,83,198,0.35)]">
        <div>
          <div className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">03 · 1:00 PM · 3.1478° N, 101.6953° E</div>
          <div className="font-serif text-[19px] font-semibold leading-[1.15] text-foreground">Kopi Break</div>
        </div>
        <span className="rounded-full bg-[#efe7f7] px-2 py-1 font-mono text-[8.5px] font-medium uppercase tracking-[0.08em] text-primary">12m Away</span>
      </div>
      <div className="flex items-center justify-between rounded-[14px] border border-border bg-background px-4 py-[13px] opacity-65">
        <div>
          <div className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">04 · 6:30 PM</div>
          <div className="font-serif text-[19px] font-semibold leading-[1.15] text-foreground">Golden Hour Overlook</div>
        </div>
        <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">Locked</span>
      </div>
    </div>
    <div className="absolute -right-1.5 -top-3 hidden h-[88px] w-[88px] rotate-[10deg] rounded-full bg-[rgba(253,250,252,0.92)] shadow-[0_8px_18px_-10px_rgba(216,100,158,0.4)] sm:block">
      <RubberStampSvg size={88} />
    </div>
  </>
);

export const MemoryBookVisual = () => (
  <div className="relative z-[2] flex items-center justify-center gap-2.5 px-1 py-1.5 sm:gap-[18px] sm:py-3.5">
    {[
      { tilt: "-rotate-[3.5deg]", photo: "warm", note: "coffee dates are our thing", meta: "Frame 03 · 35mm" },
      { tilt: "rotate-[2.8deg] translate-y-2.5", photo: "dusk", note: "golden hour walk home", meta: "Frame 06 · 35mm" },
    ].map((print) => (
      <div
        key={print.meta}
        className={`relative w-[47%] rounded-[3px] border border-[rgba(54,38,80,0.14)] bg-[#fdfcfa] p-[9px] pb-3.5 shadow-[0_14px_26px_-14px_rgba(54,38,80,0.42)] ${print.tilt}`}
      >
        <Tape className="absolute left-1/2 top-[-7px] h-3.5 w-11 -translate-x-1/2 bg-[rgba(245,241,229,0.86)]" />
        <div className={`relative h-24 overflow-hidden rounded-[2px] sm:h-[126px] ${print.photo === "warm" ? "bg-[linear-gradient(135deg,#5d3a68_0%,#c16b81_50%,#f3be91_100%)]" : "bg-[linear-gradient(135deg,#3c3468_0%,#8e67a8_52%,#e49bb6_100%)]"}`}>
          {print.photo === "warm" && <FilmPhotoSvg className="h-full w-full object-cover" />}
          <div className="absolute bottom-1.5 right-[7px] font-mono text-[9px] font-medium tracking-[0.06em] text-[#f37c20] [text-shadow:0_0_6px_rgba(243,124,32,0.85)]">
            '26 08 01
          </div>
        </div>
        <div className="mt-2 flex flex-col gap-0.5 px-0.5">
          <div className="font-hand text-[11px] leading-[1.25] text-[#362650]">{print.note}</div>
          <div className="font-mono text-[7.5px] uppercase tracking-[0.1em] text-muted-foreground">{print.meta}</div>
        </div>
      </div>
    ))}
  </div>
);

export const CouponsVisual = () => (
  <div className="relative z-[2] flex flex-col gap-3.5">
    <div className="grid grid-cols-[1fr_72px] rounded-[14px] border border-[#e3d9ea] bg-[#fdfcfa] shadow-[0_14px_28px_-16px_rgba(54,38,80,0.25)] sm:grid-cols-[1fr_84px]">
      <div className="relative border-r-[1.5px] border-dashed border-[#dfd4e8] p-3.5 sm:px-5 sm:py-[18px]">
        <span className="absolute -right-[7px] -top-1.5 h-3 w-3 rounded-full bg-background shadow-[inset_0_0_0_1px_#e3d9ea]" />
        <span className="absolute -bottom-1.5 -right-[7px] h-3 w-3 rounded-full bg-background shadow-[inset_0_0_0_1px_#e3d9ea]" />
        <div className="font-mono text-[8px] font-medium uppercase tracking-[0.1em] text-rose">Unlocked · 4 / 4 Stamps</div>
        <div className="mt-1 font-serif text-[20px] font-semibold leading-[1.08] text-foreground sm:text-[23px]">One Spontaneous Gelato Stop</div>
        <div className="mt-[5px] text-[12px] text-muted-foreground">Show this to your partner, or scan the QR at the counter</div>
      </div>
      <div className="flex flex-col items-center justify-center gap-1.5 rounded-r-[13px] bg-[linear-gradient(180deg,#faf5fd_0%,#fdf8fb_100%)] p-3">
        <QrMark />
        <span className="font-mono text-[8px] tracking-[0.1em] text-primary">ADMIT TWO</span>
      </div>
    </div>
    <div className="grid grid-cols-[1fr_72px] rounded-[14px] border border-[#e3d9ea] bg-[#f8f5fb] opacity-[0.78] sm:grid-cols-[1fr_84px]">
      <div className="border-r-[1.5px] border-dashed border-[#dfd4e8] p-3.5 sm:px-5 sm:py-[18px]">
        <div className="font-mono text-[8px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Locked · 2 Stamps to Go</div>
        <div className="mt-1 font-serif text-[20px] font-semibold leading-[1.08] text-foreground">Mystery Dinner Reveal</div>
        <div className="mt-[5px] text-[11.5px] text-muted-foreground">Unlocks automatically at Stop 06</div>
      </div>
      <div className="flex items-center justify-center rounded-r-[13px] bg-[linear-gradient(180deg,#faf5fd_0%,#fdf8fb_100%)] p-3">
        <span className="font-mono text-[9px] text-muted-foreground">LOCKED</span>
      </div>
    </div>
  </div>
);

export const DiaryVisual = () => (
  <>
    <StageDots />
    <div className="relative z-[2] rounded-2xl border border-[#e0d6e8] bg-[#fdfcfa] p-4 shadow-[0_16px_32px_-18px_rgba(54,38,80,0.28)] sm:px-6 sm:py-[22px]">
      <div className="flex items-start justify-between gap-3 border-b border-border pb-3.5">
        <div>
          <div className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">Postcard · Entry Nº 04</div>
          <div className="mt-[3px] font-serif text-[20px] font-semibold">From Table 07 at Kopi & Kin</div>
        </div>
        <div className="flex h-14 w-12 shrink-0 flex-col items-center justify-center rounded border-[1.5px] border-dashed border-rose bg-rose-light font-mono text-[8px] text-[#b4467d]">
          <span>AIR</span>
          <span>MAIL</span>
          <span>♥</span>
        </div>
      </div>
      <p className="mt-4 font-serif text-[19px] italic leading-[1.38] text-foreground sm:text-[22px]">
        "Still thinking about that iced oat latte and how fast you found the hidden gelato voucher. Can't wait for golden hour."
      </p>
      <div className="mt-3 font-script text-[20px] text-primary">Yours, today and always</div>
      <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
        <Pill variant="rose" className="bg-rose-light text-[#b4467d]">
          New Entry
        </Pill>
        <span className="font-mono text-[9.5px] text-muted-foreground">SYNCED 2M AGO</span>
      </div>
    </div>
  </>
);

export const WrappedVisual = () => (
  <div className="relative z-[2] rounded-2xl border border-[#e2d9ea] bg-[#fdfcfa] p-4 shadow-[0_16px_30px_-16px_rgba(144,83,198,0.25)] sm:px-6 sm:py-[22px]">
    <div className="flex items-center justify-between border-b border-dashed border-[#d9d0e4] pb-3.5">
      <div>
        <div className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">Issue Receipt · 8 Chapters</div>
        <div className="mt-0.5 font-serif text-[24px] font-semibold">
          Your Day, <em className="italic text-rose">Wrapped</em>
        </div>
      </div>
      <Pill variant="accent">~1 MIN</Pill>
    </div>
    <div className="mt-3.5 flex flex-col gap-[9px] font-mono text-[11.5px] text-[#5b5266]">
      {[
        ["STOPS VERIFIED", "06 / 06"],
        ["35MM FRAMES DEVELOPED", "14 SHOTS"],
        ["COUPONS REDEEMED", "03 GIFTS"],
        ["DISTANCE COVERED", "6.4 KM"],
      ].map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between">
          <span>{label}</span>
          <span className="font-medium text-foreground">{value}</span>
        </div>
      ))}
    </div>
    <div className="mt-4 flex items-center justify-between gap-3 border-t border-dashed border-[#d9d0e4] pt-3.5">
      <svg viewBox="0 0 180 34" width="160" height="34" aria-hidden="true">
        <path d="M8 26 C38 6, 62 28, 92 14 S144 4, 172 18" fill="none" stroke="#9053c6" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="8" cy="26" r="4" fill="#d8649e" />
        <circle cx="92" cy="14" r="3.5" fill="#9053c6" />
        <circle cx="172" cy="18" r="4" fill="#d8649e" />
      </svg>
      <span className="font-mono text-[9.5px] text-primary">REPLAY STORY →</span>
    </div>
  </div>
);

export const CafesVisual = () => (
  <div className="relative z-[2] flex flex-col gap-2.5">
    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
      <Pill variant="accent">Coffee · Matcha · Supper</Pill>
      <Pill variant="rose" className="bg-rose-light text-[#b4467d]">
        Café Hopper · 12
      </Pill>
    </div>
    {[
      { rank: "Nº 01 · Coffee", name: "Kopi & Kin", sub: "Bangsar · Iced Oat Latte", rating: "4.9 ★", top: true },
      { rank: "Nº 02 · Matcha", name: "Uji House", sub: "TTDI · Ceremonial Whisk", rating: "4.8 ★", top: false },
      { rank: "Nº 03 · Supper", name: "Late Night Bao", sub: "Chinatown · Steamed Pork Belly", rating: "4.7 ★", top: false },
    ].map((cafe) => (
      <div
        key={cafe.name}
        className={`flex items-center justify-between gap-3 rounded-[14px] border px-4 py-[13px] ${cafe.top ? "border-primary/35 bg-white shadow-[0_8px_20px_-14px_rgba(144,83,198,0.3)]" : "border-border bg-background"}`}
      >
        <div>
          <div className="font-mono text-[9px] font-medium uppercase tracking-[0.1em] text-primary">{cafe.rank}</div>
          <div className="font-serif text-[21px] font-semibold leading-[1.1] text-foreground">{cafe.name}</div>
          <div className="mt-[3px] font-mono text-[9.5px] tracking-[0.06em] text-muted-foreground">{cafe.sub}</div>
        </div>
        <span className="rounded-full bg-rose-light px-[7px] py-0.5 font-mono text-[9.5px] font-medium text-[#b4467d]">{cafe.rating}</span>
      </div>
    ))}
  </div>
);
