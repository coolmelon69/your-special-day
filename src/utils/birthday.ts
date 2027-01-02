/** Empty birthdays are stored as NULL. Postgres `date` rejects "". */
export const storedBirthday = (value: string | null | undefined): string | null => {
  const day = value?.trim() ?? "";
  return day || null;
};

/** Empty is allowed. A filled date in the future is not. */
export const birthdayAllowed = (value: string, today: string): boolean =>
  !value || value <= today;
