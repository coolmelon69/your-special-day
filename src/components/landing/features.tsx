import type { FeatureShowcaseRowProps } from "./FeatureShowcaseRow";
import { CafesVisual, CouponsVisual, ItineraryVisual, MemoryBookVisual } from "./FeatureVisuals";
import { DiaryVisual, WrappedVisual } from "./PaperVisuals";

export const FEATURES: FeatureShowcaseRowProps[] = [
  {
    no: "Nº 01",
    eyebrow: "Itinerary & Stamps",
    title: (
      <>
        Check in at every stop, earn the <em>stamp</em>
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Add the stops for the day, from morning kopi to golden hour. When you arrive, GPS confirms you're there, you get the stamp, and you can take a photo.",
    tags: [
      { label: "GPS Verified", variant: "accent" },
      { label: "Live Progress", variant: "tag" },
      { label: "Photo at Stop", variant: "tag" },
    ],
    visual: <ItineraryVisual />,
  },
  {
    no: "Nº 02",
    eyebrow: "35mm Camera & Memory Book",
    title: (
      <>
        Shoot on <em>35mm</em>, keep the contact sheet
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Each photo looks like a disposable film frame, with an orange date stamp and a frame number. Add a handwritten note and it goes into your shared Memory Book.",
    tags: [
      { label: "Frame 01–06", variant: "accent" },
      { label: "Date Imprint", variant: "rose" },
      { label: "Album Leaf", variant: "tag" },
    ],
    visual: <MemoryBookVisual />,
    stageClassName: "border-launch-album-line bg-launch-album bg-none",
    reverse: true,
  },
  {
    no: "Nº 03",
    eyebrow: "Coupons & Mystery Gifts",
    title: (
      <>
        Unlock <em>surprise</em> coupons as you go
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Choose how many stamps each coupon takes to open. Once you have enough, scan its QR code or tear the stub to claim the coffee or the dinner. Mystery gifts come on a card with a code of their own.",
    tags: [
      { label: "Ticket Vouchers", variant: "rose" },
      { label: "QR Redeem", variant: "accent" },
      { label: "Mystery Reveal", variant: "tag" },
    ],
    visual: <CouponsVisual />,
  },
  {
    no: "Nº 04",
    eyebrow: "Shared Diary",
    title: (
      <>
        Pass notes in a <em>private</em> diary
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Leave a short entry or an illustrated postcard. You'll see it when your partner writes something, and both phones stay in sync.",
    tags: [
      { label: "Postcards", variant: "accent" },
      { label: "Unread Nudges", variant: "rose" },
      { label: "Two-Person Sync", variant: "tag" },
    ],
    visual: <DiaryVisual />,
    reverse: true,
  },
  {
    no: "Nº 05",
    eyebrow: "Your Day, Wrapped",
    title: (
      <>
        Play the day back in <em>Wrapped</em>
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Your route, timestamps, photos, and redeemed coupons become an 8-chapter recap, with a receipt of the day and a card you can share.",
    tags: [
      { label: "8 Chapters · ~1 Min", variant: "accent" },
      { label: "Route Map", variant: "tag" },
      { label: "Day Receipt", variant: "rose" },
    ],
    visual: <WrappedVisual />,
  },
  {
    no: "Nº 06",
    eyebrow: "Cafés & Date Ideas",
    title: (
      <>
        Rank every <em>kopi</em> you've shared
        <span className="dot-accent">.</span>
      </>
    ),
    description:
      "Keep a ranked list of the cafés, matcha spots, and late-night places you've tried together. Sort them by category, from Nº 01 down, and collect achievements.",
    tags: [
      { label: "Ranked Lists", variant: "accent" },
      { label: "Categories", variant: "tag" },
      { label: "Achievements", variant: "rose" },
    ],
    visual: <CafesVisual />,
    reverse: true,
  },
];
