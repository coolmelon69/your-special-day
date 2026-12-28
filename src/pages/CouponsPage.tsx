import { Helmet } from "react-helmet-async";
import GiftCouponsSection from "@/components/GiftCouponsSection";
import StopsNotReady from "@/components/StopsNotReady";
import Footer from "@/components/Footer";
import { useAdventure } from "@/contexts/AdventureContext";

const CouponsPage = () => {
  const { itineraryState, stopsStatus } = useAdventure();

  return (
    <>
      <Helmet>
        <title>Gift Coupons - Your Special Day</title>
        <meta name="description" content="Redeem your special gift coupons" />
      </Helmet>
      
      <main className="overflow-x-hidden pt-16 md:pt-20">
        {/* What's unlocked is counted from the stops, so a coupon isn't called locked before they're in. */}
        {stopsStatus === "ready" ? (
          <GiftCouponsSection itineraryState={itineraryState} />
        ) : (
          <StopsNotReady className="min-h-[70vh]" />
        )}

        <Footer />
      </main>
    </>
  );
};

export default CouponsPage;




