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
15. **Future unmanaged achievement**: a `user_achievements` row whose catalog code is not one of the 15 managed codes survives `refresh_user_achievements`.
16. **Orphan encounter owner**: an encounter whose `user_id` is absent from `auth.users` is ignored by the migration backfill.
17. **Concurrent refreshes for one user**: two simultaneous encounter writes for the same user serialize on the transaction advisory lock before recalculation.
18. **Concurrent refreshes for different users**: different UUIDs use different 64-bit lock keys in normal operation and do not block one another.
19. **Missing creation timestamp**: when `created_at` is null, `earned_at` is midnight UTC on `date_seen`.

## First completed collection

20. **No completed collections**: a user whose seen taxa do not satisfy any collection does not receive `first_collection_completed`.
21. **First completed collection**: when the user's encounters satisfy the configured slot total for one collection, the user receives exactly one `first_collection_completed`.
22. **Decisive encounter**: `earned_on`, `earned_at`, `encounter_id` and `taxon_id` come from the encounter that first raises the collection to its required slot total.
23. **Two completed collections**: when multiple collections are complete, metadata and earned context use the collection completed first by `date_seen`, `created_at`, `encounter_id`, then `collection_id`.
24. **Delete decisive encounter**: deleting the decisive encounter relinks the achievement if a collection remains complete, or removes it if no collection remains complete.
25. **Historical encounter**: inserting an older encounter can change which collection was completed first and updates earned context without changing `unlocked_at` while the achievement remains earned.
26. **Alternative taxa in one slot**: multiple `collection_taxa` rows sharing a `slot_key` represent alternatives; the first encountered alternative completes the slot once.
27. **Repeated taxon**: repeating a taxon after its slot was completed does not move the collection completion date.
28. **One taxon in several slots**: if the catalog maps one taxon to several slot keys, its first encounter completes those slots together, matching the client collection logic.
29. **Collection backfill**: users with an already completed collection receive `first_collection_completed` when `20260716_first_collection_achievement.sql` runs.
30. **Multiple achievements in one encounter**: an encounter that completes a collection and crosses another milestone produces both candidates; the frontend displays them in one unlock carousel.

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
