import { CalendarHeart, House, IdCard, LayoutList, Mail, PackageOpen, Settings, Sparkles, Store, Ticket, Users } from "lucide-react";
import type { AdminSectionId } from "@/utils/adminSections";

export const ADMIN_ICONS: Record<AdminSectionId | "contents", React.ComponentType<{ className?: string }>> = {
  contents: LayoutList,
  plans: CalendarHeart,
  coupons: Ticket,
  gifts: PackageOpen,
  shop: Store,
  cards: Mail,
  wrapped: Sparkles,
  home: House,
  partner: Users,
  trainer: IdCard,
  site: Settings,
};
