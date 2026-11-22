# MLDIS Header Search

The header search now searches across the records already returned to the signed-in user's authorized workspace. It displays a dropdown of matching records, and selecting a result opens the appropriate workspace with the current query retained so the destination list is filtered to that result.

## Searchable records by role

- **Admin:** patients, lab bookings, test catalogue, medicines, prescriptions, stock requests, central stock, invoices and payment receipts.
- **Registration:** patient registry, lab bookings and test catalogue.
- **Doctor:** assigned lab bookings and test catalogue (patient names appear only as part of the scoped booking result).
- **Lab Technician:** lab bookings and test catalogue.
- **Dispensary Staff:** medicines, prescriptions and stock requests. Billing records are not searchable or returned.
- **Store Manager:** medicines, stock requests and central stock.
- **Billing Clerk:** invoices and payment receipts. Patient registry is not searchable.
- **Patient:** only the lab bookings, invoices and receipts present in that patient's authorized state. Patient Registry is not exposed.

## Controls

- Type in the header search to show matching results.
- `Ctrl+K` or `⌘+K` focuses the search field.
- `Arrow Up` / `Arrow Down` changes the highlighted result.
- `Enter` opens the highlighted result.
- `Escape` closes the result panel.
- The clear (`×`) control resets the query.

The search utility does not fetch additional records or widen access. It searches only the state returned by the role-scoped `/api/state` endpoint. The active page's existing filter uses the same query, and the test catalogue is filtered by name, code, category and turnaround time.
