# Schedule Management

The Admin Schedules page supports creating, editing and deleting staff/doctor schedule entries.

## Admin actions
- **Add schedule** assigns a shift to an active login linked to a staff or doctor profile.
- **Edit** opens a prefilled form where Admin can change the assignee, weekday, shift hours, location and status.
- **Delete** asks for confirmation, deletes the schedule through `DELETE /api/v1/schedules/:id`, and removes it from the assignee’s personal schedule.

## Access control
Only Admin can create, update or delete schedules. The API uses the existing role policies and version checks (`If-Match`). Non-admin users continue to receive only their own schedule entries and cannot use the management controls.

The Admin user list is loaded on both the Administration and Schedules pages so the assignment picker has the active linked staff/doctor accounts it needs.
