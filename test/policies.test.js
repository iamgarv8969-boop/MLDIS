import test from 'node:test';
import assert from 'node:assert/strict';
import { initialData } from '../src/data.js';
import { canCreate, canRead, canUpdate, filterStateForRole, mergeStateForRole, RESOURCE_SCHEMAS, USER_CREATE_SCHEMA, USER_UPDATE_SCHEMA, LOGIN_SCHEMA, assertPatientBillOwnership } from '../server/policies.js';

const clone = (value) => structuredClone(value);

test('role filters keep protected collections out of non-admin state responses', () => {
  const labView = filterStateForRole(initialData, 'Lab Technician');
  assert.equal(labView.patients.length, initialData.patients.length);
  assert.equal(labView.staff.length, 0);
  assert.equal(labView.inventory.length, 0);
  assert.equal(labView.bills.length, 0);
  assert.equal('phone' in labView.patients[0], false);
  assert.equal('allergies' in labView.patients[0], false);
});

test('registration can add a patient and test orders without replacing unrelated records', () => {
  const current = clone(initialData);
  const submitted = clone(initialData);
  submitted.patients.unshift({
    id: 'MLD-2026-900', name: 'Demo Patient', age: 25, sex: 'Other', phone: '0000000000',
    department: 'General Medicine', doctorId: 'DOC-001', visitType: 'OPD', registered: new Date().toISOString().slice(0, 10),
    status: 'Registered', summary: 'Initial assessment pending.', allergies: 'Not recorded',
  });
  submitted.labOrders.unshift({ id: 'LAB-900', patientId: 'MLD-2026-900', testId: 'TST-001', doctorId: 'DOC-001', ordered: new Date().toISOString().slice(0, 10), status: 'Pending', result: '', notes: '' });
  const result = mergeStateForRole(current, submitted, 'Registration');
  assert.equal(result.patients.length, current.patients.length + 1);
  assert.equal(result.labOrders.length, current.labOrders.length + 1);
  assert.equal(result.bills.length, current.bills.length);
});

test('doctor cannot change a patient phone number through snapshot sync', () => {
  const current = clone(initialData);
  const submitted = clone(initialData);
  submitted.patients[0].phone = '+91 99999 99999';
  assert.throws(() => mergeStateForRole(current, submitted, 'Doctor', { role: 'Doctor', doctorId: 'DOC-001' }), /cannot change patients field/);
});

test('dispensary staff can cancel a pending medicine order without changing stock', () => {
  const current = clone(initialData);
  const submitted = clone(initialData);
  const prescription = submitted.prescriptions.find((item) => item.status === 'Pending');
  assert.ok(prescription, 'sample data contains a pending prescription');
  const originalStock = current.inventory.find((item) => item.id === prescription.medicineId).stock;
  prescription.status = 'Cancelled';
  const result = mergeStateForRole(current, submitted, 'Dispensary Staff');
  assert.equal(result.prescriptions.find((item) => item.id === prescription.id).status, 'Cancelled');
  assert.equal(result.inventory.find((item) => item.id === prescription.medicineId).stock, originalStock);
});

test('dispensary staff cannot cancel an already issued medicine order', () => {
  const current = clone(initialData);
  const issued = current.prescriptions.find((item) => item.status === 'Issued');
  assert.ok(issued, 'sample data contains an issued prescription');
  const submitted = clone(current);
  submitted.prescriptions.find((item) => item.id === issued.id).status = 'Cancelled';
  assert.throws(() => mergeStateForRole(current, submitted, 'Dispensary Staff'), /issue or cancel only a pending prescription/);
});

test('lab technician cannot skip an investigation status stage', () => {
  const current = clone(initialData);
  const submitted = clone(initialData);
  const row = submitted.labOrders.find((item) => item.status === 'Pending');
  assert.ok(row, 'sample data contains a pending lab order');
  row.status = 'Verified';
  assert.throws(() => mergeStateForRole(current, submitted, 'Lab Technician', { role: 'Lab Technician', staffId: 'STF-002' }), /cannot transition/);
});

test('billing staff can discharge a patient but server recomputes bill totals', () => {
  const current = clone(initialData);
  const submitted = clone(initialData);
  const patient = submitted.patients.find((item) => item.status !== 'Discharged');
  patient.status = 'Discharged';
  submitted.bills.unshift({
    id: 'BILL-9000', patientId: patient.id, visitType: patient.visitType, date: new Date().toISOString().slice(0, 10),
    items: [{ name: 'Consultation', amount: 1000 }], subtotal: 1, discount: 1, tax: 1, total: 1, payment: 'Paid', duplicateOf: null,
  });
  const result = mergeStateForRole(current, submitted, 'Billing Clerk');
  assert.equal(result.patients.find((item) => item.id === patient.id).status, 'Discharged');
  const bill = result.bills.find((item) => item.id === 'BILL-9000');
  assert.equal(bill.subtotal, 1000);
  assert.equal(bill.payment, 'Pending');
  assert.notEqual(bill.total, 1);
});


test('server role matrix blocks out-of-role mutations', () => {
  assert.equal(canCreate('Registration', 'patients'), true);
  assert.equal(canUpdate('Registration', 'patients'), false);
  assert.equal(canUpdate('Billing Clerk', 'prescriptions'), false);
  assert.equal(canUpdate('Lab Technician', 'inventory'), false);
  assert.equal(canUpdate('Store Manager', 'bills'), false);
  assert.equal(canRead('Dispensary Staff', 'bills'), false);
  assert.equal(canRead('Dispensary Staff', 'paymentReceipts'), false);
  assert.equal(canCreate('Dispensary Staff', 'bills'), false);
  assert.equal(canUpdate('Dispensary Staff', 'bills'), false);
  assert.equal(canUpdate('Admin', 'config'), false);
});

test('dispensary staff cannot view or mutate billing records', () => {
  const view = filterStateForRole(initialData, 'Dispensary Staff');
  assert.equal(view.bills.length, 0);
  assert.equal(view.paymentReceipts.length, 0);
  assert.equal(canRead('Dispensary Staff', 'bills'), false);
  assert.equal(canRead('Dispensary Staff', 'paymentReceipts'), false);
  assert.equal(canCreate('Dispensary Staff', 'bills'), false);
  assert.equal(canUpdate('Dispensary Staff', 'bills'), false);
});

test('omitting a row from a non-admin snapshot cannot delete that row', () => {
  const current = clone(initialData);
  const submitted = clone(initialData);
  submitted.patients = submitted.patients.slice(1);
  const result = mergeStateForRole(current, submitted, 'Registration');
  assert.equal(result.patients.length, current.patients.length);
  assert.ok(result.patients.some((patient) => patient.id === current.patients[0].id));
});


test('admin snapshot validates every resource row and accepts the seeded dataset', () => {
  const result = mergeStateForRole(clone(initialData), clone(initialData), 'Admin');
  assert.equal(result.patients.length, initialData.patients.length);
  assert.equal(result.inventory.length, initialData.inventory.length);
});

test('central-store inventory schema requires the medicine ID and a non-negative stock count', () => {
  assert.equal(RESOURCE_SCHEMAS.storeInventory.safeParse({ id: 'MED-001', stock: 10, unit: 'tablets', price: 2 }).success, true);
  assert.equal(RESOURCE_SCHEMAS.storeInventory.safeParse({ id: 'MED-001', stock: -1, unit: 'tablets', price: 2 }).success, false);
});

test('dispensary prescription issuance must decrement stock by exactly the prescription quantity', () => {
  const current = clone(initialData);
  const submitted = clone(initialData);
  const rx = submitted.prescriptions.find((row) => row.id === 'RX-301');
  rx.status = 'Issued';
  // Omitting the stock decrement must be rejected by server-side workflow rules.
  assert.throws(() => mergeStateForRole(current, submitted, 'Dispensary Staff'), /must decrement stock by exactly/);
  submitted.inventory.find((row) => row.id === rx.medicineId).stock -= rx.quantity;
  const result = mergeStateForRole(current, submitted, 'Dispensary Staff');
  assert.equal(result.inventory.find((row) => row.id === rx.medicineId).stock, 116);
  assert.equal(result.prescriptions.find((row) => row.id === rx.id).status, 'Issued');
});

test('store manager requisition fulfilment must transfer stock consistently', () => {
  const current = clone(initialData);
  const submitted = clone(initialData);
  const request = submitted.requisitions.find((row) => row.id === 'REQ-001');
  request.status = 'Fulfilled';
  // Status-only fulfilment cannot create or destroy stock.
  assert.throws(() => mergeStateForRole(current, submitted, 'Store Manager'), /must decrement central stock by exactly/);
  submitted.storeInventory.find((row) => row.id === request.medicineId).stock -= request.quantity;
  submitted.inventory.find((row) => row.id === request.medicineId).stock += request.quantity;
  const result = mergeStateForRole(current, submitted, 'Store Manager');
  assert.equal(result.storeInventory.find((row) => row.id === request.medicineId).stock, 300);
  assert.equal(result.inventory.find((row) => row.id === request.medicineId).stock, 134);
});

test('server generates and calculates discharge bills even when the client omits one', () => {
  const current = clone(initialData);
  const submitted = clone(initialData);
  const patient = submitted.patients.find((row) => row.status !== 'Discharged');
  patient.status = 'Discharged';
  const result = mergeStateForRole(current, submitted, 'Billing Clerk');
  const bill = result.bills.find((row) => row.patientId === patient.id);
  assert.ok(bill, 'server generates a bill for a newly discharged patient');
  assert.equal(bill.payment, 'Pending');
  assert.equal(bill.total, Math.round((bill.subtotal - bill.discount + bill.tax + Number.EPSILON) * 100) / 100);
});


test('a lab report cannot be reported or verified without a result', () => {
  const current = clone(initialData);
  const submitted = clone(initialData);
  const pending = submitted.labOrders.find((row) => row.status === 'Pending');
  pending.status = 'Reported';
  pending.result = '';
  assert.throws(() => mergeStateForRole(current, submitted, 'Admin'), /must have a result before it can be reported or verified/);
});


test('patient login receives only its own patient, lab, bill and payment records', () => {
  const patientId = initialData.patients[0].id;
  const view = filterStateForRole(initialData, 'Patient', { patientId });
  assert.deepEqual(view.patients.map((row) => row.id), [patientId]);
  assert.ok(view.labOrders.every((row) => row.patientId === patientId));
  assert.ok(view.bills.every((row) => row.patientId === patientId));
  assert.ok(view.paymentReceipts.every((row) => row.patientId === patientId));
  assert.equal(view.tests.length, initialData.tests.length, 'patients can read the general test catalogue');
  assert.equal(view.staff.length, 0);
  assert.equal(view.inventory.length, 0);
});

test('doctor receives only patients, reports and prescriptions assigned to the linked doctor profile', () => {
  const view = filterStateForRole(initialData, 'Doctor', { role: 'Doctor', doctorId: 'DOC-001' });
  assert.ok(view.patients.every((row) => row.doctorId === 'DOC-001'));
  assert.ok(view.labOrders.every((row) => row.doctorId === 'DOC-001'));
  assert.ok(view.prescriptions.every((row) => row.doctorId === 'DOC-001'));
  assert.equal(view.patients.length, initialData.patients.filter((row) => row.doctorId === 'DOC-001').length);
  const unlinked = filterStateForRole(initialData, 'Doctor', { role: 'Doctor', name: 'Unknown Doctor' });
  assert.equal(unlinked.patients.length, 0);
});

test('lab technicians see unassigned work and reports assigned to their own staff profile only', () => {
  const view = filterStateForRole(initialData, 'Lab Technician', { role: 'Lab Technician', staffId: 'STF-002' });
  assert.ok(view.labOrders.every((row) => !row.technicianId || row.technicianId === 'STF-002'));
  assert.ok(view.labOrders.some((row) => row.technicianId === 'STF-002'));
  const otherTechnician = filterStateForRole(initialData, 'Lab Technician', { role: 'Lab Technician', staffId: 'STF-999' });
  assert.ok(otherTechnician.labOrders.every((row) => !row.technicianId));
});

test('doctor login accounts must be linked to a doctor profile and login requires a valid selected workspace', () => {
  const base = { name: 'Dr Ananya Sen', email: 'ananya@mldis.health', password: 'Admin@1234', role: 'Doctor', department: 'General Medicine', contactNo: '9000000000' };
  assert.equal(USER_CREATE_SCHEMA.safeParse(base).success, false);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, doctorId: 'DOC-001' }).success, true);
  assert.equal(LOGIN_SCHEMA.safeParse({ email: 'ananya@mldis.health', password: 'Admin@1234', expectedRole: 'Doctor' }).success, true);
  assert.equal(LOGIN_SCHEMA.safeParse({ email: 'ananya@mldis.health', password: 'Admin@1234', expectedRole: 'Visitor' }).success, false);
});

test('staff account test cases: full name validation', () => {
  const base = { name: 'Priya Sharma', email: 'priya@mldis.health', password: 'Admin@1234', role: 'Lab Technician', department: 'Laboratory', contactNo: '9000000000', status: 'Active' };
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, name: '' }).error.issues[0].message, 'Full Name is required');
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, name: 'A' }).error.issues[0].message, 'Name too short. Enter full name');
  assert.equal(USER_CREATE_SCHEMA.safeParse(base).success, true);
});

test('staff account test cases: work email and role validation', () => {
  const base = { name: 'Priya Sharma', email: 'priya@mldis.health', password: 'Admin@1234', role: 'Lab Technician', department: 'Laboratory', contactNo: '9000000000', status: 'Active' };
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, email: '' }).error.issues[0].message, 'Work Email is required');
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, email: 'priyagmail.com' }).error.issues[0].message, 'Invalid email format');
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, role: '' }).error.issues[0].message, 'Please select a Role');
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, department: '' }).error.issues[0].message, 'Please select a Department');
  assert.equal(USER_CREATE_SCHEMA.safeParse(base).success, true);
});

test('staff account test cases: blank password is auto-generated by backend; short password is rejected', () => {
  const base = { name: 'Priya Sharma', email: 'priya@mldis.health', role: 'Lab Technician', department: 'Laboratory', contactNo: '9000000000', status: 'Active' };
  const blank = USER_CREATE_SCHEMA.safeParse({ ...base, password: '' });
  assert.equal(blank.success, true);
  assert.equal(blank.data.password, '');
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, password: 'abc' }).error.issues[0].message, 'Password too weak. Minimum 8 characters required');
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, password: 'Admin@1234' }).success, true);
});

test('staff account test cases: account activation and patient linkage', () => {
  const base = { name: 'Priya Sharma', email: 'priya@mldis.health', password: 'Admin@1234', role: 'Lab Technician', department: 'Laboratory', contactNo: '9000000000' };
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, status: 'Inactive' }).data.status, 'Inactive');
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, status: 'Active' }).success, true);
  const patient = USER_CREATE_SCHEMA.safeParse({ name: 'Riya Sen', email: 'riya@mldis.health', password: 'Admin@1234', role: 'Patient', patientId: initialData.patients[0].id, contactNo: '9000000001', status: 'Active' });
  assert.equal(patient.success, true);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ name: 'Riya Sen', email: 'riya@mldis.health', password: 'Admin@1234', role: 'Patient', contactNo: '9000000001' }).success, false);
});


test('patient payment ownership guard rejects another patient invoice', () => {
  const ownPatient = initialData.patients[0].id;
  const otherBill = initialData.bills.find((bill) => bill.patientId !== ownPatient);
  assert.ok(otherBill, 'sample data contains another patient invoice');
  assert.throws(() => assertPatientBillOwnership({ role: 'Patient', patientId: ownPatient }, otherBill), /only make payments for their own invoices/);
  assert.doesNotThrow(() => assertPatientBillOwnership({ role: 'Patient', patientId: otherBill.patientId }, otherBill));
  assert.doesNotThrow(() => assertPatientBillOwnership({ role: 'Dispensary Staff' }, otherBill));
});

test('staff account contact number must be exactly 10 digits and an Indian mobile number', () => {
  const base = { name: 'Priya Sharma', email: 'priya.mobile@mldis.health', password: 'Admin@1234', role: 'Lab Technician', department: 'Laboratory', contactNo: '9876543210', status: 'Active' };
  for (const contactNo of ['', '79798365', '797983650', '79798365012', '+91 9876543210', '98765 43210', '98765abc10', '1234567890']) {
    const parsed = USER_CREATE_SCHEMA.safeParse({ ...base, contactNo });
    assert.equal(parsed.success, false, `Expected ${JSON.stringify(contactNo)} to be rejected`);
  }
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, contactNo: '9876543210' }).success, true);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, contactNo: '6123456789' }).success, true);
  assert.match(USER_CREATE_SCHEMA.safeParse({ ...base, contactNo: '79798365' }).error.issues[0].message, /exactly 10 digits/);
  assert.equal(USER_UPDATE_SCHEMA.safeParse({ contactNo: '9876543210' }).success, true);
  assert.equal(USER_UPDATE_SCHEMA.safeParse({ contactNo: '79798365' }).success, false);
});

test('staff account full name rejects numbers and unsupported symbols', () => {
  const base = { name: 'Priya Sharma', email: 'name.check@mldis.health', password: 'Admin@1234', role: 'Lab Technician', department: 'Laboratory', contactNo: '9876543210', status: 'Active' };
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, name: 'Priya123 Sharma' }).success, false);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, name: 'Priya Sharma!' }).success, false);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, name: 'Mary Anne-Smith' }).success, true);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, name: 'A' }).error.issues[0].message, 'Name too short. Enter full name');
});

test('staff account role and role-specific links are validated', () => {
  const base = { name: 'Ravi Kumar', email: 'role.validation@mldis.health', password: 'Admin@1234', role: 'Registration', department: 'Front desk', contactNo: '9876543210', status: 'Active' };
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, role: '' }).error.issues[0].message, 'Please select a Role');
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, role: 'Unknown Role' }).success, false);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, department: '' }).error.issues.some((issue) => issue.message === 'Please select a Department'), true);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, role: 'Patient', department: '', patientId: initialData.patients[0].id }).success, true);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, role: 'Patient', department: '' }).success, false);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, role: 'Patient', department: '', patientId: initialData.patients[0].id, staffId: 'STF-001' }).success, false);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, patientId: initialData.patients[0].id }).success, false);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, role: 'Doctor', department: 'General Medicine' }).success, false);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, role: 'Doctor', department: 'General Medicine', doctorId: 'DOC-001' }).success, true);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, doctorId: 'DOC-001' }).success, false);
});

test('staff account password allows auto-generation or 8-128 non-blank characters', () => {
  const base = { name: 'Priya Sharma', email: 'password.check@mldis.health', role: 'Lab Technician', department: 'Laboratory', contactNo: '9876543210' };
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, password: '' }).success, true);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, password: 'abc' }).success, false);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, password: '        ' }).success, false);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, password: 'Admin@1234' }).success, true);
  assert.equal(USER_CREATE_SCHEMA.safeParse({ ...base, password: 'x'.repeat(129) }).success, false);
});

test('email is trimmed and normalized before account creation', () => {
  const base = { name: 'Priya Sharma', email: '  PRIYA@MLDIS.HEALTH  ', password: 'Admin@1234', role: 'Lab Technician', department: 'Laboratory', contactNo: '9876543210' };
  const parsed = USER_CREATE_SCHEMA.safeParse(base);
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.email, 'priya@mldis.health');
});

