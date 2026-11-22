import test from 'node:test';
import assert from 'node:assert/strict';
import { getRecentPatientsForDashboard } from '../shared/dashboard-utils.js';

test('Dispensary Staff dashboard does not sort redacted patient rows', () => {
  const redactedRows = [
    { id: 'MLD-002', name: 'Asha', status: 'Registered' },
    { id: 'MLD-001', name: 'Ravi', status: 'Under Care' },
  ];
  assert.deepEqual(getRecentPatientsForDashboard(redactedRows, 'Dispensary Staff'), []);
});

test('Admin dashboard sorts complete patient rows newest first', () => {
  const patients = [
    { id: 'MLD-001', name: 'Ravi', status: 'Registered', registered: '2026-11-20' },
    { id: 'MLD-002', name: 'Asha', status: 'Under Care', registered: '2026-11-22' },
    { id: 'MLD-003', name: 'Mina', status: 'Registered', registered: '2026-11-21' },
  ];
  assert.deepEqual(
    getRecentPatientsForDashboard(patients, 'Admin').map((row) => row.id),
    ['MLD-002', 'MLD-003', 'MLD-001'],
  );
});

test('Missing or malformed patient dates do not throw', () => {
  const patients = [{ id: 'MLD-001', name: 'Asha' }, null, { id: 'MLD-002', name: 'Ravi', registered: '2026-11-20' }];
  assert.doesNotThrow(() => getRecentPatientsForDashboard(patients, 'Admin'));
  assert.equal(getRecentPatientsForDashboard(patients, 'Admin').length, 2);
});
