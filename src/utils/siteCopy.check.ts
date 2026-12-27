/**
 * Test cases for the site's wording. Written BEFORE the rewrite.
 *
 *   node src/utils/siteCopy.check.ts
 *
 * Shafeeq asked for every line that read as AI-written to be reworded. Each
 * case names the file, the old wording that has to be gone and the new wording
 * that has to be there. Tags and line breaks are ignored, so reflowing the JSX
 * doesn't break a case.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

interface CopyCase {
  file: string;
  before: string;
  after: string;
}

const CASES: Record<string, CopyCase[]> = {
  "Home": [
    {
      file: "src/components/HeroSection.tsx",
      before: "One whole day, kept in one place",
      after: "Your whole day is in one place",
    },
    {
      file: "src/components/HeroSection.tsx",
      before: "Every stop we're making, every photo we take, every coupon you get to cash in. It all lives on this page, so start at the top and work your way down the day.",
      after: "The stops we're making, the photos we take and the coupons you can cash in are all here. Start at the top and work your way down the day.",
    },
    {
      file: "src/components/HeroSection.tsx",
      before: "Exhibit A — the general feeling",
      after: "Exhibit A: the general feeling",
    },
    {
      file: "src/pages/HomePage.tsx",
      before: "Happy birthday, Mochi — Your Special Day",
      after: "Happy birthday, Mochi - Your Special Day",
    },
    {
      file: "src/pages/HomePage.tsx",
      before: "One whole day for Mochi, kept in one place: the itinerary, the photos, and every coupon there is to cash in.",
      after: "Mochi's whole day in one place: the itinerary, the photos and the coupons to cash in.",
    },
    {
      file: "src/components/StampCollectionSection.tsx",
      before: "Each stop, a stamp we keep",
      after: "A stamp for each stop",
    },
    {
      file: "src/components/TimelineSection.tsx",
      before: "Wake up to your favorite breakfast with fresh flowers and orange juice",
      after: "Your favorite breakfast, with fresh flowers and orange juice",
    },
    {
      file: "src/components/TimelineSection.tsx",
      before: "Pick out the most beautiful bouquet from the local flower market",
      after: "Pick out a bouquet at the local flower market",
    },
    {
      file: "src/components/TimelineSection.tsx",
      before: "Capturing beautiful moments at our favorite spot in the park",
      after: "Photos at our favorite spot in the park",
    },
    {
      file: "src/components/TimelineSection.tsx",
      before: "Elegant candlelit dinner with a stunning city view",
      after: "Candlelit dinner with a view of the city",
    },
    {
      file: "src/components/TimelineSection.tsx",
      before: "You are ${locationResult.distance}m away from the location. Please go to ${item.title} location to check in.",
      after: "You're ${locationResult.distance}m away. Go to ${item.title} to check in.",
    },
    {
      file: "src/components/TimelineSection.tsx",
      before: "Unable to verify your location. Please try again.",
      after: "We couldn't check your location. Please try again.",
    },
    {
      file: "src/components/TimelineSection.tsx",
      before: "Location information is unavailable. Please ensure location services are enabled on your device.",
      after: "We couldn't get your location. Check that location services are on.",
    },
    {
      file: "src/components/WrappedTeaserCard.tsx",
      before: "Eleven little chapters of us — the turning point, the day it got official, the days we've counted, and a promise or two. Press play.",
      after: "Eleven little chapters about us: the turning point, the day it got official, the days we've counted and a promise or two.",
    },
    {
      file: "src/components/GallerySection.tsx",
      before: "shot on the disposable, developed, pasted in.",
      after: "all shot on the disposable, then developed and pasted in.",
    },
    {
      file: "src/components/GallerySection.tsx",
      before: "that magical sunset walk",
      after: "that sunset walk",
    },
    {
      file: "src/components/Footer.tsx",
      before: "Made by hand, over more nights than I'll admit, for Mochi",
      after: "Made by hand for Mochi, over a lot of nights",
    },
    {
      file: "src/components/Footer.tsx",
      before: "no rights reserved, all of it yours",
      after: "no rights reserved, it's all yours",
    },
    {
      file: "src/components/FortuneTellerSection.tsx",
      before: "Choose a prediction type above to begin",
      after: "Pick one above to start",
    },
  ],
  "Crystal ball answers": [
    {
      file: "src/utils/predictions.ts",
      before: "Your smile lights up my world every single day",
      after: "Your smile makes my day, every day",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You have the most beautiful and kind heart",
      after: "You have the kindest heart",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your kindness inspires me to be a better person",
      after: "You're so kind that it makes me want to be a better person",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You have an incredible ability to make others feel special",
      after: "You're so good at making people feel special",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your creativity and imagination amaze me",
      after: "The things you come up with amaze me",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You bring so much joy and light into my life",
      after: "You make my life so much happier",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your strength and resilience inspire me",
      after: "You're so strong, and I look up to you for it",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You have the most wonderful sense of humor",
      after: "You're so funny",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your compassion and empathy are truly beautiful",
      after: "I love how much you care about people",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You make ordinary moments feel magical",
      after: "Even ordinary days feel special with you",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your intelligence and wisdom always impress me",
      after: "You're so smart, and it impresses me every time",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You have a way of making everything feel right",
      after: "Everything feels right when I'm with you",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your presence alone makes my day brighter",
      after: "Just having you around makes my day better",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You are more beautiful than words can express",
      after: "You're more beautiful than I know how to say",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You have an incredible sense of humor that brightens every room",
      after: "You can make a whole room laugh",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your creativity knows no bounds and inspires everyone around you",
      after: "You never run out of ideas, and it rubs off on everyone around you",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You make everyone feel special and valued",
      after: "You make everyone feel like they matter",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You have a natural gift for making people feel comfortable",
      after: "People just feel comfortable around you",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your intuition and wisdom guide you beautifully through life",
      after: "You trust your gut, and it guides you well",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You have a rare ability to find beauty in the simplest things",
      after: "You find something beautiful in the simplest things",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your positive energy is contagious and uplifting",
      after: "Your good mood is contagious",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You possess an inner strength that's truly admirable",
      after: "You have an inner strength I really admire",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You have a magical way of turning ordinary moments into memories",
      after: "You turn ordinary days into memories",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your empathy and understanding make you an amazing friend",
      after: "You really get people, and that makes you an amazing friend",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You have a unique perspective that always brings fresh insights",
      after: "You always see things in a way I wouldn't have thought of",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your passion for life is inspiring and infectious",
      after: "You're so excited about life, and it's infectious",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You have a gift for making others feel heard and understood",
      after: "People feel heard when they talk to you",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Your gentle spirit brings peace to those around you",
      after: "You're gentle, and it calms the people around you",
    },
    {
      file: "src/utils/predictions.ts",
      before: "You have an extraordinary ability to see the best in people",
      after: "You always see the best in people",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Cooking together a romantic halal dinner at home, then watching a movie",
      after: "Cook a halal dinner together at home, then watch a movie",
    },
    {
      file: "src/utils/predictions.ts",
      before: "A day trip to Genting Highlands (within 80km), enjoy the cool weather and halal food",
      after: "A day trip to Genting Highlands, for the cool weather and halal food",
    },
    {
      file: "src/utils/predictions.ts",
      before: "A romantic evening at KL Tower with halal dinner at Atmosphere 360",
      after: "An evening at KL Tower with halal dinner at Atmosphere 360",
    },
    {
      file: "src/utils/predictions.ts",
      before: "Enjoy romantic time together",
      after: "Spend some time together",
    },
  ],
  "Stamps": [
    {
      file: "src/pages/StampsPage.tsx",
      before: "Every stop we make becomes a stamp we keep",
      after: "We get a stamp at every stop",
    },
    {
      file: "src/pages/StampsPage.tsx",
      before: "Check in at each place along the way. Snap a memory, press the stamp, and watch the day fill in — every checkpoint unlocks a little reward.",
      after: "Check in at each place, take a photo and press the stamp. Every checkpoint unlocks a little reward.",
    },
    {
      file: "src/pages/StampsPage.tsx",
      before: "one day worth keeping.",
      after: "all in one day.",
    },
    {
      file: "src/pages/StampsPage.tsx",
      before: "stamps collected — keep going, the day's just warming up.",
      after: "stamps collected. Keep going!",
    },
    {
      file: "src/pages/StampsPage.tsx",
      before: "of the day complete and stamped in.",
      after: "of the day done.",
    },
    {
      file: "src/pages/StampsPage.tsx",
      before: "Follow the indicator to discover this secret location!",
      after: "Follow the indicator to find this secret spot!",
    },
    {
      file: "src/pages/StampsPage.tsx",
      before: "You are ${locationResult.distance}m away from the location. Please go to ${item.title} location to check in.",
      after: "You're ${locationResult.distance}m away. Go to ${item.title} to check in.",
    },
    {
      file: "src/pages/StampsPage.tsx",
      before: "Unable to verify your location. Please try again.",
      after: "We couldn't check your location. Please try again.",
    },
    {
      file: "src/components/DistanceIndicator.tsx",
      before: "You've successfully reached the secret destination.",
      after: "You found the secret spot.",
    },
    {
      file: "src/components/PokeStopRevealModal.tsx",
      before: "Nothing to catch at this one — coins only.",
      after: "Nothing to catch at this one, just coins.",
    },
    {
      file: "src/components/PhotoCaptureModal.tsx",
      before: "Unable to access camera. Please check permissions or use file upload instead.",
      after: "We couldn't open the camera. Check the camera permission, or upload a photo instead.",
    },
  ],
  "Coupons and scanning": [
    {
      file: "src/components/GiftCouponsSection.tsx",
      before: "No expiry, ever — use them whenever you like",
      after: "They never expire, so use them whenever you like",
    },
    {
      file: "src/components/GiftCouponsSection.tsx",
      before: "The day's yours. Go collect it",
      after: "Go and collect more stamps",
    },
    {
      file: "src/components/GiftCouponsSection.tsx",
      before: "Every stamp you press prints one more ticket into the book.",
      after: "Every stamp you press adds one more ticket to the book.",
    },
    {
      file: "src/components/VoucherModal.tsx",
      before: "✓ Spent — hope it was a good one",
      after: "✓ Spent. Hope it was a good one",
    },
    {
      file: "src/pages/RedemptionSuccessPage.tsx",
      before: "Redeemed — Your Special Day",
      after: "Redeemed - Your Special Day",
    },
    {
      file: "src/pages/RedemptionSuccessPage.tsx",
      before: "That one is spent — and that's the whole point. It stays in the book with its torn edge, so we can always see it happened.",
      after: "That one's spent. It stays in the book with its torn edge, so we can always see it happened.",
    },
    {
      file: "src/components/GiftClaimSlip.tsx",
      before: "This card has already been opened — its gift is in the book.",
      after: "This card has already been opened, and its gift is in the book.",
    },
    {
      file: "src/components/GiftClaimSlip.tsx",
      before: "No card carries that code.",
      after: "No card has that code.",
    },
    {
      file: "src/pages/ScanQRPage.tsx",
      before: "This gift has already found its home.",
      after: "Someone has already opened this gift.",
    },
    {
      file: "src/pages/ScanQRPage.tsx",
      before: "Unable to redeem coupon. Please try again.",
      after: "We couldn't redeem that coupon. Please try again.",
    },
    {
      file: "src/pages/ScanQRPage.tsx",
      before: "Your device doesn't have a camera or camera access is not supported.",
      after: "This device has no camera, or the browser can't use it.",
    },
    {
      file: "src/pages/ScanQRPage.tsx",
      before: "Unable to access camera. Please check permissions and try again.",
      after: "We couldn't open the camera. Check the camera permission and try again.",
    },
  ],
  "Diary": [
    {
      file: "src/pages/DiaryPage.tsx",
      before: "The things we meant to say out loud",
      after: "Things we meant to tell each other",
    },
    {
      file: "src/pages/DiaryPage.tsx",
      before: "One page each, whenever the day earns it. Write it down, pick the mood it arrived in, keep a photo or four — then go and leave something on theirs.",
      after: "One page each, on any day worth writing about. Pick a mood, add up to four photos, then go and leave something on theirs.",
    },
    {
      file: "src/pages/DiaryPage.tsx",
      before: "Nobody is paired with this diary yet, so every page is yours alone — which is a perfectly good way to keep one. Link up and you'll be writing into the same book.",
      after: "Nobody is paired with this diary yet, so every page is yours. That's fine too. Link up and you'll both write in the same book.",
    },
    {
      file: "src/pages/DiaryPage.tsx",
      before: "Nothing either of you wrote is lost — this is only the fetch failing. Give it a moment and open it again.",
      after: "Nothing either of you wrote is lost. The page just didn't load, so give it a moment and open it again.",
    },
    {
      file: "src/pages/DiaryPage.tsx",
      before: "Start with today — the tiny, unremarkable version of it. Those are the ones worth having written down a year from now.",
      after: "Start with today, even if nothing much happened. Those are the days worth having written down a year from now.",
    },
    {
      file: "src/components/diary/DiaryComposer.tsx",
      before: "of those fit — ${MAX_PHOTOS} photos per entry.",
      after: "of those fit. Each entry takes ${MAX_PHOTOS} photos.",
    },
    {
      file: "src/components/diary/DiaryComposer.tsx",
      before: "That rewrite didn't save. Your words are still here — try again.",
      after: "That rewrite didn't save. Your words are still here, so try again.",
    },
    {
      file: "src/components/diary/DiaryComposer.tsx",
      before: "\"That didn't save. Your words are still here — try again.",
      after: "\"That didn't save. Your words are still here, so try again.",
    },
    {
      file: "src/components/diary/DiaryComposer.tsx",
      before: "Write an entry for the shared diary — a title,",
      after: "Write an entry for the shared diary: a title,",
    },
    {
      file: "src/components/diary/DiaryComposer.tsx",
      before: "Title — optional",
      after: "Title (optional)",
    },
    {
      file: "src/components/diary/DiaryComposer.tsx",
      before: "How it felt — optional",
      after: "How it felt (optional)",
    },
    {
      file: "src/components/diary/DiaryComposer.tsx",
      before: "How the day actually went. Jangan malu-malu — nobody else is reading this.",
      after: "How the day actually went. Jangan malu-malu, nobody else is reading this.",
    },
    {
      file: "src/components/diary/DiaryComposer.tsx",
      before: "is the limit — remove one to swap it in.",
      after: "is the limit. Remove one to swap it in.",
    },
    {
      file: "src/utils/diaryValidation.ts",
      before: "That's a bit long — keep it under",
      after: "That's a bit long. Keep it under",
    },
    {
      file: "src/utils/diaryValidation.ts",
      before: "That title's a mouthful — keep it under",
      after: "That title's a mouthful. Keep it under",
    },
    {
      file: "src/utils/diaryValidation.ts",
      before: "photos per entry — pick your favourites.",
      after: "photos per entry, so pick your favourites.",
    },
    {
      file: "src/utils/diaryValidation.ts",
      before: "That date doesn't look right — pick a day from the calendar.",
      after: "That date doesn't look right. Pick a day from the calendar.",
    },
    {
      file: "src/utils/diaryValidation.ts",
      before: "That day hasn't happened yet — pick today or earlier.",
      after: "That day hasn't happened yet. Pick today or earlier.",
    },
  ],
  "Cafes": [
    {
      file: "src/pages/CafesPage.tsx",
      before: "tick them off when we go, and let the scores argue it out.",
      after: "tick them off when we go, and the scores decide the winner.",
    },
    {
      file: "src/pages/CafesPage.tsx",
      before: "Start with the one we argue about most — fish and chips, matcha, nasi lemak.",
      after: "Start with the one we argue about most, like fish and chips, matcha or nasi lemak.",
    },
    {
      file: "src/pages/CafeCategoryPage.tsx",
      before: "Still to try — {wishlist.length}",
      after: "Still to try: {wishlist.length}",
    },
    {
      file: "src/pages/CafeAchievementsPage.tsx",
      before: "Every visit, a badge earned",
      after: "The badges we've earned",
    },
    {
      file: "src/pages/CafeAchievementsPage.tsx",
      before: "Badge unlocked — ${achievement.title}",
      after: "Badge unlocked: ${achievement.title}",
    },
    {
      file: "src/components/cafes/PlaceSheet.tsx",
      before: "Photo upload failed — you may need to sign in first",
      after: "Photo upload failed. You may need to sign in first",
    },
    {
      file: "src/hooks/useCafes.ts",
      before: "Sign in first — the café lists are tied to your account.",
      after: "Sign in first. The café lists are tied to your account.",
    },
    {
      file: "src/hooks/useCafes.ts",
      before: "Sign in first — only signed-in accounts can change the lists.",
      after: "Sign in first. Only signed-in accounts can change the lists.",
    },
    {
      file: "src/utils/cafePlaces.ts",
      before: "Google Places did not load — check the API key restrictions",
      after: "Google search isn't available right now. Please try again later.",
    },
  ],
  "Memory book and Wrapped": [
    {
      file: "src/pages/MemoryBookPage.tsx",
      before: "Memory Book — Your Special Day",
      after: "Memory Book - Your Special Day",
    },
    {
      file: "src/pages/MemoryBookPage.tsx",
      before: "Start capturing photos at stamps to build your memory book — every adventure deserves a page.",
      after: "Take photos at your stamps to start building your memory book.",
    },
    {
      file: "src/components/DevelopFilmPanel.tsx",
      before: "Add stops to the itinerary first — a photo needs somewhere to belong before it can go in the book.",
      after: "Add stops to the itinerary first. A photo needs a stop before it can go in the book.",
    },
    {
      file: "src/components/DevelopFilmPanel.tsx",
      before: "Nothing filed yet — choose a stop for a frame to start.",
      after: "Nothing filed yet. Choose a stop for a frame to start.",
    },
    {
      file: "src/components/wrapped/copy.ts",
      before: "Nothing collected yet — here's a preview",
      after: "Nothing collected yet, so here's a preview",
    },
    {
      file: "src/components/wrapped/ShareCardSlide.tsx",
      before: "Could not save the image — screenshot this card instead",
      after: "Could not save the image. Screenshot this card instead",
    },
  ],
  "Trainer card and linking": [
    {
      file: "src/pages/TrainerCardPage.tsx",
      before: "Your adventure, in one card",
      after: "Your adventure on a card",
    },
    {
      file: "src/pages/TrainerCardPage.tsx",
      before: "Sign in and set up your trainer profile — the card builds itself from there.",
      after: "Sign in and set up your trainer profile, and the card builds itself from there.",
    },
    {
      file: "src/components/TrainerCard.tsx",
      before: "Nothing here yet — a place lands on this list once you both rate it 4.5 or higher.",
      after: "Nothing here yet. A place lands on this list once you both rate it 4.5 or higher.",
    },
    {
      file: "src/components/TrainerOnboarding.tsx",
      before: "That date hasn't happened yet — check the year.",
      after: "That date hasn't happened yet. Check the year.",
    },
    {
      file: "src/components/LinkPartner.tsx",
      before: "Your journeys are shared from here — stamps, coupons, timeline, and photos, all one story now.",
      after: "From now on you share your stamps, coupons, timeline and photos.",
    },
    {
      file: "src/components/LinkPartner.tsx",
      before: "journey — their stamps, coupons, timeline and photos become yours too, and every one from here on is shared.",
      after: "journey. Their stamps, coupons, timeline and photos become yours too, and all new ones are shared.",
    },
    {
      file: "src/components/LinkPartner.tsx",
      before: "Your bag, coins, and trainer card stay personal — you each remain a distinct trainer.",
      after: "Your bag, coins and trainer card stay personal. You're still two separate trainers.",
    },
    {
      file: "src/components/LinkPartner.tsx",
      before: "not merged — and the link is permanent, so there's no undo for this one.",
      after: "not merged. The link is permanent, so you can't undo it.",
    },
    {
      file: "src/components/LinkPartner.tsx",
      before: "enter it below to join their world.",
      after: "enter it below to join them.",
    },
    {
      file: "src/components/LinkPartner.tsx",
      before: "Enter the code they generated to share one journey from here on.",
      after: "Enter your partner's code to start sharing one journey.",
    },
    {
      file: "src/utils/couples.ts",
      before: "That code doesn't match anything — double-check the letters and try again.",
      after: "That code doesn't match anything. Check the letters and try again.",
    },
    {
      file: "src/utils/couples.ts",
      before: "You're already paired with someone — this account can't link twice.",
      after: "You're already paired with someone, and this account can't link twice.",
    },
    {
      file: "src/utils/couples.ts",
      before: "Almost there — finish setting up your trainer profile first, then come back and link.",
      after: "Almost there! Finish setting up your trainer profile first, then come back and link.",
    },
    {
      file: "src/utils/couples.ts",
      before: "Nothing changed — please try again.",
      after: "Nothing changed, so please try again.",
    },
    {
      file: "src/utils/couples.ts",
      before: "The database is missing the coin functions — run sql/",
      after: "The database is missing the coin functions. Run sql/",
    },
    {
      file: "src/utils/couples.ts",
      before: "You're signed out — sign in and try again.",
      after: "You're signed out. Sign in and try again.",
    },
    {
      file: "src/utils/couples.ts",
      before: "No partner linked yet — link one first, then you can top them up.",
      after: "No partner linked yet. Link one first, then you can top them up.",
    },
  ],
  "Bag and shop": [
    {
      file: "src/components/BagTab.tsx",
      before: "Your bag fills as the day unfolds.",
      after: "Your bag fills up as the day goes on.",
    },
    {
      file: "src/components/BagTab.tsx",
      before: "That didn't go through — it may already have been spent on another device. Your coupon is still here; try again in a moment.",
      after: "That didn't go through. It may already have been spent on another device. Your coupon is still here, so try again in a moment.",
    },
    {
      file: "src/components/BagTab.tsx",
      before: "Teasing — tap to reveal",
      after: "Teasing. Tap to reveal",
    },
    {
      file: "src/components/BagTab.tsx",
      before: "On hold — this one's been taken off the shop for now.",
      after: "This one's on hold because it's off the shop for now.",
    },
    {
      file: "src/components/BagTab.tsx",
      before: "Redeeming uses it up. It leaves your bag.",
      after: "Redeeming uses it up and takes it out of your bag.",
    },
    {
      file: "src/components/ShopDetailDialog.tsx",
      before: "Teasing — reveal it from the Bag tab.",
      after: "Teasing. Reveal it from the Bag tab.",
    },
    {
      file: "src/components/ShopTab.tsx",
      before: "That didn't go through — check your balance, or the last one may have just sold out.",
      after: "That didn't go through. Check your balance, or the last one may have just sold out.",
    },
    {
      file: "src/components/ShopTab.tsx",
      before: "That didn't go through — check your balance, or you may already own it.",
      after: "That didn't go through. Check your balance, or you may already own it.",
    },
    {
      file: "src/components/ShopTab.tsx",
      before: "The shelves are bare right now. Come back — the Mart restocks.",
      after: "The shelves are bare right now. Come back later, the Mart restocks.",
    },
    {
      file: "src/utils/shop.ts",
      before: "The chase pull. Art to the edge, gold rim, your name stamped in foil.",
      after: "The chase pull, with art to the edge, a gold rim and your name stamped in foil.",
    },
    {
      file: "src/utils/trainerCard.ts",
      before: "The chase pull. Art to the edge, gold rim, your name in foil.",
      after: "The chase pull, with art to the edge, a gold rim and your name in foil.",
    },
    {
      file: "src/utils/shop.ts",
      before: "The real thing. Tilt it and the art window catches the light.",
      after: "The art window catches the light when you tilt it.",
    },
    {
      file: "src/utils/trainerCard.ts",
      before: "Etched metal, whole card. Tilt it and the glints move.",
      after: "Etched metal across the whole card. The glints move when you tilt it.",
    },
    {
      file: "src/utils/shop.ts",
      before: "A line under your name that only you get to have.",
      after: "Your own line under your name.",
    },
    {
      file: "src/utils/shop.ts",
      before: "Four cats, four moods.",
      after: "Four cats, each in a different mood.",
    },
  ],
  "Shop item promises": [
    {
      file: "src/utils/itemActions.ts",
      before: "I make you a drink. Your recipe, your glass, brought to you.",
      after: "I make you a drink from your recipe, in your glass, and bring it to you.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Five minutes of shoulders, no phone in my other hand.",
      after: "A five-minute shoulder rub, with no phone in my other hand.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Ice cream run. Whatever the weather, whatever the hour.",
      after: "I go on an ice cream run, whatever the weather or the time.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Chocolate, hand-fed, in the passenger seat. Your hands stay down.",
      after: "I hand-feed you chocolate in the passenger seat, and your hands stay down.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Fifteen minutes of back massage, properly, not the lazy version.",
      after: "A proper fifteen-minute back massage, not the lazy version.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Tea in your hands every night for a week. Seven nights, I'm counting.",
      after: "I bring you tea every night for a week. All seven nights, I'm counting.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Bad day rescue. I take every chore tonight and you do nothing at all.",
      after: "For a bad day: I do every chore tonight and you do nothing at all.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Total rescue. Sleep in as long as you want — I handle the entire day.",
      after: "Sleep in as long as you want and I'll handle the whole day.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "A reset day. Nothing on the calendar, and you pick every single thing.",
      after: "A reset day with nothing on the calendar, and you pick every single thing.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Cancel one bad mood. Argument dropped, and I never bring it back up.",
      after: "This cancels one bad mood. We drop the argument and I never bring it back up.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Get out of anything — dinner, party, phone call. I make the excuse.",
      after: "Get out of anything, like a dinner, a party or a phone call. I make the excuse.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Double coins for a day, and I match it for real — your spend is on me.",
      after: "Double coins for a day, and I match it for real by paying for what you spend.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Our favourite thing, again. Same place, same order, same everything.",
      after: "We do our favourite thing again, same place and same order.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Whatever I feel, you feel. Matching something — outfit, ink, promise. You pick.",
      after: "Whatever I feel, you feel. We match something, like an outfit, ink or a promise, and you pick.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "Drop everything right now. We go out, no plan, no destination.",
      after: "We drop everything right now and go out with no plan and no destination.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "I'm up before you. Coffee made, curtains open, the morning already handled.",
      after: "I get up before you, make the coffee, open the curtains and sort out the morning.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "One whole evening. Both phones off, nowhere to be, nobody else invited.",
      after: "One whole evening with both phones off, nowhere to be and nobody else invited.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "A snack, delivered to wherever you are, whatever you're doing.",
      after: "I bring you a snack wherever you are, whatever you're doing.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "One wish, granted on the spot. No saving it for later.",
      after: "One wish, granted on the spot. You can't save it for later.",
    },
    {
      file: "src/utils/itemActions.ts",
      before: "The unrefusable. One thing, anything. I cannot say no.",
      after: "Ask me for any one thing and I can't say no.",
    },
  ],
  "Admin panel": [
    {
      file: "src/components/admin/AdminSettings.tsx",
      before: "Custom stamps and coupons are automatically shown together with default items. They appear after the default items in the list.",
      after: "Custom stamps and coupons show up in the same list as the default ones, after them.",
    },
    {
      file: "src/components/admin/AdminSettings.tsx",
      before: "When off, the site is public for everyone — the /cafes pages stay public either way.",
      after: "When off, anyone can see the site. The /cafes pages stay public either way.",
    },
    {
      file: "src/components/admin/AdminSettings.tsx",
      before: "The shop budget is deliberately tight. Use this if a rare-item roll or a tight day locked her out of something that matters — one grant, up to 500 coins at a time.",
      after: "The shop budget is tight on purpose. If a rare-item roll or a tight day locked her out of something that matters, you can grant up to 500 coins at a time.",
    },
    {
      file: "src/components/admin/AdminSettings.tsx",
      before: "No linked partner yet — link one in Partner link above.",
      after: "No linked partner yet. Link one in Partner link above.",
    },
    {
      file: "src/components/admin/CoinRewardsCard.tsx",
      before: "Never — only the last checkpoint comes up rare.",
      after: "Never. Only the last checkpoint comes up rare.",
    },
    {
      file: "src/components/admin/CoinRewardsCard.tsx",
      before: "What the day is worth, in coins. The payouts below pay once per thing — one per level tier, one per checkpoint photographed, one per stamp — so raising a number doesn't re-pay what's already been earned.",
      after: "How many coins the day is worth. Each payout below is paid once per level tier, per checkpoint photographed or per stamp, so raising a number doesn't re-pay what's already been earned.",
    },
    {
      file: "src/components/admin/CoinRewardsCard.tsx",
      before: "What a stamp with a place to travel to hands over when she checks in there. The database pays these; the odds below are rolled in her browser and take effect on her next page load.",
      after: "What she gets for checking in at a stamp that has a location. The database pays these. The odds below are rolled in her browser and take effect on her next page load.",
    },
    {
      file: "src/components/admin/CouponsManager.tsx",
      before: "Hiding takes a coupon out of her book — even one she already unlocked — and gives it back untouched when you show it again.",
      after: "Hiding takes a coupon out of her book, even one she already unlocked. Show it again and it comes back untouched.",
    },
    {
      file: "src/components/admin/CouponsManager.tsx",
      before: "Coin price (optional — blank means free)",
      after: "Coin price (optional, blank means free)",
    },
    {
      file: "src/components/admin/MysteryGiftsManager.tsx",
      before: "A printed card, a sealed coupon. First scan takes it — after that the card is spent, even if someone photographs it.",
      after: "Each gift is a printed card with a sealed coupon. The first scan takes it, and after that the card is spent, even if someone photographs it.",
    },
    {
      file: "src/components/admin/MysteryGiftsManager.tsx",
      before: "The coupons route prints in rose only — see",
      after: "The coupons route prints in rose only. See",
    },
    {
      file: "src/components/admin/MysteryGiftsManager.tsx",
      before: "Already opened — it's hers now",
      after: "Already opened, so it's hers now",
    },
    {
      file: "src/components/admin/PartnerLink.tsx",
      before: "Could not copy the code — select and copy it manually.",
      after: "Could not copy the code. Select it and copy it yourself.",
    },
    {
      file: "src/components/admin/PartnerLink.tsx",
      before: "Only the pair owner can — check you're signed in as them.",
      after: "Only the pair owner can, so check you're signed in as them.",
    },
    {
      file: "src/components/admin/PartnerLink.tsx",
      before: "Linking joins your accounts into one shared adventure. Whoever redeems your code joins your journey — your stamps,",
      after: "Linking joins your two accounts. Whoever redeems your code joins your journey. Your stamps,",
    },
    {
      file: "src/components/admin/PartnerLink.tsx",
      before: "Shared from here on — stamps, coupons, photos and the timeline are one journey now.",
      after: "You share stamps, coupons, photos and the timeline from here on.",
    },
    {
      file: "src/components/admin/PartnerLink.tsx",
      before: "And their own progress from before you linked was already removed at link time — unlinking can't bring that back.",
      after: "Their own progress from before you linked was already removed at link time, and unlinking can't bring that back.",
    },
    {
      file: "src/components/admin/ShopManager.tsx",
      before: "Under 9 coins — open from level 1.",
      after: "Under 9 coins, open from level 1.",
    },
    {
      file: "src/components/admin/ShopManager.tsx",
      before: "9 to 16 coins — opens at level 2.",
      after: "9 to 16 coins, opens at level 2.",
    },
    {
      file: "src/components/admin/ShopManager.tsx",
      before: "17 coins and up — opens at level 3.",
      after: "17 coins and up, opens at level 3.",
    },
    {
      file: "src/components/admin/ShopManager.tsx",
      before: "What each item costs, how many are left to sell, and the promise it's redeemed for. Price decides which shelf it sits on, and a shelf is what a level unlocks. The eye takes an item out of the shop entirely — hidden isn't sold out, and a hidden coupon can't be spent from the bag either.",
      after: "Set what each item costs, how many are left to sell and the promise it's redeemed for. The price decides which shelf an item sits on, and levels unlock shelves. The eye takes an item out of the shop completely. Hidden isn't the same as sold out, and a hidden coupon can't be spent from the bag either.",
    },
    {
      file: "src/components/admin/ShopManager.tsx",
      before: "stock — leave empty for unlimited",
      after: "stock (leave empty for unlimited)",
    },
    {
      file: "src/components/admin/ShopManager.tsx",
      before: "Hidden — tap to show",
      after: "Hidden. Tap to show",
    },
    {
      file: "src/components/admin/ShopManager.tsx",
      before: "Showing — tap to hide",
      after: "Showing. Tap to hide",
    },
    {
      file: "src/components/admin/ShopManager.tsx",
      before: "Saved — the shop is showing this now.",
      after: "Saved. The shop is showing this now.",
    },
    {
      file: "src/components/admin/StampsManager.tsx",
      before: "Hiding takes a stamp out of the journey and gives it back untouched when you show it again",
      after: "Hiding takes a stamp out of the journey, and it comes back untouched when you show it again",
    },
    {
      file: "src/components/admin/StampsManager.tsx",
      before: "` — ${hiddenCount} hidden right now`",
      after: "` (${hiddenCount} hidden right now)`",
    },
    {
      file: "src/components/admin/StampsManager.tsx",
      before: "sets what checking that stamp in is worth — both partners earn it.",
      after: "sets what checking that stamp in is worth, and both partners earn it.",
    },
    {
      file: "src/components/admin/StampsManager.tsx",
      before: "Wake up to your favorite breakfast...",
      after: "Your favorite breakfast...",
    },
    {
      file: "src/components/admin/TeamControl.tsx",
      before: "Picked once during setup and locked on the card itself. Change one here if it was a mis-tap — it recolours that trainer's whole card.",
      after: "Each trainer picks a team once during setup, and the card locks it. If it was a mis-tap, change it here. It recolours that trainer's whole card.",
    },
    {
      file: "src/components/admin/TeamControl.tsx",
      before: "The database is missing the team functions — run",
      after: "The database is missing the team functions. Run",
    },
    {
      file: "src/components/admin/TeamControl.tsx",
      before: "No trainer card yet — finish the setup and the team will show up here.",
      after: "No trainer card yet. Finish the setup and the team will show up here.",
    },
    {
      file: "src/components/admin/TrainerLevelsManager.tsx",
      before: "default — override per stamp in Stamps",
      after: "default, override per stamp in Stamps",
    },
    {
      file: "src/components/admin/TrainerLevelsManager.tsx",
      before: "Preview — your progress",
      after: "Preview: your progress",
    },
    {
      file: "src/components/admin/WrappedSlidesManager.tsx",
      before: "No custom slides yet — add one to close out the wrapped story with your own message.",
      after: "No custom slides yet. Add one to end the wrapped story with your own message.",
    },
    {
      file: "src/components/admin/WrappedTemplateEditor.tsx",
      before: "The opening card — first thing they see.",
      after: "The opening card, the first thing they see.",
    },
    {
      file: "src/components/admin/WrappedTemplateEditor.tsx",
      before: "Mock hint — shown when nothing was collected",
      after: "Mock hint (shown when nothing was collected)",
    },
    {
      file: "src/components/admin/WrappedTemplateEditor.tsx",
      before: "Heading — the emphasis part renders in rose italic",
      after: "Heading (the emphasis part shows in rose italic)",
    },
    {
      file: "src/pages/PrintGiftsPage.tsx",
      before: "Order on the sheet — drag to rearrange",
      after: "Order on the sheet (drag to rearrange)",
    },
    {
      file: "src/pages/PrintGiftsPage.tsx",
      before: "Not on the sheet yet — tick it to include it.",
      after: "Not on the sheet yet. Tick it to include it.",
    },
  ],
  "Sign-up and password emails": [
    {
      file: "email-templates/confirm-signup.html",
      before: "One tap and you're in. Confirm your email to start your journey.",
      after: "Confirm your email and you're in.",
    },
    {
      file: "email-templates/reset-password.html",
      before: "No worries. Tap below to set a new one. This link expires soon, so don't wait too long.",
      after: "Tap below to set a new one. This link expires soon.",
    },
    {
      file: "email-templates/reset-password.html",
      before: "Didn't request this? Ignore this email — your password stays unchanged.",
      after: "Didn't ask for this? Ignore this email and your password stays the same.",
    },
  ],
};

/** Source text with emphasis tags and <br />, {" "} and line breaks flattened, so copy reads as one line. */
const flatten = (source: string) =>
  source
    .replace(/<\/?(?:em|strong|br)\s*\/?>/g, "")
    .replace(/\{" "\}/g, " ")
    .replace(/\s+/g, " ");

const sources = new Map<string, string>();
const read = (file: string) => {
  if (!sources.has(file)) sources.set(file, flatten(readFileSync(file, "utf8")));
  return sources.get(file)!;
};

const problems: string[] = [];
let checked = 0;
for (const [page, cases] of Object.entries(CASES)) {
  for (const { file, before, after } of cases) {
    checked += 1;
    if (read(file).includes(before)) problems.push(`${page} · ${file}: old wording is still there: ${before}`);
    if (!read(file).includes(after)) problems.push(`${page} · ${file}: new wording is missing: ${after}`);
  }
}

assert.equal(problems.length, 0, `${problems.length} problems\n${problems.join("\n")}`);
console.log(`siteCopy.check: all ${checked} lines good`);
