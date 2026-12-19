export type RedeemFailure = "signed-out" | "failed";

/** The line shown in the ticket when redeeming doesn't go through. */
export const redeemErrorMessage = (reason: RedeemFailure): string =>
  reason === "signed-out"
    ? "Sign in first to redeem this promise. The Sign in button is in the menu at the top."
    : "The magic had a hiccup, try again!";
