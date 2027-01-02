/** The details someone gives at setup and can change on their Profile. Import-free. */

/** Names are worn on a card, not stored for a bank. 24 characters is generous for
 *  a nickname and short enough that the card never has to shrink its type. */
export const NAME_LIMIT = 24;

/** Both as YYYY-MM-DD. An empty birthday is fine: it's optional. */
export const isFutureDay = (day: string, today: string): boolean => day !== "" && day > today;
