import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { Camera } from "lucide-react";
import HeroSection from "@/components/HeroSection";
import GallerySection from "@/components/GallerySection";
import WrappedTeaserCard from "@/components/WrappedTeaserCard";
import FortuneTellerSection from "@/components/FortuneTellerSection";
import Footer from "@/components/Footer";
import { useCrystalBall } from "@/hooks/useCrystalBall";
import LocationNotice from "@/components/LocationNotice";
import StartHereCard from "@/components/StartHereCard";
import SignedOutHome from "@/components/SignedOutHome";
import { useAdventure } from "@/contexts/AdventureContext";
import { useHeroWords } from "@/hooks/useHeroCopy";
import { heroDescription, heroPageTitle } from "@/utils/heroCopy";

const SignedInHome = () => {
  const words = useHeroWords();
  const heroCopy = words.copy;
  const showCrystalBall = useCrystalBall();

  return (
    <>
      <Helmet>
        <title>{heroCopy ? heroPageTitle(heroCopy) : "Your Special Day"}</title>
        {heroCopy && <meta name="description" content={heroDescription(heroCopy)} />}
      </Helmet>
      
      <main className="overflow-x-hidden pt-16 md:pt-20">
        <StartHereCard />
        <div className="container px-4 min-[360px]:px-5 md:px-6">
          <LocationNotice className="mx-auto mb-5 max-w-[30rem]" />
        </div>
        <HeroSection copy={heroCopy} />
        <GallerySection />
        <WrappedTeaserCard />
        {showCrystalBall && <FortuneTellerSection />}
        <Footer />
        <Link 
          to="/camera" 
          className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 active:scale-95 no-print"
          aria-label="Open Camera"
        >
          <Camera size={24} />
        </Link>
      </main>
    </>
  );
};

/** Whoever this phone has saved as signed in is known from the first draw, so neither page flashes. */
const HomePage = () => {
  const { user } = useAdventure();
  return user ? <SignedInHome /> : <SignedOutHome />;
};

export default HomePage;
