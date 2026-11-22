# Schedule access rules

## Admin
- Only Admin sees the **Schedules** navigation item.
- Admin can view the organisation-wide rota, create schedule entries, and manage them.
- New entries must be assigned to an active login linked to a Doctor or Staff profile.

## Non-admin accounts
- The full Schedules page is unavailable to all non-admin roles.
- Staff/Doctor schedule data returned by `/api/state` and `/api/v1/schedules` is filtered to the authenticated account's own schedule entries.
- Schedule assignment uses the login `userId` where present. Linked `doctorId` / `staffId` is retained for profile integrity and older linked entries.
- Older demo entries without profile IDs are matched by exact normalized name and role only as a compatibility fallback.
- If no personal shift exists, the dashboard shows an empty state instead of colleagues' schedules.
- Patient accounts see their own lab appointments through the Patient portal; they do not receive the staff rota.

## API enforcement
- Non-admin GET collection and single-record requests are filtered/checked against schedule ownership.
- Schedule create, update, and delete remain Admin-only.
- Snapshot reads use `filterStateForRole`, which returns only the signed-in user's schedule entries.
- Schedule references are validated against existing staff and doctor profiles; one schedule cannot link to both profile types.

## Verification
Run `npm test` after installing project dependencies. Focused schedule ownership tests are in `test/schedule-access.test.js`.
