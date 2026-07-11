-- Local calendar dates can be one day ahead of UTC in positive time zones.
-- The client still rejects dates after the user's local current date.
alter table public.encounters
  drop constraint if exists encounters_date_seen_check;

alter table public.encounters
  add constraint encounters_date_seen_check
  check (date_seen <= current_date + 1);
