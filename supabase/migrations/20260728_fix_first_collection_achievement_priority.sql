begin;

update public.achievements
set
  priority = 87,
  updated_at = now()
where code = 'first_collection_completed'
  and priority is distinct from 87;

commit;
