-- Birthday is optional at trainer card setup: a skipped one is stored as null.
alter table public.profiles alter column birthday drop not null;
