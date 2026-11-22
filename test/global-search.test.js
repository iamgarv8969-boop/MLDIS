import test from 'node:test';
import assert from 'node:assert/strict';
import { getGlobalSearchResults } from '../shared/global-search.js';

const sample = {
  patients: [
    { id: 'PT-001', name: 'Priya Sharma', phone: '9876543210', department: 'Pathology', status: 'Registered', visitType: 'OPD' },
    { id: 'PT-002', name: 'Rahul Das', phone: '9876500000', department: 'Cardiology', status: 'Under Care', visitType: 'OPD' },
  ],
  doctors: [{ id: 'DOC-1', name: 'Dr. Mira Sen' }],
  tests: [{ id: 'TST-1', code: 'CBC', name: 'Complete Blood Count', category: 'Pathology', turnaround: '4 hours' }],
  labOrders: [{ id: 'LAB-1', patientId: 'PT-001', testId: 'TST-1', doctorId: 'DOC-1', status: 'Pending' }],
  inventory: [{ id: 'MED-1', name: 'Amoxicillin 500 mg', category: 'Antibiotic', batch: 'AMX-1', location: 'Shelf A', stock: 12, unit: 'capsules' }],
  prescriptions: [{ id: 'RX-1', patientId: 'PT-001', medicineName: 'Amoxicillin 500 mg', status: 'Pending' }],
  requisitions: [{ id: 'REQ-1', medicineName: 'Amoxicillin 500 mg', quantity: 50, status: 'Requested', requestedBy: 'Dispensary' }],
  storeInventory: [{ id: 'MED-1', name: 'Amoxicillin 500 mg', stock: 100, unit: 'capsules' }],
  bills: [{ id: 'BILL-1', patientId: 'PT-001', visitType: 'OPD', payment: 'Pending' }],
  paymentReceipts: [{ id: 'RCT-1', patientId: 'PT-001', billId: 'BILL-1', paymentStatus: 'Paid' }],
};

test('header search returns patient records only for Admin and Registration', () => {
  assert.equal(getGlobalSearchResults(sample, 'Admin', 'priya').some((item) => item.type === 'Patient'), true);
  assert.equal(getGlobalSearchResults(sample, 'Registration', 'priya').some((item) => item.type === 'Patient'), true);
  assert.equal(getGlobalSearchResults(sample, 'Dispensary Staff', 'priya').some((item) => item.type === 'Patient'), false);
});

test('Dispensary Staff can search medicines and prescriptions but not invoices', () => {
  const results = getGlobalSearchResults(sample, 'Dispensary Staff', 'amoxicillin');
  assert.ok(results.some((item) => item.type === 'Medicine'));
  assert.ok(results.some((item) => item.type === 'Prescription'));
  assert.equal(results.some((item) => item.type === 'Invoice'), false);
  assert.equal(results.some((item) => item.type === 'Payment receipt'), false);
});

test('Billing Clerk can search invoices and receipts but not patient registry', () => {
  const results = getGlobalSearchResults(sample, 'Billing Clerk', 'bill-1');
  assert.ok(results.some((item) => item.type === 'Invoice'));
  assert.ok(results.some((item) => item.type === 'Payment receipt'));
  assert.equal(getGlobalSearchResults(sample, 'Billing Clerk', 'priya').some((item) => item.type === 'Patient'), false);
});

test('Patient search is limited to the state supplied for that patient', () => {
  const patientState = { ...sample, patients: [{ id: 'PT-001', name: 'Priya Sharma' }], labOrders: sample.labOrders, bills: sample.bills };
  const results = getGlobalSearchResults(patientState, 'Patient', 'priya');
  assert.equal(results.some((item) => item.type === 'Patient'), false);
  assert.ok(results.some((item) => item.type === 'Lab booking'));
});

test('empty queries return no results and results have a stable maximum count', () => {
  assert.deepEqual(getGlobalSearchResults(sample, 'Admin', '   '), []);
  assert.ok(getGlobalSearchResults(sample, 'Admin', 'amox', 1).length <= 1);
});

test('Admin can search all major operational record types', () => {
  const results = getGlobalSearchResults(sample, 'Admin', 'amoxicillin');
  const types = new Set(results.map((item) => item.type));
  assert.ok(types.has('Medicine'));
  assert.ok(types.has('Prescription'));
  assert.ok(types.has('Stock request'));
  assert.ok(types.has('Central stock'));
});

test('Store Manager can search stock workflows without billing access', () => {
  const results = getGlobalSearchResults(sample, 'Store Manager', 'amoxicillin');
  const types = new Set(results.map((item) => item.type));
  assert.ok(types.has('Medicine'));
  assert.ok(types.has('Stock request'));
  assert.ok(types.has('Central stock'));
  assert.equal(types.has('Invoice'), false);
  assert.equal(types.has('Patient'), false);
});
