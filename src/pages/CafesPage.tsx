import { useState } from "react";
import { Helmet } from "react-helmet-async";
import { motion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { Coffee, Plus, Trophy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyCard, setupButton } from "@/components/setup/parts";
import { Eyebrow, DisplayHeading } from "@/components/editorial";
import CategoryCard from "@/components/cafes/CategoryCard";
import CafeStats from "@/components/cafes/CafeStats";
import CafesFailed from "@/components/cafes/CafesFailed";
import SampleGuide from "@/components/cafes/SampleGuide";
import { cn } from "@/lib/utils";
import { usePageLook } from "@/hooks/usePageLook";
import { useCafeLists, useCreateCategory } from "@/hooks/useCafes";

const CafesPage = () => {
  const { view, categories, places, retry } = useCafeLists();
  const createCategory = useCreateCategory();
  const look = usePageLook();
  const ours = look === "couple";
  const navigate = useNavigate();
  const nothingYet = view === "ready" && categories.length === 0;
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("🍽");

  const handleCreate = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      toast.error("Name the category first");
      return;
    }
    createCategory.mutate(
      { name, icon },
      {
        onSuccess: (category) => {
          // The first café needs its list first, so carry on to where it's added.
          if (nothingYet) navigate(`/cafes/${category.slug}`);
          toast.success(`${name.trim()} added`);
          setName("");
          setIcon("🍽");
          setIsFormOpen(false);
        },
        onError: (error) => toast.error(error.message),
      }
    );
  };

  return (
    <>
      <Helmet>
        <title>Cafés · Your Special Day</title>
      </Helmet>

      <main className="min-h-screen bg-background px-4 pb-24 pt-28 sm:px-6 md:px-8 lg:px-12">
        <div className={cn("container mx-auto max-w-5xl", nothingYet && "max-w-2xl px-2")}>
          <motion.header
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className={nothingYet ? "setup" : "mb-10 md:mb-14"}
          >
            {/* A linked couple keeps the heading they have always had (utils/pageLook.ts).
                Until it's known whose page this is, the words hold their space unseen. */}
            <div className={look === null ? "invisible" : undefined}>
              <Eyebrow no={nothingYet ? undefined : "Nº 06"}>{ours ? "The hunt" : "Cafés"}</Eyebrow>
              <DisplayHeading className={nothingYet ? "mt-2.5 text-[38px] font-semibold leading-[1.08] md:text-5xl lg:text-5xl" : "mt-4"}>
                {ours ? (
                  <>
                    Everywhere we <em>ate</em>, ranked
                  </>
                ) : (
                  <>
                    Places you've <em>eaten</em>, ranked
                  </>
                )}
                <span className="dot-accent">.</span>
              </DisplayHeading>
              {!nothingYet && <p className="mt-4 max-w-xl font-sans text-base leading-relaxed text-muted-foreground">
                {ours ? (
                  <>
                    One list per craving. Add the places we want to try, tick them off when we go, and the
                    scores decide the winner.
                  </>
                ) : (
                  <>
                    One list per craving. Add the places you want to try, tick them off when you go, and the
                    scores decide the winner.
                  </>
                )}
              </p>}
            </div>
            {!nothingYet && <Link
              to="/cafes/achievements"
              className="tap-44 mt-4 inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wide text-primary hover:text-primary/80"
            >
              <Trophy className="h-4 w-4" aria-hidden />
              Achievements
            </Link>}
          </motion.header>

          {view === "loading" && (
            <p role="status" className="font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
              Loading the lists…
            </p>
          )}

          {view === "signed-out" && <SampleGuide />}

          {view === "failed" && <CafesFailed onRetry={retry} />}

          {view === "ready" && (
            <>
              {categories.length > 0 ? (
                <>
                  <CafeStats categories={categories} places={places} />
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {categories.map((category) => (
                    <CategoryCard
                      key={category.id}
                      category={category}
                      places={places.filter((place) => place.category_id === category.id)}
                    />
                  ))}
                  </div>
                </>
              ) : (
                <EmptyCard
                  icon={Coffee}
                  title="Nothing on the list yet"
                  text={
                    ours
                      ? "Start with the one we argue about most, like fish and chips, matcha or nasi lemak."
                      : "Start with the one you argue about most, like fish and chips, matcha or nasi lemak."
                  }
                >
                  <button type="button" className={cn(setupButton.primary, "mt-6")} onClick={() => setIsFormOpen(true)}>
                    <Plus aria-hidden />
                    Add your first café
                  </button>
                </EmptyCard>
              )}

              {!nothingYet && (
                <Button className="mt-8 min-h-[44px]" onClick={() => setIsFormOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" />
                  New category
                </Button>
              )}
            </>
          )}
        </div>
      </main>

      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">{nothingYet ? "Name your first list" : "New category"}</DialogTitle>
            {nothingYet && <DialogDescription>Cafés go in lists, one per craving. You add the café next.</DialogDescription>}
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="category-name" className="font-mono text-[10px] uppercase tracking-[0.18em]">
                Name
              </Label>
              <Input
                id="category-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Fish & Chips"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="category-icon" className="font-mono text-[10px] uppercase tracking-[0.18em]">
                Icon
              </Label>
              <Input
                id="category-icon"
                value={icon}
                onChange={(event) => setIcon(event.target.value.slice(0, 4))}
                className="w-20 text-center text-xl"
              />
            </div>
            <div className="flex gap-3">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setIsFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={createCategory.isPending}>
                {createCategory.isPending ? "Adding…" : "Add"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default CafesPage;
