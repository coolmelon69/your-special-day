import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import BuddyPicker from "@/components/setup/BuddyPicker";
import { setupButton, setupField } from "@/components/setup/parts";
import { useAdventure } from "@/contexts/AdventureContext";
import { avatarFor } from "@/utils/trainerCard";
import { NAME_LIMIT, isFutureDay } from "@/utils/profileDetails";
import type { Profile } from "@/utils/profile";
import { cn } from "@/lib/utils";

/** On the Profile: what they gave at setup, to change. The team is changed on the Customise page. */
const ProfileDetailsForm = ({ profile }: { profile: Profile }) => {
  const { updateProfile } = useAdventure();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({ displayName: "", trainerName: "", avatarId: "", birthday: "" });
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const futureBirthday = isFutureDay(draft.birthday, today);
  const ready = draft.displayName.trim() !== "" && draft.trainerName.trim() !== "" && !futureBirthday && !saving;
  const set = (change: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...change }));

  if (!open) {
    return (
      <button
        type="button"
        className={cn(setupButton.plain, "w-full")}
        onClick={() => {
          setDraft({
            displayName: profile.displayName,
            trainerName: profile.trainerName,
            avatarId: avatarFor(profile.avatarId).id,
            birthday: profile.birthday,
          });
          setOpen(true);
        }}
      >
        <Pencil aria-hidden />
        Edit your details
      </button>
    );
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setSaving(true);
    const saved = await updateProfile({ ...draft, displayName: draft.displayName.trim(), trainerName: draft.trainerName.trim() });
    setSaving(false);
    if (saved) setOpen(false);
    else toast.error("Your details didn't save. Check your connection and try again.");
  };

  const label = "block text-sm font-semibold text-foreground";
  return (
    <form onSubmit={(event) => void save(event)} className="setup rounded-2xl border border-border bg-card p-5">
      <h2 className="font-serif text-2xl font-semibold text-foreground">Your details</h2>

      <label htmlFor="details-name" className={cn(label, "mt-4")}>
        Your name
      </label>
      <input id="details-name" type="text" autoComplete="given-name" maxLength={NAME_LIMIT} value={draft.displayName} onChange={(e) => set({ displayName: e.target.value })} className={cn(setupField, "mt-2")} />

      <label htmlFor="details-nickname" className={cn(label, "mt-5")}>
        Card nickname
      </label>
      <input id="details-nickname" type="text" maxLength={NAME_LIMIT} value={draft.trainerName} onChange={(e) => set({ trainerName: e.target.value })} className={cn(setupField, "mt-2")} />

      <p className={cn(label, "mb-2.5 mt-5")}>Buddy</p>
      <BuddyPicker value={draft.avatarId} onChange={(avatarId) => set({ avatarId })} />

      <label htmlFor="details-birthday" className={cn(label, "mt-5")}>
        Birthday <span className="font-normal text-quiet">(optional)</span>
      </label>
      <input id="details-birthday" type="date" max={today} value={draft.birthday} onChange={(e) => set({ birthday: e.target.value })} className={cn(setupField, "mt-2")} />
      {futureBirthday && <p className="mt-2 text-sm text-destructive">That date hasn't happened yet. Check the year.</p>}

      <div className="mt-6 flex gap-3">
        <button type="button" className={setupButton.plain} disabled={saving} onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="submit" className={cn(setupButton.primary, "flex-1")} disabled={!ready}>
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
};

export default ProfileDetailsForm;
