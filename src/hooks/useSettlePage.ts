import { useCallback } from "react";
import { useNavigationType } from "react-router-dom";
import { settlePage } from "@/utils/readerPlace";

/** What to call once a new page has taken the old one's place on screen. See readerPlace. */
export const useSettlePage = () => {
  const returning = useNavigationType() === "POP";
  return useCallback(() => settlePage(returning), [returning]);
};
