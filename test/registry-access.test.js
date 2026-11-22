import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessPatientRegistry, PATIENT_REGISTRY_ROLES, canAccessBillingPage, BILLING_PAGE_ROLES, canAcceptBillPayments, BILL_PAYMENT_ROLES } from '../shared/permissions.js';

const allRoles = [
  'Admin', 'Registration', 'Doctor', 'Lab Technician',
  'Dispensary Staff', 'Store Manager', 'Billing Clerk', 'Patient',
];

test('only Admin and Registration can access the Patient Registry', () => {
  assert.deepEqual(PATIENT_REGISTRY_ROLES, ['Admin', 'Registration']);
  for (const role of allRoles) {
    assert.equal(canAccessPatientRegistry(role), ['Admin', 'Registration'].includes(role), `${role} registry access`);
  }
});

test('unknown or missing roles cannot access the Patient Registry', () => {
  assert.equal(canAccessPatientRegistry(''), false);
  assert.equal(canAccessPatientRegistry('Unknown'), false);
  assert.equal(canAccessPatientRegistry(undefined), false);
});

test('Billing & Invoices is unavailable to Dispensary Staff', () => {
  assert.deepEqual(BILLING_PAGE_ROLES, ['Admin', 'Billing Clerk', 'Patient']);
  assert.equal(canAccessBillingPage('Dispensary Staff'), false);
  assert.equal(canAccessBillingPage('Admin'), true);
  assert.equal(canAccessBillingPage('Billing Clerk'), true);
  assert.equal(canAccessBillingPage('Patient'), true);
});

test('only Admin, Billing Clerk and Patient can initiate bill payments', () => {
  assert.deepEqual(BILL_PAYMENT_ROLES, ['Admin', 'Billing Clerk', 'Patient']);
  assert.equal(canAcceptBillPayments('Dispensary Staff'), false);
  assert.equal(canAcceptBillPayments('Admin'), true);
  assert.equal(canAcceptBillPayments('Billing Clerk'), true);
  assert.equal(canAcceptBillPayments('Patient'), true);
});
