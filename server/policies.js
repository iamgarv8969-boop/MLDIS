import { z } from 'zod';
import { ROLES } from './security.js';
import { canAccessPatientRegistry, SCHEDULE_ADMIN_ROLES } from '../shared/permissions.js';
import { isValidFullName, isValidContactNumber } from '../shared/account-validation.js';
import { filterSchedulesForUser, isScheduleAssignedToUser } from '../shared/schedule-access.js';
export { filterSchedulesForUser, isScheduleAssignedToUser } from '../shared/schedule-access.js';
export { canAccessPatientRegistry };

export const COLLECTIONS = [
  'departments', 'doctors', 'staff', 'tests', 'patients', 'inventory', 'storeInventory',
  'labOrders', 'prescriptions', 'bills', 'paymentReceipts', 'requisitions', 'schedules', 'activity',
];

export const VISIBLE = {
  Admin: [...COLLECTIONS],
  Registration: ['patients', 'doctors', 'departments', 'tests', 'labOrders', 'schedules', 'activity'],
  Doctor: ['patients', 'doctors', 'departments', 'tests', 'labOrders', 'prescriptions', 'inventory', 'schedules', 'activity'],
  'Lab Technician': ['patients', 'doctors', 'tests', 'labOrders', 'schedules', 'activity'],
  'Dispensary Staff': ['patients', 'doctors', 'inventory', 'storeInventory', 'prescriptions', 'requisitions', 'schedules', 'activity'],
  'Store Manager': ['inventory', 'storeInventory', 'requisitions', 'schedules', 'activity'],
  'Billing Clerk': ['patients', 'doctors', 'tests', 'prescriptions', 'bills', 'paymentReceipts', 'schedules', 'activity'],
  Patient: ['patients', 'tests', 'labOrders', 'bills', 'paymentReceipts'],
};

export const WRITABLE = {
  Admin: [...COLLECTIONS, 'config'],
  Registration: ['patients', 'labOrders', 'activity'],
  Doctor: ['patients', 'labOrders', 'prescriptions', 'activity'],
  'Lab Technician': ['labOrders', 'activity'],
  'Dispensary Staff': ['inventory', 'prescriptions', 'requisitions', 'activity'],
  'Store Manager': ['inventory', 'storeInventory', 'requisitions', 'activity'],
  'Billing Clerk': ['patients', 'bills', 'activity'],
  Patient: [],
};

const commonRead = new Set(ROLES);
export const CREATE_ROLES = {
  departments: ['Admin'], doctors: ['Admin'], staff: ['Admin'], tests: ['Admin'],
  patients: ['Admin', 'Registration'], inventory: ['Admin', 'Dispensary Staff'],
  storeInventory: ['Admin'], labOrders: ['Admin', 'Registration', 'Doctor', 'Lab Technician'],
  prescriptions: ['Admin', 'Doctor'], bills: ['Admin', 'Billing Clerk'],
  requisitions: ['Admin', 'Dispensary Staff'], schedules: SCHEDULE_ADMIN_ROLES, activity: [],
};
export const UPDATE_ROLES = {
  departments: ['Admin'], doctors: ['Admin'], staff: ['Admin'], tests: ['Admin'],
  patients: ['Admin', 'Doctor', 'Billing Clerk'], inventory: ['Admin', 'Dispensary Staff', 'Store Manager'],
  storeInventory: ['Admin', 'Store Manager'], labOrders: ['Admin', 'Lab Technician'],
  prescriptions: ['Admin', 'Dispensary Staff'], bills: ['Admin', 'Billing Clerk'],
  requisitions: ['Admin', 'Dispensary Staff', 'Store Manager'], schedules: SCHEDULE_ADMIN_ROLES, activity: [],
};
export const DELETE_ROLES = { paymentReceipts: [], departments: ['Admin'], doctors: ['Admin'], staff: ['Admin'], tests: ['Admin'], schedules: SCHEDULE_ADMIN_ROLES };

const roleFieldAccess = {
  Registration: { patients: [], labOrders: [], activity: ['*'] },
  Doctor: { patients: ['summary'], labOrders: [], prescriptions: [], activity: ['*'] },
  'Lab Technician': { labOrders: ['status', 'result', 'parameterValues', 'referenceRange', 'technicianId', 'reportId', 'generatedDate', 'notes'], activity: ['*'] },
  'Dispensary Staff': {
    inventory: ['name', 'category', 'batch', 'expiry', 'stock', 'minStock', 'unit', 'price', 'location'],
    prescriptions: ['status'], requisitions: ['quantity'], activity: ['*'],
  },
  'Store Manager': { inventory: ['stock'], storeInventory: ['stock'], requisitions: ['status'], activity: ['*'] },
  'Billing Clerk': { patients: ['status'], activity: ['*'] },
};

export function canRead(role, resource) {
  if (resource === 'config') return role === 'Admin' || role === 'Billing Clerk';
  if (resource === 'users' || resource === 'audit-logs') return role === 'Admin';
  return Boolean(VISIBLE[role]?.includes(resource));
}
export function canCreate(role, resource) { return Boolean(CREATE_ROLES[resource]?.includes(role)); }
export function canUpdate(role, resource) { return Boolean(UPDATE_ROLES[resource]?.includes(role)); }
export function canDelete(role, resource) { return Boolean(DELETE_ROLES[resource]?.includes(role)); }

const deepEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function changedKeys(oldItem, newItem) {
  const keys = new Set([...Object.keys(oldItem || {}), ...Object.keys(newItem || {})]);
  return [...keys].filter((key) => !deepEqual(oldItem?.[key], newItem?.[key]));
}

export function assertAllowedFieldChanges(role, resource, oldItem, newItem) {
  if (role === 'Admin') return;
  const allowed = roleFieldAccess[role]?.[resource] || [];
  if (allowed.includes('*')) return;
  const changed = changedKeys(oldItem, newItem);
  const denied = changed.filter((key) => !allowed.includes(key));
  if (denied.length) {
    const error = new Error(`Role ${role} cannot change ${resource} field(s): ${denied.join(', ')}`);
    error.statusCode = 403;
    error.code = 'FIELD_FORBIDDEN';
    throw error;
  }
  const resourceSchema = RESOURCE_SCHEMAS[resource];
  for (const field of changed) {
    const fieldSchema = resourceSchema?.shape?.[field];
    if (fieldSchema) {
      const checked = fieldSchema.safeParse(newItem[field]);
      if (!checked.success) {
        const error = new Error(`Invalid value for ${resource}.${field}.`);
        error.statusCode = 422; error.code = 'FIELD_VALIDATION_FAILED'; throw error;
      }
    }
  }
  if (resource === 'patients' && role === 'Doctor' && changed.some((key) => key !== 'summary')) {
    const error = new Error('Doctors can update only the case summary through this endpoint.');
    error.statusCode = 403; error.code = 'FIELD_FORBIDDEN'; throw error;
  }
  if (resource === 'patients' && role === 'Billing Clerk' && changed.some((key) => key !== 'status')) {
    const error = new Error('Billing staff can update only patient discharge status.');
    error.statusCode = 403; error.code = 'FIELD_FORBIDDEN'; throw error;
  }
  if (resource === 'patients' && role === 'Billing Clerk' && newItem.status !== 'Discharged') {
    const error = new Error('Billing staff may only mark a patient as Discharged.');
    error.statusCode = 403; error.code = 'INVALID_TRANSITION'; throw error;
  }
  if (resource === 'prescriptions' && role === 'Dispensary Staff' && newItem.status !== oldItem.status) {
    const transitions = { Pending: ['Issued', 'Cancelled'], Issued: [], Cancelled: [] };
    if (!(transitions[oldItem.status] || []).includes(newItem.status)) {
      const error = new Error('Dispensary staff may issue or cancel only a pending prescription.');
      error.statusCode = 403; error.code = 'INVALID_TRANSITION'; throw error;
    }
  }
  if (resource === 'labOrders' && role === 'Lab Technician') {
    const transitions = { Pending: ['In Progress'], 'In Progress': ['Reported'], Reported: ['Verified'], Verified: ['Verified'] };
    const allowedStatuses = transitions[oldItem.status] || [];
    if (newItem.status !== oldItem.status && !allowedStatuses.includes(newItem.status)) {
      const error = new Error(`Lab report status cannot transition from ${oldItem.status} to ${newItem.status}.`);
      error.statusCode = 422; error.code = 'INVALID_TRANSITION'; throw error;
    }
  }
  if (resource === 'requisitions' && role === 'Store Manager' && newItem.status !== 'Fulfilled' && newItem.status !== oldItem.status) {
    const error = new Error('Store staff can only fulfil requested requisitions.');
    error.statusCode = 422; error.code = 'INVALID_TRANSITION'; throw error;
  }
}

export function assertPatientBillOwnership(user, bill) {
  if (user?.role === 'Patient' && String(user.patientId || '') !== String(bill?.patientId || '')) {
    const error = new Error('Patients can only make payments for their own invoices.');
    error.statusCode = 403;
    error.code = 'PATIENT_BILL_FORBIDDEN';
    throw error;
  }
}

export function blankState() {
  return {
    departments: [], doctors: [], staff: [], tests: [], patients: [], inventory: [], storeInventory: [],
    labOrders: [], prescriptions: [], bills: [], paymentReceipts: [], requisitions: [], schedules: [], activity: [],
    config: { taxPercent: 5, discountPercent: 0, hospitalName: 'MediLab Clinical Centre' },
  };
}

export function resolveDoctorId(state, user = null) {
  const linkedId = String(user?.doctorId || '');
  if (linkedId && (state.doctors || []).some((doctor) => String(doctor.id) === linkedId)) return linkedId;
  const linkedStaff = (state.staff || []).find((staff) => String(staff.id) === String(user?.staffId || ''));
  const normalizeName = (value = '') => String(value).toLowerCase().replace(/^dr\.?\s*/, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const names = [normalizeName(user?.name), normalizeName(linkedStaff?.name)].filter(Boolean);
  return (state.doctors || []).find((doctor) => names.includes(normalizeName(doctor.name)))?.id || null;
}

export function filterStateForRole(state, role, user = null) {
  const result = {};
  const doctorId = role === 'Doctor' ? resolveDoctorId(state, user) : null;
  for (const key of COLLECTIONS) {
    if (!VISIBLE[role]?.includes(key)) result[key] = [];
    else if (role === 'Patient') {
      const patientId = String(user?.patientId || '');
      result[key] = key === 'tests'
        ? (state[key] || []) // Test catalogue contains no patient-specific records.
        : (state[key] || []).filter((row) => key === 'patients' ? String(row.id) === patientId : String(row.patientId) === patientId);
    } else if (key === 'schedules') {
      result[key] = filterSchedulesForUser(state, user);
    } else if (role === 'Doctor' && ['patients', 'labOrders', 'prescriptions'].includes(key)) {
      result[key] = doctorId ? (state[key] || []).filter((row) => String(row.doctorId || '') === String(doctorId)) : [];
    } else if (role === 'Lab Technician' && key === 'labOrders') {
      const staffId = String(user?.staffId || '');
      result[key] = (state[key] || []).filter((row) => !row.technicianId || (staffId && String(row.technicianId) === staffId));
    } else if (key === 'patients' && role === 'Lab Technician') {
      result[key] = state[key].map(({ id, name, age, sex, department, doctorId, registered, status }) => ({ id, name, age, sex, department, doctorId, registered, status }));
    } else if (key === 'patients' && ['Dispensary Staff', 'Store Manager'].includes(role)) {
      result[key] = state[key].map(({ id, name, status }) => ({ id, name, status }));
    } else result[key] = state[key] || [];
  }
  result.config = (role === 'Admin' || role === 'Billing Clerk')
    ? state.config
    : { taxPercent: 0, discountPercent: 0, hospitalName: state.config?.hospitalName || 'MediLab Clinical Centre' };
  return result;
}

function validateStateEnvelope(incoming) {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
    const error = new Error('Expected an MLDIS state object.'); error.statusCode = 400; throw error;
  }
  for (const key of COLLECTIONS) {
    if (incoming[key] !== undefined && !Array.isArray(incoming[key])) {
      const error = new Error(`State field ${key} must be an array.`); error.statusCode = 400; throw error;
    }
    if ((incoming[key]?.length || 0) > 5000) {
      const error = new Error(`State field ${key} is too large.`); error.statusCode = 413; throw error;
    }
    if (Array.isArray(incoming[key])) {
      const ids = incoming[key].map((item) => String(item?.id ?? ''));
      if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
        const error = new Error(`State field ${key} contains missing or duplicate record IDs.`); error.statusCode = 400; throw error;
      }
    }
  }
}

function validateRelationalState(state) {
  const departmentNames = new Set(state.departments.map((d) => String(d.name || '').toLowerCase()));
  const doctorIds = new Set(state.doctors.map((d) => String(d.id)));
  const staffIds = new Set(state.staff.map((staff) => String(staff.id)));
  const patientIds = new Set(state.patients.map((p) => String(p.id)));
  const testIds = new Set(state.tests.map((t) => String(t.id)));
  const medicineIds = new Set([...state.inventory, ...state.storeInventory].map((m) => String(m.id)));
  const billIds = new Set(state.bills.map((b) => String(b.id)));
  const requireRef = (ok, message) => { if (!ok) throw Object.assign(new Error(message), { statusCode: 422, code: 'REFERENCE_VALIDATION_FAILED' }); };
  for (const doctor of state.doctors) if (doctor.department) requireRef(departmentNames.has(String(doctor.department).toLowerCase()), `Department for doctor ${doctor.id} does not exist.`);
  for (const schedule of state.schedules || []) {
    if (schedule.staffId) requireRef(staffIds.has(String(schedule.staffId)), `Assigned staff profile for schedule ${schedule.id} does not exist.`);
    if (schedule.doctorId) requireRef(doctorIds.has(String(schedule.doctorId)), `Assigned doctor profile for schedule ${schedule.id} does not exist.`);
    requireRef(!(schedule.staffId && schedule.doctorId), `Schedule ${schedule.id} cannot be linked to both a staff profile and a doctor profile.`);
  }
  for (const patient of state.patients) {
    if (patient.department) requireRef(departmentNames.has(String(patient.department).toLowerCase()), `Department for patient ${patient.id} does not exist.`);
    if (patient.doctorId) requireRef(doctorIds.has(String(patient.doctorId)), `Doctor for patient ${patient.id} does not exist.`);
  }
  for (const order of state.labOrders) {
    requireRef(patientIds.has(String(order.patientId)), `Patient for lab order ${order.id} does not exist.`);
    requireRef(testIds.has(String(order.testId)), `Test for lab order ${order.id} does not exist.`);
    if (order.doctorId) requireRef(doctorIds.has(String(order.doctorId)), `Doctor for lab order ${order.id} does not exist.`);
    requireRef(['Pending', 'In Progress', 'Reported', 'Verified'].includes(order.status), `Invalid lab order status for ${order.id}.`);
    if (['Reported', 'Verified'].includes(order.status)) requireRef(Boolean(String(order.result || '').trim()), `Lab order ${order.id} must have a result before it can be reported or verified.`);
  }
  for (const rx of state.prescriptions) {
    requireRef(patientIds.has(String(rx.patientId)), `Patient for prescription ${rx.id} does not exist.`);
    requireRef(state.inventory.some((m) => String(m.id) === String(rx.medicineId)), `Dispensary medicine for prescription ${rx.id} does not exist.`);
    if (rx.doctorId) requireRef(doctorIds.has(String(rx.doctorId)), `Doctor for prescription ${rx.id} does not exist.`);
    requireRef(Number.isInteger(Number(rx.quantity)) && Number(rx.quantity) > 0, `Invalid quantity for prescription ${rx.id}.`);
  }
  for (const req of state.requisitions) requireRef(medicineIds.has(String(req.medicineId)), `Medicine for requisition ${req.id} does not exist.`);
  for (const bill of state.bills) {
    requireRef(patientIds.has(String(bill.patientId)), `Patient for bill ${bill.id} does not exist.`);
    if (bill.duplicateOf) requireRef(billIds.has(String(bill.duplicateOf)), `Original bill for ${bill.id} does not exist.`);
    requireRef(Array.isArray(bill.items), `Bill ${bill.id} must contain an items array.`);
    for (const line of bill.items) requireRef(typeof line.name === 'string' && line.name.length <= 240 && Number.isFinite(Number(line.amount)) && Number(line.amount) >= 0, `Invalid line item on bill ${bill.id}.`);
  }
  for (const receipt of state.paymentReceipts || []) {
    requireRef(patientIds.has(String(receipt.patientId)), `Patient for receipt ${receipt.id} does not exist.`);
    requireRef(billIds.has(String(receipt.billId)), `Bill for receipt ${receipt.id} does not exist.`);
    requireRef(Number(receipt.amountPaid) > 0, `Receipt ${receipt.id} must have a positive amount.`);
  }
}

function normalizeCreatedRow(state, resource, row, role) {
  if (resource === 'patients' && role === 'Registration') row.status = 'Registered';
  if (resource === 'labOrders' && ['Registration', 'Doctor'].includes(role)) row.status = 'Pending';
  if (resource === 'prescriptions' && role === 'Doctor') row.status = 'Pending';
  if (resource === 'requisitions' && role === 'Dispensary Staff') row.status = 'Requested';
  const schema = RESOURCE_SCHEMAS[resource];
  if (schema) {
    const copy = { ...row };
    // storeInventory uses the existing medicine ID as its primary key; other IDs are generated by the server.
    if (resource !== 'storeInventory') delete copy.id;
    if (resource === 'prescriptions' || resource === 'requisitions') delete copy.medicineName;
    if (resource === 'storeInventory') delete copy.name;
    if (resource === 'bills') { delete copy.subtotal; delete copy.discount; delete copy.tax; delete copy.total; }
    const checked = schema.safeParse(copy);
    if (!checked.success) {
      const error = new Error(`New ${resource} record failed validation.`);
      error.statusCode = 422; error.code = 'RECORD_VALIDATION_FAILED';
      error.details = checked.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
      throw error;
    }
  } else if (resource === 'activity') {
    if (typeof row.title !== 'string' || row.title.length > 180 || String(row.detail || '').length > 5000) {
      throw Object.assign(new Error('Invalid activity event.'), { statusCode: 422, code: 'RECORD_VALIDATION_FAILED' });
    }
  }
}

function workflowError(message, code = 'WORKFLOW_VALIDATION_FAILED', statusCode = 422) {
  throw Object.assign(new Error(message), { statusCode, code });
}

function roundMoney(value) { return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100; }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function nextNumericId(prefix, rows) {
  const max = (rows || []).reduce((value, row) => {
    const match = String(row.id || '').match(/(\d+)$/);
    return match ? Math.max(value, Number(match[1])) : value;
  }, 0);
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}
function recalculateBill(state, bill) {
  if (!Array.isArray(bill.items) || bill.items.length < 1 || bill.items.length > 100) workflowError(`Bill ${bill.id} requires between 1 and 100 line items.`, 'INVALID_BILL_ITEMS');
  const subtotal = roundMoney(bill.items.reduce((sum, line) => {
    if (!line || typeof line.name !== 'string' || line.name.trim().length < 1 || line.name.length > 240 || !Number.isFinite(Number(line.amount)) || Number(line.amount) < 0) workflowError(`Bill ${bill.id} contains an invalid line item.`, 'INVALID_BILL_ITEMS');
    return sum + Number(line.amount);
  }, 0));
  const discountRate = Number(state.config?.discountPercent || 0);
  const taxRate = Number(state.config?.taxPercent || 0);
  if (![discountRate, taxRate].every((rate) => Number.isFinite(rate) && rate >= 0 && rate <= 100)) workflowError('Tax and discount rates must be between 0 and 100.', 'INVALID_BILL_CONFIG');
  bill.subtotal = subtotal;
  bill.discount = roundMoney(subtotal * discountRate / 100);
  bill.tax = roundMoney(Math.max(0, subtotal - bill.discount) * taxRate / 100);
  bill.total = roundMoney(subtotal - bill.discount + bill.tax);
}

function buildDischargeBill(state, patient, today) {
  const items = [{ name: `${patient.visitType || 'OPD'} consultation`, amount: patient.visitType === 'Emergency' ? 900 : patient.visitType === 'IPD' ? 1200 : 500 }];
  for (const order of state.labOrders.filter((row) => String(row.patientId) === String(patient.id))) {
    const test = state.tests.find((row) => String(row.id) === String(order.testId));
    if (test) items.push({ name: test.name, amount: Number(test.price || 0) });
  }
  for (const rx of state.prescriptions.filter((row) => String(row.patientId) === String(patient.id) && row.status === 'Issued')) {
    const medicine = state.inventory.find((row) => String(row.id) === String(rx.medicineId));
    if (medicine) items.push({ name: `${rx.medicineName || medicine.name} × ${rx.quantity}`, amount: Number(medicine.price || 0) * Number(rx.quantity || 0) });
  }
  const bill = { id: nextNumericId('BILL-', state.bills), patientId: patient.id, visitType: patient.visitType || 'OPD', serviceType: 'Lab / Pharmacy', amountPaid: 0, date: today, items, payment: 'Pending', duplicateOf: null };
  recalculateBill(state, bill);
  return bill;
}

function enforceSnapshotWorkflows(current, state) {
  const oldPrescriptions = new Map((current.prescriptions || []).map((row) => [String(row.id), row]));
  const issueByMedicine = new Map();
  for (const rx of state.prescriptions || []) {
    const old = oldPrescriptions.get(String(rx.id));
    if (!old && rx.status === 'Issued') workflowError('A new prescription must be saved as Pending before it can be issued.', 'INVALID_PRESCRIPTION_TRANSITION');
    if (old && old.status !== 'Issued' && rx.status === 'Issued') {
      if (old.status !== 'Pending') workflowError(`Prescription ${rx.id} cannot be issued from status ${old.status}.`, 'INVALID_PRESCRIPTION_TRANSITION');
      const key = String(rx.medicineId);
      issueByMedicine.set(key, (issueByMedicine.get(key) || 0) + Number(rx.quantity));
    }
  }
  for (const [medicineId, quantity] of issueByMedicine) {
    const before = (current.inventory || []).find((row) => String(row.id) === medicineId);
    const after = (state.inventory || []).find((row) => String(row.id) === medicineId);
    if (!before || !after || Number(before.stock) < quantity) workflowError(`Insufficient dispensary stock to issue medicine ${medicineId}.`, 'INSUFFICIENT_STOCK');
    const expected = Number(before.stock) - quantity;
    if (Number(after.stock) !== expected) workflowError(`Issuing prescriptions for ${medicineId} must decrement stock by exactly ${quantity}.`, 'STOCK_CHANGE_MISMATCH');
    if (Number(after.stock) <= Number(after.minStock || 0) && !(state.requisitions || []).some((row) => String(row.medicineId) === medicineId && row.status === 'Requested')) {
      const medicine = after;
      state.requisitions.unshift({ id: nextNumericId('REQ-', state.requisitions), medicineId, medicineName: medicine.name, quantity: Math.max(Number(medicine.minStock || 0) * 2, 50), status: 'Requested', requested: new Date().toISOString().slice(0, 10), requestedBy: 'Auto alert' });
    }
  }

  const oldRequests = new Map((current.requisitions || []).map((row) => [String(row.id), row]));
  const refillByMedicine = new Map();
  for (const request of state.requisitions || []) {
    const old = oldRequests.get(String(request.id));
    if (!old && request.status === 'Fulfilled') workflowError('A new requisition must be created as Requested before fulfilment.', 'INVALID_REQUISITION_TRANSITION');
    if (old && old.status !== 'Fulfilled' && request.status === 'Fulfilled') {
      if (old.status !== 'Requested') workflowError(`Requisition ${request.id} cannot be fulfilled from status ${old.status}.`, 'INVALID_REQUISITION_TRANSITION');
      const key = String(request.medicineId);
      refillByMedicine.set(key, (refillByMedicine.get(key) || 0) + Number(request.quantity));
    }
  }
  for (const [medicineId, quantity] of refillByMedicine) {
    const oldCentral = (current.storeInventory || []).find((row) => String(row.id) === medicineId);
    const newCentral = (state.storeInventory || []).find((row) => String(row.id) === medicineId);
    const oldLocal = (current.inventory || []).find((row) => String(row.id) === medicineId);
    const newLocal = (state.inventory || []).find((row) => String(row.id) === medicineId);
    if (!oldCentral || !newCentral || Number(oldCentral.stock) < quantity) workflowError(`Central store has insufficient stock for ${medicineId}.`, 'INSUFFICIENT_STOCK');
    if (Number(newCentral.stock) !== Number(oldCentral.stock) - quantity) workflowError(`Fulfilling requisitions for ${medicineId} must decrement central stock by exactly ${quantity}.`, 'STOCK_CHANGE_MISMATCH');
    const expectedLocal = oldLocal ? Number(oldLocal.stock) + quantity : quantity;
    if (!newLocal || Number(newLocal.stock) !== expectedLocal) workflowError(`Fulfilling requisitions for ${medicineId} must increase dispensary stock by exactly ${quantity}.`, 'STOCK_CHANGE_MISMATCH');
  }

  // Discharge billing and money totals are calculated on the server, never trusted from the browser.
  const nowDate = new Date().toISOString().slice(0, 10);
  const oldPatients = new Map((current.patients || []).map((row) => [String(row.id), row]));
  for (const patient of state.patients || []) {
    const old = oldPatients.get(String(patient.id));
    if (old && old.status !== 'Discharged' && patient.status === 'Discharged') {
      const billForToday = (state.bills || []).find((bill) => String(bill.patientId) === String(patient.id) && bill.date === nowDate && !bill.duplicateOf);
      if (!billForToday) state.bills.unshift(buildDischargeBill(state, patient, nowDate));
    }
  }
  const oldBills = new Map((current.bills || []).map((row) => [String(row.id), row]));
  for (const bill of state.bills || []) {
    const old = oldBills.get(String(bill.id));
    const amountFields = ['items', 'subtotal', 'discount', 'tax', 'total'];
    if (!old || amountFields.some((field) => !same(old[field], bill[field]))) {
      recalculateBill(state, bill);
      if (!old) bill.payment = 'Pending';
    }
  }
}

export function mergeStateForRole(current, incoming, role, user = null) {
  validateStateEnvelope(incoming);
  if (role === 'Admin') {
    const merged = { ...blankState(), ...incoming };
    for (const key of COLLECTIONS) merged[key] = incoming[key] || [];
    if (!merged.config || typeof merged.config !== 'object') merged.config = blankState().config;
    const duplicateErrors = [];
    for (const key of COLLECTIONS) {
      const ids = new Set();
      for (const item of merged[key]) {
        if (!item || typeof item.id !== 'string' || !item.id.trim()) throw Object.assign(new Error(`Every ${key} record must have a non-empty string id.`), { statusCode: 400 });
        if (ids.has(item.id)) duplicateErrors.push(`${key}:${item.id}`);
        ids.add(item.id);
        normalizeCreatedRow(merged, key, item, 'Admin');
      }
    }
    if (duplicateErrors.length) throw Object.assign(new Error(`Duplicate record IDs: ${duplicateErrors.slice(0, 10).join(', ')}`), { statusCode: 400 });
    enforceSnapshotWorkflows(current || blankState(), merged);
    validateRelationalState(merged);
    return merged;
  }

  const result = structuredClone(current || blankState());
  const writable = WRITABLE[role] || [];
  for (const resource of writable) {
    if (resource === 'config') continue;
    const submitted = incoming[resource];
    if (!Array.isArray(submitted)) continue;
    const currentRows = result[resource] || [];
    const byId = new Map(currentRows.map((item, index) => [String(item.id), index]));
    for (const candidate of submitted) {
      if (!candidate || typeof candidate.id !== 'string' || !candidate.id.trim()) {
        throw Object.assign(new Error(`Every ${resource} record must include a string id.`), { statusCode: 400 });
      }
      if (role === 'Doctor' && ['patients', 'labOrders', 'prescriptions'].includes(resource)) {
        const doctorId = resolveDoctorId(current || blankState(), user);
        if (!doctorId || String(candidate.doctorId || '') !== String(doctorId)) {
          throw Object.assign(new Error('Doctors can only access records assigned to their linked doctor profile.'), { statusCode: 403, code: 'DOCTOR_SCOPE_FORBIDDEN' });
        }
      }
      if (role === 'Lab Technician' && resource === 'labOrders') {
        const staffId = String(user?.staffId || '');
        const oldOrder = currentRows.find((row) => String(row.id) === String(candidate.id));
        if (!staffId || (candidate.technicianId && String(candidate.technicianId) !== staffId) || (oldOrder?.technicianId && String(oldOrder.technicianId) !== staffId)) {
          throw Object.assign(new Error('Laboratory technicians can only work on unassigned investigations or reports assigned to their staff account.'), { statusCode: 403, code: 'TECHNICIAN_SCOPE_FORBIDDEN' });
        }
      }
      const index = byId.get(String(candidate.id));
      if (index === undefined) {
        const incomingFulfilForMedicine = role === 'Store Manager' && resource === 'inventory' &&
          (incoming.requisitions || []).some((request) => request.status === 'Fulfilled' &&
            String(request.medicineId) === String(candidate.id) &&
            (current.requisitions || []).some((oldRequest) => String(oldRequest.id) === String(request.id) && oldRequest.status === 'Requested'));
        if (resource !== 'activity' && !canCreate(role, resource) && !incomingFulfilForMedicine) {
          throw Object.assign(new Error(`${role} cannot create ${resource} records.`), { statusCode: 403, code: 'CREATE_FORBIDDEN' });
        }
        normalizeCreatedRow(result, resource, candidate, role);
        if (resource === 'activity' && currentRows.length >= 500) currentRows.pop();
        currentRows.unshift(candidate);
        byId.set(String(candidate.id), 0);
        // Refresh indexes after unshift so additional creates/updates resolve reliably.
        currentRows.forEach((row, rowIndex) => byId.set(String(row.id), rowIndex));
      } else {
        const oldItem = currentRows[index];
        assertAllowedFieldChanges(role, resource, oldItem, candidate);
        const changes = changedKeys(oldItem, candidate);
        if (changes.length) {
          for (const field of changes) oldItem[field] = candidate[field];
        }
      }
    }
  }

  // A new medicine added to dispensary stock must have a central-store record at zero stock.
  for (const medicine of result.inventory) {
    if (!result.storeInventory.some((item) => String(item.id) === String(medicine.id))) {
      if (role === 'Dispensary Staff' || role === 'Admin') {
        result.storeInventory.push({ id: medicine.id, name: medicine.name, stock: 0, unit: medicine.unit, price: medicine.price });
      }
    }
  }
  // Avoid trusting frontend-generated configuration for any non-admin account.
  if (role !== 'Admin') result.config = current?.config || blankState().config;
  result.activity = (result.activity || []).slice(0, 8);
  enforceSnapshotWorkflows(current || blankState(), result);
  validateRelationalState(result);
  return result;
}

const optText = (max = 500) => z.string().trim().max(max).nullable().optional();
const requiredText = (max = 180, min = 1) => z.string().trim().min(min).max(max);
const fullNameSchema = z.string().trim()
  .min(1, { message: 'Full Name is required' })
  .max(180)
  .refine((value) => value.split(/\s+/).length >= 2, { message: 'Name too short. Enter full name' })
  .refine(isValidFullName, {
    message: 'Full Name contains invalid characters. Use letters, spaces, hyphens, apostrophes or initials.',
  });
const workEmailSchema = z.string().trim()
  .min(1, { message: 'Work Email is required' })
  .email({ message: 'Invalid email format' })
  .max(254)
  .transform((value) => value.toLowerCase());
// Contact numbers must be exactly ten digits, with no country prefix or separators.
const contactNumberSchema = z.string().trim()
  .min(1, { message: 'Contact No is required' })
  .refine(isValidContactNumber, { message: 'Contact No must contain exactly 10 digits. Do not include +91, spaces or symbols.' });
const numeric = (max = 1_000_000_000) => z.number().finite().min(0).max(max);
const dateText = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal('')]).nullable().optional();
const roleText = z.enum(ROLES);
const billItem = z.object({ name: requiredText(240), amount: numeric() }).strict();

export const RESOURCE_SCHEMAS = {
  departments: z.object({ name: requiredText(160, 2), head: optText(160), floor: optText(160) }).strict(),
  doctors: z.object({ name: requiredText(160), specialty: optText(160), department: optText(160), availability: optText(80), patients: z.number().int().min(0).max(10_000_000).optional() }).strict(),
  staff: z.object({ name: requiredText(160), email: z.string().email().max(254).nullable().optional(), contactNo: optText(40), role: roleText, department: optText(160), status: z.enum(['Active', 'Inactive']).optional() }).strict(),
  tests: z.object({ name: requiredText(200), code: optText(40), category: optText(120), price: numeric(), turnaround: optText(80) }).strict(),
  patients: z.object({ name: requiredText(180), age: z.number().int().min(0).max(125).nullable().optional(), sex: optText(40), phone: optText(60), address: optText(2000), department: optText(160), doctorId: optText(40), visitType: z.enum(['OPD', 'IPD', 'Emergency']).optional(), registered: dateText, status: optText(80), summary: optText(10000), allergies: optText(4000) }).strict(),
  inventory: z.object({ name: requiredText(200), category: optText(120), batch: optText(100), expiry: dateText, stock: z.number().int().min(0).max(100_000_000), minStock: z.number().int().min(0).max(100_000_000), unit: optText(80), price: numeric(), location: optText(120) }).strict(),
  storeInventory: z.object({ id: requiredText(40), stock: z.number().int().min(0).max(100_000_000), unit: optText(80), price: numeric().optional() }).strict(),
  labOrders: z.object({ patientId: requiredText(40), testId: requiredText(40), doctorId: optText(40), ordered: dateText, status: z.enum(['Pending', 'In Progress', 'Reported', 'Verified']).optional(), result: optText(20000), parameterValues: optText(20000), referenceRange: optText(5000), technicianId: optText(40), reportId: optText(40), generatedDate: dateText, notes: optText(10000) }).strict(),
  prescriptions: z.object({ patientId: requiredText(40), doctorId: optText(40), medicineId: requiredText(40), quantity: z.number().int().min(1).max(100000), batchNo: optText(100), directions: requiredText(2000), status: z.enum(['Pending', 'Issued', 'Cancelled']).optional(), created: dateText }).strict(),
  requisitions: z.object({ medicineId: requiredText(40), quantity: z.number().int().min(1).max(100000000), status: z.enum(['Requested', 'Fulfilled', 'Cancelled']).optional(), requested: dateText, requestedBy: optText(120) }).strict(),
  bills: z.object({ patientId: requiredText(40), visitType: z.enum(['OPD', 'IPD', 'Emergency']).optional(), date: dateText, items: z.array(billItem).min(1).max(100), payment: z.enum(['Pending', 'Paid', 'Partially Paid', 'Cancelled']).optional(), serviceType: optText(40), amountPaid: numeric().optional(), paymentMode: z.enum(['UPI', 'Card', 'Net Banking']).nullable().optional(), authToken: optText(120), receiptId: optText(40), paymentDate: optText(40), transactionType: optText(80), duplicateOf: optText(40) }).strict(),
  paymentReceipts: z.object({ patientId: requiredText(40), billId: requiredText(40), amountPaid: z.number().finite().positive().max(1_000_000_000), paymentMode: z.enum(['UPI', 'Card', 'Net Banking']), authToken: requiredText(120), paymentDate: requiredText(40), transactionType: z.literal('Bill Settlement'), paymentStatus: z.enum(['Pending', 'Paid', 'Failed']) }).strict(),
  schedules: z.object({ name: requiredText(180), role: requiredText(80), department: optText(160), day: optText(40), time: optText(80), location: optText(160), status: optText(60), userId: optText(80), staffId: optText(40), doctorId: optText(40) }).strict(),
};

export const USER_CREATE_SCHEMA = z.object({
  name: fullNameSchema,
  email: workEmailSchema,
  password: z.string().max(128).optional().default('').refine((value) => value.length === 0 || (value.length >= 8 && value.trim().length > 0), { message: 'Password too weak. Minimum 8 characters required' }),
  role: z.string().trim().min(1, { message: 'Please select a Role' }).refine((value) => ROLES.includes(value), { message: 'Please select a Role' }),
  department: z.string().trim().max(160).optional().default(''),
  contactNo: contactNumberSchema,
  staffId: optText(40), patientId: optText(40), doctorId: optText(40),
  status: z.enum(['Active', 'Inactive']).default('Active'),
}).superRefine((value, ctx) => {
  if (value.role === 'Patient') {
    if (!value.patientId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['patientId'], message: 'Please select a Patient ID' });
    if (value.staffId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['staffId'], message: 'Patient accounts cannot be linked to a staff profile.' });
  } else {
    if (!value.department) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['department'], message: 'Please select a Department' });
    if (value.patientId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['patientId'], message: 'Only Patient accounts can be linked to a Patient ID.' });
  }
  if (value.staffId && value.patientId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['patientId'], message: 'A staff login cannot also be linked to a patient.' });
  if (value.role === 'Doctor' && !value.doctorId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['doctorId'], message: 'Please select a Doctor profile' });
  if (value.role !== 'Doctor' && value.doctorId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['doctorId'], message: 'Only Doctor accounts can be linked to a Doctor profile.' });
});
export const USER_UPDATE_SCHEMA = z.object({
  name: fullNameSchema.optional(),
  email: workEmailSchema.optional(),
  contactNo: contactNumberSchema.optional(),
  status: z.enum(['Active', 'Inactive']).optional(),
}).strict();
export const PASSWORD_SCHEMA = z.object({ currentPassword: z.string().min(1).max(128), newPassword: z.string().min(8).max(128) }).strict();
export const LOGIN_SCHEMA = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(128), expectedRole: z.enum(ROLES).optional() }).strict();
