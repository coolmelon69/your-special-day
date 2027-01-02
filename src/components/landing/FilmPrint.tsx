import { cn } from "@/lib/utils";
import { FilmPhotoSvg, Tape } from "./KeepsakeArt";

/** Where the print is drawn: pinned to the hero, on the album page, or beside a step. */
type PrintLook = "pinned" | "album" | "step";

const LOOKS: Record<PrintLook, { print: string; tape?: string; photo: string; date: string; words: string; note: string; meta?: string }> = {
  pinned: {
    print:
      "w-[106px] border-launch-ticket/80 p-[5px] pb-2 shadow-[0_2px_3px_theme(colors.launch.plum/12%),0_20px_36px_-16px_theme(colors.launch.plum/34%)] sm:w-[170px] sm:p-2 sm:pb-3",
    tape: "top-[-7px] h-3 w-9 rotate-2 shadow-[0_2px_4px_theme(colors.launch.plum/18%)] sm:top-[-10px] sm:h-[18px] sm:w-[54px]",
    photo: "h-[76px] rounded-[1.5px] sm:h-[124px]",
    date: "bottom-1 right-1 text-[7px] [text-shadow:0_0_6px_theme(colors.launch.imprint/85%),0_0_2px_theme(colors.launch.imprint/90%)] sm:bottom-1.5 sm:right-[7px] sm:text-[9px]",
    words: "mt-2 px-0.5",
    note: "text-[8.5px] leading-[1.25] sm:text-[11px]",
    meta: "text-[6.5px] sm:text-[7.5px]",
  },
  album: {
    print: "w-[47%] border-launch-plum/[0.14] p-[9px] pb-3.5 shadow-[0_14px_26px_-14px_theme(colors.launch.plum/42%)]",
    tape: "top-[-7px] h-3.5 w-11",
    photo: "h-24 rounded-[2px] sm:h-[126px]",
    date: "bottom-1.5 right-[7px] text-[9px]",
    words: "mt-2 px-0.5",
    note: "text-[11px] leading-[1.25]",
    meta: "text-[7.5px]",
  },
  step: {
    print: "w-[126px] border-launch-line p-1.5 pb-[9px] shadow-[0_8px_18px_-10px_theme(colors.launch.plum/30%)] sm:w-[152px]",
    photo: "h-[82px] rounded-[2px]",
    date: "bottom-1.5 right-[7px] text-[9px]",
    words: "mt-1.5",
    note: "text-[10px] leading-normal",
  },
};

const LIGHT = { warm: "bg-photo-warm", dusk: "bg-photo-dusk" };

interface FilmPrintProps {
  look: PrintLook;
  /** The light in the photo, and whether the two drinks are in it. */
  light?: keyof typeof LIGHT;
  drinks?: boolean;
  note: string;
  meta?: string;
  className?: string;
}

/** A film photo with the date burnt into its corner and a line written under it. */
const FilmPrint = ({ look, light, drinks, note, meta, className }: FilmPrintProps) => {
  const size = LOOKS[look];
  return (
    <div className={cn("relative rounded-[3px] border bg-launch-paper", size.print, className)}>
      {size.tape && <Tape className={cn("absolute left-1/2 -translate-x-1/2 bg-launch-tape/[0.86]", size.tape)} />}
      <div className={cn("relative w-full overflow-hidden", light && LIGHT[light], size.photo)}>
        {drinks && <FilmPhotoSvg className="block h-full w-full" />}
        <div
          className={cn(
            "absolute font-mono font-medium tracking-[0.06em] text-launch-imprint [text-shadow:0_0_6px_theme(colors.launch.imprint/85%)]",
            size.date
          )}
        >
          '26 08 01
        </div>
      </div>
      <div className={cn("flex flex-col gap-0.5", size.words)}>
        <div className={cn("font-hand text-launch-plum", size.note)}>{note}</div>
        {meta && <div className={cn("font-mono uppercase tracking-[0.1em] text-muted-foreground", size.meta)}>{meta}</div>}
      </div>
    </div>
  );
};

export default FilmPrint;
