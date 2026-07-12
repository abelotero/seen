# Achievement system test cases

Apply `20260712_achievements_system.sql` in a non-production Supabase environment before running these cases. Use dedicated test users and create encounters through the normal authenticated API so the trigger is exercised.

## Expected behavior

1. **No encounters**: the user has zero achievements.
2. **First encounter**: the first valid encounter unlocks `first_encounter`, linked to that encounter and taxon.
3. **Five distinct taxa**: five encounters for five taxon IDs unlock `first_encounter` and `species_5`.
4. **Repeated taxon**: five encounters for the same `taxon_id` unlock only `first_encounter`; they do not unlock `species_5`, and the taxon's score is added once.
5. **Normalized countries**: country values are trimmed and lowercased for comparison. Case and surrounding-space variants do not create extra countries; blank or null values do not count.
6. **Very rare species**: the first unique taxon whose `difficulty_label_es` normalizes to `Muy raro` unlocks `first_very_rare_species`, not `first_rare_species`. The two rarity achievements are independent.
7. **Multiple score thresholds**: Seen Score is the sum of `taxa.seen_score` for distinct taxa only. One new taxon unlocks every threshold crossed by that addition.
8. **Deletion rollback**: deleting the encounter that supplied `species_5` recalculates achievements. It is relinked if five taxa remain and removed if the condition is no longer met.
9. **Country edit**: changing `country` recalculates normalized country milestones and their triggering encounter.
10. **Historical insert**: inserting an older encounter recalculates milestone dates and links using `date_seen`, then `created_at`, then `encounter_id`.
11. **All configured milestones**: distinct taxa unlock 5/10/25/50/100; distinct normalized countries unlock 5/10/25; score unlocks 1,000/5,000/10,000.
12. **Stable unlock timestamp**: recalculation updates earned context but preserves the original `unlocked_at` for achievements that remain earned.
13. **Backfill**: existing users receive the same result as a normal refresh using their full canonical encounter history.
14. **RLS**: an authenticated user can read active catalog rows and only their own `user_achievements`; anon users cannot read either table, and clients cannot insert, update or delete achievement rows.
15. **Future unmanaged achievement**: a `user_achievements` row whose catalog code is not one of the 14 managed codes survives `refresh_user_achievements`.
16. **Orphan encounter owner**: an encounter whose `user_id` is absent from `auth.users` is ignored by the migration backfill.
17. **Concurrent refreshes for one user**: two simultaneous encounter writes for the same user serialize on the transaction advisory lock before recalculation.
18. **Concurrent refreshes for different users**: different UUIDs use different 64-bit lock keys in normal operation and do not block one another.
19. **Missing creation timestamp**: when `created_at` is null, `earned_at` is midnight UTC on `date_seen`.

## Useful verification queries

Run these as an administrator in a test environment, replacing the UUID:

```sql
select public.refresh_user_achievements('00000000-0000-0000-0000-000000000000');

select
  a.code,
  ua.earned_on,
  ua.earned_at,
  ua.encounter_id,
  ua.taxon_id,
  ua.metadata
from public.user_achievements ua
join public.achievements a on a.id = ua.achievement_id
where ua.user_id = '00000000-0000-0000-0000-000000000000'
order by ua.earned_on, ua.earned_at, a.priority, a.code;
```
