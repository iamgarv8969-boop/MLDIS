import test from 'node:test';
import assert from 'node:assert/strict';
import { initialData } from '../src/data.js';
import { filterSchedulesForUser, isScheduleAssignedToUser } from '../shared/schedule-access.js';
import { canAccessScheduleRoster, canManageSchedules } from '../shared/permissions.js';

const clone = (value) => structuredClone(value);

test('Admin can see the complete staff and doctor schedule roster', () => {
  const rows = filterSchedulesForUser(initialData, { id: 'USR-ADMIN', role: 'Admin' });
  assert.equal(rows.length, initialData.schedules.length);
});

test('Doctor sees only shifts assigned to the linked doctor profile', () => {
  const user = { id: 'USR-DOC-1', role: 'Doctor', name: 'Dr. Ananya Sen', doctorId: 'DOC-001' };
  const rows = filterSchedulesForUser(initialData, user);
  assert.ok(rows.length > 0);
  assert.ok(rows.every((row) => row.role === 'Doctor' && row.name === 'Dr. Ananya Sen'));
  assert.ok(!rows.some((row) => row.name === 'Dr. Arjun Mehta'));
});

test('Lab Technician sees only shifts linked to own staff profile or exact legacy identity', () => {
  const user = { id: 'USR-LAB', role: 'Lab Technician', name: 'Karan Bose', staffId: 'STF-002' };
  const rows = filterSchedulesForUser(initialData, user);
  assert.ok(rows.some((row) => row.name === 'Karan Bose'));
  assert.ok(rows.every((row) => row.role === 'Lab Technician'));
  assert.ok(!rows.some((row) => row.name === 'Priya Nair'));
});

test('Explicit schedule userId takes precedence over profile/name matching', () => {
  const state = clone(initialData);
  state.schedules = [
    { id: 'SCH-A', name: 'Karan Bose', role: 'Lab Technician', userId: 'USR-OTHER', staffId: 'STF-002' },
    { id: 'SCH-B', name: 'Karan Bose', role: 'Lab Technician', userId: 'USR-LAB', staffId: 'STF-002' },
  ];
  const user = { id: 'USR-LAB', role: 'Lab Technician', name: 'Karan Bose', staffId: 'STF-002' };
  assert.deepEqual(filterSchedulesForUser(state, user).map((row) => row.id), ['SCH-B']);
  assert.equal(isScheduleAssignedToUser(state, user, state.schedules[0]), false);
});

test('A staff member with no linked schedule cannot see schedules for colleagues with the same role', () => {
  const state = clone(initialData);
  state.schedules = [
    { id: 'SCH-A', name: 'Karan Bose', role: 'Lab Technician', staffId: 'STF-002' },
    { id: 'SCH-B', name: 'Other Technician', role: 'Lab Technician', staffId: 'STF-900' },
  ];
  const user = { id: 'USR-NEW', role: 'Lab Technician', name: 'New Technician', staffId: 'STF-NEW' };
  assert.deepEqual(filterSchedulesForUser(state, user), []);
});

test('Patient role does not receive staff rota entries', () => {
  const rows = filterSchedulesForUser(initialData, { id: 'USR-PAT', role: 'Patient', patientId: 'MLD-2026-001' });
  assert.deepEqual(rows, []);
});

test('Only Admin can open the organisation-wide schedule page', () => {
  assert.equal(canAccessScheduleRoster('Admin'), true);
  for (const role of ['Registration', 'Doctor', 'Lab Technician', 'Dispensary Staff', 'Store Manager', 'Billing Clerk', 'Patient']) {
    assert.equal(canAccessScheduleRoster(role), false, `${role} must not access the full roster`);
  }
});

test('Non-admin role without an authenticated profile receives no schedule rows', () => {
  assert.deepEqual(filterSchedulesForUser(initialData, null), []);
});

test('Only Admin can create, update or delete schedules', () => {
  assert.equal(canManageSchedules('Admin'), true);
  for (const role of ['Registration', 'Doctor', 'Lab Technician', 'Dispensary Staff', 'Store Manager', 'Billing Clerk', 'Patient']) {
    assert.equal(canManageSchedules(role), false, `${role} must not manage schedules`);
  }
});
