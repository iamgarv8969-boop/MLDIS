/**
 * Shared role-level page permissions used by the React navigation and API.
 * The full patient collection is the Patient Registry and is reserved for
 * Admin and Registration staff. Other roles may still receive only the
 * patient records needed by their assigned workflow through scoped state APIs.
 */
export const PATIENT_REGISTRY_ROLES = Object.freeze(['Admin', 'Registration']);

export function canAccessPatientRegistry(role) {
  return PATIENT_REGISTRY_ROLES.includes(role);
}

/** Roles permitted to open the Billing & Invoices workspace. */
export const BILLING_PAGE_ROLES = Object.freeze(['Admin', 'Billing Clerk', 'Patient']);

export function canAccessBillingPage(role) {
  return BILLING_PAGE_ROLES.includes(role);
}

/** Roles allowed to record a bill payment. Dispensary Staff are excluded. */
export const BILL_PAYMENT_ROLES = Object.freeze(['Admin', 'Billing Clerk', 'Patient']);

export function canAcceptBillPayments(role) {
  return BILL_PAYMENT_ROLES.includes(role);
}

/** Only administrators can open the organisation-wide schedule roster. */
export const SCHEDULE_ADMIN_ROLES = Object.freeze(['Admin']);

export function canManageSchedules(role) {
  return SCHEDULE_ADMIN_ROLES.includes(role);
}

export function canAccessScheduleRoster(role) {
  return canManageSchedules(role);
}
