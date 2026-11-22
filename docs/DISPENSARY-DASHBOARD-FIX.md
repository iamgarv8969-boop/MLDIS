# Dispensary dashboard display-error fix

## Root cause

The backend intentionally redacts patient rows for Dispensary Staff to `{ id, name, status }` in `server/policies.js` to limit access to patient data. The shared dashboard was nevertheless computing the Admin-only recent-patient widget for every role and sorting with `registered.localeCompare(...)`. Because `registered` is not present in a redacted patient row, the dashboard threw a runtime TypeError and React displayed its generic error boundary.

## Fix

- Added `getRecentPatientsForDashboard()` in `shared/dashboard-utils.js`.
- The helper returns no recent-patient operational list for non-admin roles.
- Admin rows are sorted safely with string coercion for optional registration dates.
- `Dashboard` now uses this helper rather than sorting all patient records unconditionally.

## Regression tests

Run:

```bash
node --test test/dashboard-utils.test.js
```

Covers:
- Redacted Dispensary Staff patient rows do not trigger a sort error.
- Admin sees complete patient rows sorted newest first.
- Missing dates / malformed rows do not throw.
