import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initialData } from '../src/data.js';
import {
  initializeDatabase, loadState, saveState, hasSavedState, clearState, closeDatabase,
  getPool, getStateVersion, writeAuditLog,
} from './database.js';
import { canAcceptBillPayments } from '../shared/permissions.js';
import {
  authenticateCredentials, authenticateRequest, ensureBootstrapAdmin, logSecurityEvent,
  publicUser, requireRoles, revokeSession, ROLES,
} from './security.js';
import {
  blankState, canCreate, canDelete, canRead, canUpdate, canAccessPatientRegistry, filterStateForRole, resolveDoctorId, isScheduleAssignedToUser, assertPatientBillOwnership,
  mergeStateForRole, assertAllowedFieldChanges, RESOURCE_SCHEMAS,
  USER_CREATE_SCHEMA, USER_UPDATE_SCHEMA, PASSWORD_SCHEMA, LOGIN_SCHEMA,
} from './policies.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const legacyJsonFile = path.join(__dirname, 'db.json');
const app = express();
const PORT = Number(process.env.PORT || 8787);
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(express.json({ limit: '1mb' }));

// In production, Express serves the compiled Vite frontend and the API from
// the same origin. In development, Vite runs separately and proxies /api.
const frontendDist = path.resolve(__dirname, '../dist');
app.use(express.static(frontendDist, {
  index: false,
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again in 15 minutes.', code: 'LOGIN_RATE_LIMIT' },
});

const resourceConfig = {
  departments: { stateKey: 'departments', prefix: 'DEP-' },
  doctors: { stateKey: 'doctors', prefix: 'DOC-' },
  staff: { stateKey: 'staff', prefix: 'STF-' },
  tests: { stateKey: 'tests', prefix: 'TST-' },
  patients: { stateKey: 'patients', prefix: 'MLD-' },
  inventory: { stateKey: 'inventory', prefix: 'MED-' },
  storeInventory: { stateKey: 'storeInventory', prefix: 'MED-' },
  labOrders: { stateKey: 'labOrders', prefix: 'LAB-' },
  prescriptions: { stateKey: 'prescriptions', prefix: 'RX-' },
  bills: { stateKey: 'bills', prefix: 'BILL-' },
  paymentReceipts: { stateKey: 'paymentReceipts', prefix: 'RCT-' },
  requisitions: { stateKey: 'requisitions', prefix: 'REQ-' },
  schedules: { stateKey: 'schedules', prefix: 'SCH-' },
  activity: { stateKey: 'activity', prefix: 'ACT-' },
};

function apiError(res, error) {
  if (error?.name === 'ZodError') {
    return res.status(400).json({
      error: 'Request validation failed', code: 'VALIDATION_ERROR',
      details: error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
    });
  }
  const status = Number(error?.statusCode || error?.status || 500);
  if (status >= 500) console.error('API error:', error);
  return res.status(status).json({
    error: status >= 500 ? 'Internal server error' : error.message,
    code: error.code || (status === 409 ? 'CONFLICT' : 'REQUEST_FAILED'),
    ...(Array.isArray(error.details) ? { details: error.details } : {}),
    ...(status === 409 && Number.isInteger(error.currentVersion) ? { currentVersion: error.currentVersion } : {}),
  });
}

function stateVersionFromRequest(req) {
  const header = req.get('If-Match');
  if (!header) throw Object.assign(new Error('If-Match is required. Use the state version returned by GET and retry on conflict.'), { statusCode: 428, code: 'IF_MATCH_REQUIRED' });
  const version = Number(String(header).replace(/^W\//, '').replace(/^"|"$/g, ''));
  if (!Number.isSafeInteger(version) || version < 0) throw Object.assign(new Error('If-Match must contain a valid non-negative state version.'), { statusCode: 400, code: 'INVALID_IF_MATCH' });
  return version;
}

function setVersionHeaders(res, version) {
  res.set('ETag', `"${version}"`);
  res.set('X-State-Version', String(version));
  res.set('Cache-Control', 'no-store');
}

function today() { return new Date().toISOString().slice(0, 10); }
function nextId(prefix, rows) {
  const max = (rows || []).reduce((n, item) => {
    const match = String(item.id || '').match(/(\d+)$/);
    return match ? Math.max(n, Number(match[1])) : n;
  }, 0);
  if (prefix === 'MLD-') {
    const year = new Date().getFullYear();
    const yearMax = (rows || []).reduce((n, item) => {
      const match = String(item.id || '').match(new RegExp(`^MLD-${year}-(\\d+)$`));
      return match ? Math.max(n, Number(match[1])) : n;
    }, 0);
    return `MLD-${year}-${String(yearMax + 1).padStart(3, '0')}`;
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}
function cloneState(value) { return structuredClone(value || blankState()); }
function findRecord(state, resource, id) {
  const rows = state[resourceConfig[resource].stateKey] || [];
  return rows.find((row) => String(row.id) === String(id));
}
function userRecordAllowed(state, user, resource, item) {
  if (resource === 'schedules') return isScheduleAssignedToUser(state, user, item);
  if (user?.role === 'Doctor' && ['patients', 'labOrders', 'prescriptions'].includes(resource)) {
    const doctorId = resolveDoctorId(state, user);
    if (!doctorId || String(item?.doctorId || '') !== String(doctorId)) return false;
    if (resource !== 'patients') {
      const patient = state.patients.find((row) => String(row.id) === String(item?.patientId || ''));
      if (!patient || String(patient.doctorId || '') !== String(doctorId)) return false;
    }
  }
  if (user?.role === 'Lab Technician' && resource === 'labOrders') {
    const staffId = String(user.staffId || '');
    if (!staffId || (item?.technicianId && String(item.technicianId) !== staffId)) return false;
  }
  return true;
}
function ensureReference(condition, message) {
  if (!condition) throw Object.assign(new Error(message), { statusCode: 422, code: 'REFERENCE_VALIDATION_FAILED' });
}

function validateReferences(resource, item, state) {
  const departmentNames = new Set(state.departments.map((d) => String(d.name).toLowerCase()));
  const doctorIds = new Set(state.doctors.map((d) => String(d.id)));
  const patientIds = new Set(state.patients.map((p) => String(p.id)));
  const testIds = new Set(state.tests.map((t) => String(t.id)));
  const medicineIds = new Set([...state.inventory, ...state.storeInventory].map((m) => String(m.id)));
  const billIds = new Set(state.bills.map((b) => String(b.id)));
  if (resource === 'doctors' && item.department) ensureReference(departmentNames.has(String(item.department).toLowerCase()), 'Selected department does not exist.');
  if (resource === 'patients') {
    if (item.department) ensureReference(departmentNames.has(String(item.department).toLowerCase()), 'Selected department does not exist.');
    if (item.doctorId) ensureReference(doctorIds.has(String(item.doctorId)), 'Selected doctor does not exist.');
  }
  if (resource === 'labOrders') {
    ensureReference(patientIds.has(String(item.patientId)), 'Patient does not exist.');
    ensureReference(testIds.has(String(item.testId)), 'Investigation/test does not exist.');
    if (item.doctorId) ensureReference(doctorIds.has(String(item.doctorId)), 'Selected doctor does not exist.');
  }
  if (resource === 'prescriptions') {
    ensureReference(patientIds.has(String(item.patientId)), 'Patient does not exist.');
    ensureReference(state.inventory.some((m) => String(m.id) === String(item.medicineId)), 'Medicine is not listed in dispensary inventory.');
    if (item.doctorId) ensureReference(doctorIds.has(String(item.doctorId)), 'Selected doctor does not exist.');
  }
  if (resource === 'requisitions') ensureReference(medicineIds.has(String(item.medicineId)), 'Medicine does not exist.');
  if (resource === 'schedules') {
    if (item.staffId) ensureReference(state.staff.some((staff) => String(staff.id) === String(item.staffId)), 'Assigned staff profile does not exist.');
    if (item.doctorId) ensureReference(doctorIds.has(String(item.doctorId)), 'Assigned doctor profile does not exist.');
    if (item.staffId && item.doctorId) throw Object.assign(new Error('A schedule can be linked to either a staff profile or a doctor profile, not both.'), { statusCode: 422, code: 'SCHEDULE_OWNER_INVALID' });
  }
  if (resource === 'bills') {
    ensureReference(patientIds.has(String(item.patientId)), 'Patient does not exist.');
    if (item.duplicateOf) ensureReference(billIds.has(String(item.duplicateOf)), 'Original bill does not exist.');
  }
  if (resource === 'storeInventory') ensureReference(medicineIds.has(String(item.id)), 'Create the medicine in the dispensary inventory first.');
}

function makeResourceItem(resource, input, state, role) {
  const cfg = resourceConfig[resource];
  const now = today();
  const currentRows = state[cfg.stateKey] || [];
  if (resource === 'storeInventory') {
    const item = state.storeInventory.find((x) => String(x.id) === String(input.id));
    if (item) throw Object.assign(new Error('Central-store inventory already exists for this medicine; use PATCH to adjust quantity.'), { statusCode: 409 });
    const medicine = [...state.inventory, ...state.storeInventory].find((x) => String(x.id) === String(input.id));
    return { id: input.id, name: medicine?.name || input.id, stock: input.stock, unit: input.unit ?? medicine?.unit ?? '', price: input.price ?? medicine?.price ?? 0 };
  }
  const id = nextId(cfg.prefix, currentRows);
  const defaults = {
    departments: { id, name: input.name, head: input.head ?? '', floor: input.floor ?? '' },
    doctors: { id, name: input.name, specialty: input.specialty ?? '', department: input.department ?? '', availability: input.availability ?? 'Available', patients: input.patients ?? 0 },
    staff: { id, name: input.name, email: input.email ?? '', contactNo: input.contactNo ?? '', role: input.role, department: input.department ?? '', status: input.status ?? 'Active' },
    tests: { id, name: input.name, code: input.code || id, category: input.category ?? 'General', price: input.price, turnaround: input.turnaround ?? '' },
    patients: { id: nextId('MLD-', state.patients), name: input.name, age: input.age ?? '', sex: input.sex ?? '', phone: input.phone ?? '', address: input.address ?? '', department: input.department ?? '', doctorId: input.doctorId ?? '', visitType: input.visitType ?? 'OPD', registered: input.registered || now, status: input.status || 'Registered', summary: input.summary ?? '', allergies: input.allergies ?? 'Not recorded' },
    inventory: { id, name: input.name, category: input.category ?? '', batch: input.batch ?? 'NEW-BATCH', expiry: input.expiry ?? '', stock: input.stock, minStock: input.minStock, unit: input.unit ?? 'units', price: input.price, location: input.location ?? 'Unassigned' },
    labOrders: { id, patientId: input.patientId, testId: input.testId, doctorId: input.doctorId ?? '', ordered: input.ordered || now, status: 'Pending', result: '', parameterValues: '', referenceRange: '', technicianId: '', reportId: '', generatedDate: '', notes: '' },
    prescriptions: { id, patientId: input.patientId, doctorId: input.doctorId ?? '', medicineId: input.medicineId, medicineName: state.inventory.find((m) => m.id === input.medicineId)?.name || state.storeInventory.find((m) => m.id === input.medicineId)?.name || '', quantity: input.quantity, batchNo: input.batchNo ?? '', directions: input.directions, status: 'Pending', created: input.created || now },
    requisitions: { id, medicineId: input.medicineId, medicineName: state.inventory.find((m) => m.id === input.medicineId)?.name || state.storeInventory.find((m) => m.id === input.medicineId)?.name || '', quantity: input.quantity, status: 'Requested', requested: input.requested || now, requestedBy: input.requestedBy || role },
    bills: { id, patientId: input.patientId, visitType: input.visitType || 'OPD', date: input.date || now, items: input.items || [], subtotal: 0, discount: 0, tax: 0, total: 0, payment: 'Pending', serviceType: input.serviceType || 'Lab / Pharmacy', amountPaid: 0, paymentMode: null, authToken: null, receiptId: null, paymentDate: null, transactionType: null, duplicateOf: input.duplicateOf || null },
    schedules: { id, name: input.name, role: input.role, department: input.department ?? '', day: input.day ?? '', time: input.time ?? '', location: input.location ?? '', status: input.status ?? 'Scheduled', userId: input.userId ?? '', staffId: input.staffId ?? '', doctorId: input.doctorId ?? '' },
    activity: { id, title: input.title, detail: input.detail ?? '', time: input.time ?? '', kind: input.kind ?? '' },
  };
  const item = defaults[resource];
  if (!item) throw Object.assign(new Error('Unsupported resource.'), { statusCode: 404 });
  if (resource === 'bills') {
    if (!Array.isArray(input.items) || input.items.length === 0) throw Object.assign(new Error('A bill must contain at least one line item.'), { statusCode: 400 });
    item.subtotal = input.items.reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const config = state.config || { discountPercent: 0, taxPercent: 0 };
    item.discount = item.subtotal * Number(config.discountPercent || 0) / 100;
    item.tax = Math.max(0, item.subtotal - item.discount) * Number(config.taxPercent || 0) / 100;
    item.total = Math.round((item.subtotal - item.discount + item.tax + Number.EPSILON) * 100) / 100;
  }
  if (role !== 'Admin') {
    if (resource === 'patients' && role === 'Registration') item.status = 'Registered';
    if (resource === 'labOrders' && ['Registration', 'Doctor'].includes(role)) item.status = 'Pending';
    if (resource === 'prescriptions' && role === 'Doctor') item.status = 'Pending';
    if (resource === 'bills' && role === 'Billing Clerk') item.payment = 'Pending';
  }
  validateReferences(resource, item, state);
  return item;
}

async function hasLinkedUser(staffId) {
  const [rows] = await getPool().execute('SELECT id FROM user_accounts WHERE staff_id = ? LIMIT 1', [staffId]);
  return rows.length > 0;
}

function redactedItem(role, resource, item) {
  if (resource !== 'patients') return item;
  if (role === 'Lab Technician') {
    const { id, name, age, sex, department, doctorId, registered, status } = item;
    return { id, name, age, sex, department, doctorId, registered, status };
  }
  if (['Dispensary Staff', 'Store Manager'].includes(role)) {
    const { id, name, status } = item;
    return { id, name, status };
  }
  return item;
}

app.get('/api/health', async (_req, res) => {
  try {
    await getPool().query('SELECT 1');
    res.json({ ok: true, service: 'MLDIS API', storage: 'MySQL', database: process.env.DB_NAME || 'mldis', status: 'connected' });
  } catch (error) {
    console.error('Health check failed:', error.message);
    res.status(503).json({ ok: false, service: 'MLDIS API', storage: 'MySQL', status: 'unavailable' });
  }
});

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  try {
    const body = LOGIN_SCHEMA.parse(req.body || {});
    const result = await authenticateCredentials(body.email, body.password, { ipAddress: req.ip, userAgent: req.get('user-agent'), expectedRole: body.expectedRole });
    if (!result) {
      await logSecurityEvent(req, 'LOGIN_FAILED', 'auth', String(body.email).slice(0, 254), { reason: 'invalid_credentials_or_inactive' });
      return res.status(401).json({ error: 'Email or password is incorrect, or the account is inactive.', code: 'INVALID_CREDENTIALS' });
    }
    if (result.roleMismatch) {
      await logSecurityEvent(req, 'LOGIN_ROLE_MISMATCH', 'auth', String(body.email).slice(0, 254), { expectedRole: body.expectedRole });
      return res.status(403).json({ error: 'This account is not assigned to the selected workspace. Go back and choose the role assigned by your administrator.', code: 'ROLE_MISMATCH' });
    }
    req.user = result.user;
    await logSecurityEvent(req, 'LOGIN_SUCCESS', 'auth', result.user.id, { role: result.user.role });
    res.json({ token: result.token, tokenType: 'Bearer', expiresAt: result.expiresAt, user: result.user });
  } catch (error) { apiError(res, error); }
});

app.use(['/api/auth', '/api/state', '/api/reset', '/api/v1'], (req, res, next) => {
  if (req.path === '/login' && req.baseUrl === '/api/auth') return next();
  return authenticateRequest(req, res, next);
});

app.get('/api/auth/me', (req, res) => res.json({ user: req.user }));
app.post('/api/auth/logout', async (req, res, next) => {
  try {
    await revokeSession(req.sessionId);
    await logSecurityEvent(req, 'LOGOUT', 'auth', req.user.id);
    res.json({ ok: true });
  } catch (error) { next(error); }
});
app.post('/api/auth/change-password', async (req, res) => {
  let conn;
  try {
    const body = PASSWORD_SCHEMA.parse(req.body || {});
    conn = await getPool().getConnection();
    await conn.beginTransaction();
    const [rows] = await conn.execute('SELECT password_hash FROM user_accounts WHERE id = ? FOR UPDATE', [req.user.id]);
    if (!rows[0] || !(await bcrypt.compare(body.currentPassword, rows[0].password_hash))) {
      await conn.rollback();
      return res.status(400).json({ error: 'Current password is incorrect.', code: 'CURRENT_PASSWORD_INVALID' });
    }
    const hash = await bcrypt.hash(body.newPassword, 12);
    await conn.execute('UPDATE user_accounts SET password_hash = ?, force_password_change = 0 WHERE id = ?', [hash, req.user.id]);
    await conn.execute('UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = ? AND id <> ? AND revoked_at IS NULL', [req.user.id, req.sessionId]);
    await conn.execute('INSERT INTO audit_logs (user_id, action, resource, resource_id, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
      [req.user.id, 'PASSWORD_CHANGED', 'auth', req.user.id, String(req.ip || '').slice(0, 64), String(req.get('user-agent') || '').slice(0, 500)]);
    await conn.commit();
    res.json({ ok: true, message: 'Password changed. Sign in again with the new password.' });
  } catch (error) {
    if (conn) await conn.rollback().catch(() => {});
    apiError(res, error);
  } finally { conn?.release(); }
});

app.get('/api/state', async (req, res) => {
  try {
    const version = await getStateVersion();
    setVersionHeaders(res, version);
    const state = await loadState();
    if (!state) return res.status(404).json({ error: 'No saved state yet', stateVersion: version });
    res.json(filterStateForRole(state, req.user.role, req.user));
  } catch (error) { apiError(res, error); }
});

app.put('/api/state', async (req, res) => {
  try {
    const expectedVersion = stateVersionFromRequest(req);
    const current = await loadState() || blankState();
    const merged = mergeStateForRole(current, req.body, req.user.role, req.user);
    const result = await saveState(merged, {
      expectedVersion,
      audit: {
        userId: req.user.id, action: 'STATE_SYNC', resource: 'state',
        changes: { role: req.user.role }, ipAddress: String(req.ip || '').slice(0, 64),
        userAgent: String(req.get('user-agent') || '').slice(0, 500),
      },
    });
    setVersionHeaders(res, result.stateVersion);
    res.json(result);
  } catch (error) { apiError(res, error); }
});

app.post('/api/reset', requireRoles('Admin'), async (req, res) => {
  try {
    const expectedVersion = stateVersionFromRequest(req);
    await clearState({ expectedVersion });
    await logSecurityEvent(req, 'RESET_STATE', 'state', null);
    setVersionHeaders(res, await getStateVersion());
    res.json({ ok: true, storage: 'MySQL', stateVersion: await getStateVersion() });
  } catch (error) { apiError(res, error); }
});

// Administrative account management; passwords are never returned by an API.
app.get('/api/v1/users', requireRoles('Admin'), async (_req, res) => {
  try {
    const version = await getStateVersion();
    const [rows] = await getPool().query('SELECT id, staff_id, patient_id, doctor_id, name, email, contact_no, force_password_change, role, status, created_at FROM user_accounts ORDER BY created_at DESC');
    setVersionHeaders(res, version);
    res.json({ items: rows.map(publicUser), stateVersion: version });
  } catch (error) { apiError(res, error); }
});

app.post('/api/v1/users', requireRoles('Admin'), async (req, res) => {
  let conn;
  try {
    const body = USER_CREATE_SCHEMA.parse(req.body || {});
    const expectedVersion = stateVersionFromRequest(req);
    conn = await getPool().getConnection();
    await conn.beginTransaction();
    const [vRows] = await conn.query("SELECT meta_value FROM system_meta WHERE meta_key = 'state_version' FOR UPDATE");
    const currentVersion = Number(vRows[0]?.meta_value || 0);
    if (expectedVersion !== currentVersion) throw Object.assign(new Error('Data changed since it was loaded. Refresh and retry.'), { statusCode: 409, currentVersion });

    // Give administrators a clear duplicate-email error before changing linked staff rows.
    // The database unique index remains the final protection against concurrent requests.
    const [duplicateAccounts] = await conn.execute('SELECT id FROM user_accounts WHERE email = ? LIMIT 1', [body.email]);
    if (duplicateAccounts.length) throw Object.assign(new Error('Email already in use. Please use a different email'), { statusCode: 409, code: 'DUPLICATE_ACCOUNT' });

    if (body.role !== 'Patient') {
      const builtInDepartments = ['Front desk', 'General Medicine', 'Radiology', 'Pathology', 'Laboratory', 'Dispensary', 'Central Store', 'Finance', 'Administration'];
      const [departmentRows] = await conn.query('SELECT name FROM departments');
      const allowedDepartments = new Set([...builtInDepartments, ...departmentRows.map((row) => row.name)]);
      if (!allowedDepartments.has(body.department)) {
        throw Object.assign(new Error('Please select a valid Department'), { statusCode: 422, code: 'INVALID_DEPARTMENT' });
      }
    }

    let staffId = body.staffId || null;
    let patientId = body.role === 'Patient' ? body.patientId : null;
    let doctorId = body.role === 'Doctor' ? body.doctorId : null;
    let staffProfile = null;
    if (staffId) {
      const [linkedRows] = await conn.execute('SELECT id FROM user_accounts WHERE staff_id = ? LIMIT 1', [staffId]);
      if (linkedRows.length) throw Object.assign(new Error('This staff profile already has a login account.'), { statusCode: 409, code: 'STAFF_ACCOUNT_EXISTS' });
    }
    if (patientId) {
      const [linkedRows] = await conn.execute('SELECT id FROM user_accounts WHERE patient_id = ? LIMIT 1', [patientId]);
      if (linkedRows.length) throw Object.assign(new Error('This patient already has a login account.'), { statusCode: 409, code: 'PATIENT_ACCOUNT_EXISTS' });
    }
    if (doctorId) {
      const [doctorRows] = await conn.execute('SELECT id FROM doctors WHERE id = ? LIMIT 1', [doctorId]);
      ensureReference(doctorRows.length > 0, 'The linked doctor profile does not exist.');
      const [linkedRows] = await conn.execute('SELECT id FROM user_accounts WHERE doctor_id = ? LIMIT 1', [doctorId]);
      if (linkedRows.length) throw Object.assign(new Error('This doctor profile already has a login account.'), { statusCode: 409, code: 'DOCTOR_ACCOUNT_EXISTS' });
    }
    const temporaryPassword = body.password ? null : `Mdl-${crypto.randomBytes(9).toString('base64url')}!`;
    const initialPassword = body.password || temporaryPassword;
    const accountStatus = body.status || 'Active';
    if (body.role === 'Patient') {
      const [patientRows] = await conn.execute('SELECT id, name, phone FROM patients WHERE id = ? LIMIT 1', [patientId]);
      ensureReference(patientRows.length > 0, 'The linked patient record does not exist.');
      if (!body.contactNo) body.contactNo = patientRows[0].phone || '';
    } else {
      if (staffId) {
        const [staffRows] = await conn.execute('SELECT id FROM staff WHERE id = ? LIMIT 1', [staffId]);
        ensureReference(staffRows.length > 0, 'The linked staff profile does not exist.');
        await conn.execute('UPDATE staff SET name = ?, email = ?, contact_no = ?, role = ?, department = ?, status = ? WHERE id = ?',
          [body.name, body.email.toLowerCase(), body.contactNo, body.role, body.department, accountStatus, staffId]);
      } else {
        const [staffRows] = await conn.query('SELECT id FROM staff');
        staffId = nextId('STF-', staffRows);
        await conn.execute('INSERT INTO staff (id, name, email, contact_no, role, department, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [staffId, body.name, body.email.toLowerCase(), body.contactNo, body.role, body.department, accountStatus]);
      }
      staffProfile = { id: staffId, name: body.name, email: body.email.toLowerCase(), contactNo: body.contactNo, role: body.role, department: body.department, status: accountStatus };
    }
    const id = `USR-${crypto.randomUUID()}`;
    const passwordHash = await bcrypt.hash(initialPassword, 12);
    await conn.execute('INSERT INTO user_accounts (id, staff_id, patient_id, doctor_id, name, email, contact_no, password_hash, force_password_change, role, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, staffId, patientId, doctorId, body.name, body.email.toLowerCase(), body.contactNo, passwordHash, temporaryPassword ? 1 : 0, body.role, accountStatus]);
    await conn.execute('INSERT INTO audit_logs (user_id, action, resource, resource_id, changes_json, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [req.user.id, 'CREATE', 'users', id, JSON.stringify({ email: body.email.toLowerCase(), role: body.role, status: accountStatus, staffId, patientId }), String(req.ip || '').slice(0, 64), String(req.get('user-agent') || '').slice(0, 500)]);
    const nextVersion = currentVersion + 1;
    await conn.execute(`INSERT INTO system_meta (meta_key, meta_value) VALUES ('state_version', ?) ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)`, [String(nextVersion)]);
    await conn.commit();
    setVersionHeaders(res, nextVersion);
    res.status(201).json({
      item: { id, staffId, patientId, doctorId, name: body.name, email: body.email.toLowerCase(), contactNo: body.contactNo, role: body.role, status: accountStatus,
        forcePasswordChange: Boolean(temporaryPassword), temporaryPassword, staff: staffProfile },
      stateVersion: nextVersion,
    });
  } catch (error) {
    if (conn) await conn.rollback().catch(() => {});
    if (error?.code === 'ER_DUP_ENTRY') error = Object.assign(new Error('Email already in use. Please use a different email'), { statusCode: 409, code: 'DUPLICATE_ACCOUNT' });
    apiError(res, error);
  } finally { conn?.release(); }
});

app.patch('/api/v1/users/:id', requireRoles('Admin'), async (req, res) => {
  let conn;
  try {
    const body = USER_UPDATE_SCHEMA.parse(req.body || {});
    if (!Object.keys(body).length) throw Object.assign(new Error('Provide at least one user field to update.'), { statusCode: 400 });
    const expectedVersion = stateVersionFromRequest(req);
    conn = await getPool().getConnection();
    await conn.beginTransaction();
    const [vRows] = await conn.query("SELECT meta_value FROM system_meta WHERE meta_key = 'state_version' FOR UPDATE");
    const currentVersion = Number(vRows[0]?.meta_value || 0);
    if (expectedVersion !== currentVersion) throw Object.assign(new Error('Data changed since it was loaded. Refresh and retry.'), { statusCode: 409, currentVersion });
    const [rows] = await conn.execute('SELECT id, staff_id, name, email, contact_no, role, status FROM user_accounts WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!rows[0]) throw Object.assign(new Error('Account not found.'), { statusCode: 404 });
    const old = rows[0];
    const newValue = { ...old, ...body, email: body.email?.toLowerCase() ?? old.email, contact_no: body.contactNo ?? old.contact_no };
    await conn.execute('UPDATE user_accounts SET name = ?, email = ?, contact_no = ?, role = ?, status = ? WHERE id = ?',
      [newValue.name, newValue.email, newValue.contact_no, newValue.role, newValue.status, old.id]);
    if (old.staff_id) await conn.execute('UPDATE staff SET name = ?, email = ?, contact_no = ?, role = ?, status = ? WHERE id = ?',
      [newValue.name, newValue.email, newValue.contact_no, newValue.role, newValue.status, old.staff_id]);
    if (newValue.status !== 'Active') {
      await conn.execute('UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [old.id]);
    }
    await conn.execute('INSERT INTO audit_logs (user_id, action, resource, resource_id, changes_json, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [req.user.id, 'UPDATE', 'users', old.id, JSON.stringify({ changedFields: Object.keys(body) }), String(req.ip || '').slice(0, 64), String(req.get('user-agent') || '').slice(0, 500)]);
    const nextVersion = currentVersion + 1;
    await conn.execute(`INSERT INTO system_meta (meta_key, meta_value) VALUES ('state_version', ?) ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)`, [String(nextVersion)]);
    await conn.commit();
    setVersionHeaders(res, nextVersion);
    res.json({ item: { id: old.id, staffId: old.staff_id, name: newValue.name, email: newValue.email, contactNo: newValue.contact_no || '', role: newValue.role, status: newValue.status }, stateVersion: nextVersion });
  } catch (error) {
    if (conn) await conn.rollback().catch(() => {});
    if (error?.code === 'ER_DUP_ENTRY') error = Object.assign(new Error('An account with this email already exists.'), { statusCode: 409, code: 'DUPLICATE_ACCOUNT' });
    apiError(res, error);
  } finally { conn?.release(); }
});


app.delete('/api/v1/users/:id', requireRoles('Admin'), async (req, res) => {
  let conn;
  try {
    if (String(req.params.id) === String(req.user.id)) throw Object.assign(new Error('You cannot delete the account you are currently using.'), { statusCode: 409, code: 'SELF_DELETE_BLOCKED' });
    const expectedVersion = stateVersionFromRequest(req);
    conn = await getPool().getConnection();
    await conn.beginTransaction();
    const [vRows] = await conn.query("SELECT meta_value FROM system_meta WHERE meta_key = 'state_version' FOR UPDATE");
    const currentVersion = Number(vRows[0]?.meta_value || 0);
    if (expectedVersion !== currentVersion) throw Object.assign(new Error('Data changed since it was loaded. Refresh and retry.'), { statusCode: 409, currentVersion });
    const [rows] = await conn.execute('SELECT id, staff_id, role, email FROM user_accounts WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!rows[0]) throw Object.assign(new Error('Account not found.'), { statusCode: 404, code: 'RECORD_NOT_FOUND' });
    if (rows[0].role === 'Admin') {
      const [admins] = await conn.query("SELECT COUNT(*) AS total FROM user_accounts WHERE role = 'Admin' AND status = 'Active'");
      if (Number(admins[0].total) <= 1) throw Object.assign(new Error('The last active administrator account cannot be deleted.'), { statusCode: 409, code: 'LAST_ADMIN_BLOCKED' });
    }
    if (rows[0].staff_id) await conn.execute("UPDATE staff SET status = 'Inactive' WHERE id = ?", [rows[0].staff_id]);
    await conn.execute('DELETE FROM user_accounts WHERE id = ?', [req.params.id]);
    await conn.execute('INSERT INTO audit_logs (user_id, action, resource, resource_id, changes_json, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [req.user.id, 'DELETE', 'users', req.params.id, JSON.stringify({ email: rows[0].email, role: rows[0].role }), String(req.ip || '').slice(0, 64), String(req.get('user-agent') || '').slice(0, 500)]);
    const nextVersion = currentVersion + 1;
    await conn.execute("INSERT INTO system_meta (meta_key, meta_value) VALUES ('state_version', ?) ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)", [String(nextVersion)]);
    await conn.commit();
    setVersionHeaders(res, nextVersion);
    res.json({ ok: true, actionType: 'Delete', stateVersion: nextVersion });
  } catch (error) {
    if (conn) await conn.rollback().catch(() => {});
    apiError(res, error);
  } finally { conn?.release(); }
});

app.post('/api/v1/users/:id/reset-password', requireRoles('Admin'), async (req, res) => {
  let conn;
  try {
    const body = z.object({ password: z.string().min(8).max(128) }).strict().parse(req.body || {});
    const expectedVersion = stateVersionFromRequest(req);
    const passwordHash = await bcrypt.hash(body.password, 12);
    conn = await getPool().getConnection();
    await conn.beginTransaction();
    const [vRows] = await conn.query("SELECT meta_value FROM system_meta WHERE meta_key = 'state_version' FOR UPDATE");
    const currentVersion = Number(vRows[0]?.meta_value || 0);
    if (expectedVersion !== currentVersion) throw Object.assign(new Error('Data changed since it was loaded. Refresh and retry.'), { statusCode: 409, currentVersion });
    const [users] = await conn.execute('SELECT id, email FROM user_accounts WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!users[0]) throw Object.assign(new Error('Account not found.'), { statusCode: 404, code: 'RECORD_NOT_FOUND' });
    await conn.execute('UPDATE user_accounts SET password_hash = ?, force_password_change = 1 WHERE id = ?', [passwordHash, req.params.id]);
    await conn.execute('UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [req.params.id]);
    await conn.execute('INSERT INTO audit_logs (user_id, action, resource, resource_id, changes_json, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [req.user.id, 'RESET_PASSWORD', 'users', req.params.id, JSON.stringify({ email: users[0].email }), String(req.ip || '').slice(0, 64), String(req.get('user-agent') || '').slice(0, 500)]);
    const nextVersion = currentVersion + 1;
    await conn.execute("INSERT INTO system_meta (meta_key, meta_value) VALUES ('state_version', ?) ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)", [String(nextVersion)]);
    await conn.commit();
    setVersionHeaders(res, nextVersion);
    res.json({ ok: true, message: 'Password reset. All sessions for this account were revoked.', stateVersion: nextVersion });
  } catch (error) {
    if (conn) await conn.rollback().catch(() => {});
    apiError(res, error);
  } finally { conn?.release(); }
});

app.post('/api/v1/bills/:id/duplicate', async (req, res) => {
  try {
    if (!['Admin', 'Billing Clerk'].includes(req.user.role)) return res.status(403).json({ error: 'Only authorized billing staff can duplicate invoices.', code: 'FORBIDDEN' });
    const expectedVersion = stateVersionFromRequest(req);
    const state = cloneState(await loadState());
    const original = state.bills.find((bill) => String(bill.id) === String(req.params.id));
    if (!original) throw Object.assign(new Error('Original bill not found.'), { statusCode: 404, code: 'RECORD_NOT_FOUND' });
    const duplicate = { ...structuredClone(original), id: nextId('BILL-', state.bills), date: today(), payment: 'Pending', amountPaid: 0, paymentMode: null, authToken: null, receiptId: null, paymentDate: null, transactionType: null, duplicateOf: original.id };
    state.bills.unshift(duplicate);
    const result = await saveState(state, { expectedVersion, audit: { userId: req.user.id, action: 'DUPLICATE', resource: 'bills', resourceId: duplicate.id, changes: { duplicateOf: original.id }, ipAddress: req.ip, userAgent: req.get('user-agent') } });
    setVersionHeaders(res, result.stateVersion);
    res.status(201).json({ item: duplicate, stateVersion: result.stateVersion });
  } catch (error) { apiError(res, error); }
});

app.get('/api/v1/audit-logs', requireRoles('Admin'), async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '25', 10) || 25));
    const offset = (page - 1) * limit;
    const [countRows] = await getPool().query('SELECT COUNT(*) AS total FROM audit_logs');
    const [items] = await getPool().execute(`SELECT a.id, a.user_id AS userId, u.email AS userEmail, a.action, a.resource, a.resource_id AS resourceId, a.changes_json AS changes, a.ip_address AS ipAddress, a.created_at AS createdAt FROM audit_logs a LEFT JOIN user_accounts u ON u.id = a.user_id ORDER BY a.id DESC LIMIT ? OFFSET ?`, [limit, offset]);
    res.json({ items, total: Number(countRows[0].total), page, limit });
  } catch (error) { apiError(res, error); }
});

app.get('/api/v1/config', async (req, res) => {
  try {
    if (!canRead(req.user.role, 'config')) return res.status(403).json({ error: 'Your account is not permitted to read configuration.', code: 'FORBIDDEN' });
    const version = await getStateVersion();
    const state = await loadState() || blankState();
    setVersionHeaders(res, version);
    res.json({ item: req.user.role === 'Billing Clerk' ? { taxPercent: state.config.taxPercent, discountPercent: state.config.discountPercent, hospitalName: state.config.hospitalName } : state.config, stateVersion: version });
  } catch (error) { apiError(res, error); }
});
app.patch('/api/v1/config', requireRoles('Admin'), async (req, res) => {
  try {
    const expectedVersion = stateVersionFromRequest(req);
    const schema = z.object({ taxPercent: z.number().min(0).max(100).optional(), discountPercent: z.number().min(0).max(100).optional(), hospitalName: z.string().trim().min(2).max(180).optional() }).strict();
    const body = schema.parse(req.body || {});
    if (!Object.keys(body).length) throw Object.assign(new Error('Provide at least one configuration value.'), { statusCode: 400 });
    const state = cloneState(await loadState());
    state.config = { ...state.config, ...body };
    const result = await saveState(state, { expectedVersion, audit: { userId: req.user.id, action: 'UPDATE', resource: 'config', changes: Object.keys(body), ipAddress: req.ip, userAgent: req.get('user-agent') } });
    setVersionHeaders(res, result.stateVersion);
    res.json({ item: state.config, stateVersion: result.stateVersion });
  } catch (error) { apiError(res, error); }
});


// Demo payment authentication. This produces an internal authorization reference only;
// it does not contact a bank, UPI provider, card network, or payment gateway.
app.post('/api/v1/bills/:id/payments', async (req, res) => {
  try {
    if (!canAcceptBillPayments(req.user.role)) {
      return res.status(403).json({ error: 'Your role cannot accept bill payments.', code: 'FORBIDDEN' });
    }
    const body = z.object({ amount: z.number().finite().positive().max(1_000_000_000), paymentMode: z.enum(['UPI', 'Card', 'Net Banking']) }).strict().parse(req.body || {});
    const expectedVersion = stateVersionFromRequest(req);
    const state = cloneState(await loadState());
    const bill = state.bills.find((row) => String(row.id) === String(req.params.id));
    if (!bill) throw Object.assign(new Error('Bill not found.'), { statusCode: 404, code: 'RECORD_NOT_FOUND' });
    assertPatientBillOwnership(req.user, bill);
    if (bill.payment === 'Cancelled') throw Object.assign(new Error('Cancelled bills cannot accept payments.'), { statusCode: 422, code: 'BILL_CANCELLED' });
    const previouslyPaid = (state.paymentReceipts || []).filter((row) => String(row.billId) === String(bill.id) && row.paymentStatus === 'Paid').reduce((sum, row) => sum + Number(row.amountPaid || 0), 0);
    const balance = Math.max(0, Math.round((Number(bill.total) - previouslyPaid + Number.EPSILON) * 100) / 100);
    if (body.amount > balance + 0.001) throw Object.assign(new Error(`Payment exceeds outstanding balance of ${balance.toFixed(2)}.`), { statusCode: 422, code: 'PAYMENT_EXCEEDS_BALANCE' });
    if (balance <= 0) throw Object.assign(new Error('This bill is already fully paid.'), { statusCode: 409, code: 'BILL_ALREADY_PAID' });
    const receiptId = nextId('RCT-', state.paymentReceipts || []);
    const authToken = `DEMO-AUTH-${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
    const paymentDate = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const receipt = { id: receiptId, patientId: bill.patientId, billId: bill.id, amountPaid: body.amount, paymentMode: body.paymentMode, authToken, paymentDate, transactionType: 'Bill Settlement', paymentStatus: 'Paid' };
    state.paymentReceipts = state.paymentReceipts || [];
    state.paymentReceipts.unshift(receipt);
    bill.amountPaid = Math.round((previouslyPaid + body.amount + Number.EPSILON) * 100) / 100;
    bill.paymentMode = body.paymentMode;
    bill.authToken = authToken;
    bill.receiptId = receiptId;
    bill.paymentDate = paymentDate;
    bill.transactionType = 'Bill Settlement';
    bill.payment = bill.amountPaid + 0.001 >= Number(bill.total) ? 'Paid' : 'Partially Paid';
    const result = await saveState(state, { expectedVersion, audit: { userId: req.user.id, action: 'PAYMENT_AUTHORIZED', resource: 'bills', resourceId: bill.id, changes: { amount: body.amount, paymentMode: body.paymentMode, receiptId }, ipAddress: req.ip, userAgent: req.get('user-agent') } });
    setVersionHeaders(res, result.stateVersion);
    res.status(201).json({ item: receipt, bill, stateVersion: result.stateVersion, demoAuthorization: true });
  } catch (error) { apiError(res, error); }
});

// Resource-oriented REST API. Collection GETs are paginated; mutations require an If-Match state version.
app.get('/api/v1/:resource', async (req, res) => {
  try {
    const resource = req.params.resource;
    if (!resourceConfig[resource]) return res.status(404).json({ error: 'Unknown resource.', code: 'RESOURCE_NOT_FOUND' });
    if (!canRead(req.user.role, resource)) return res.status(403).json({ error: 'Your account is not permitted to read this resource.', code: 'FORBIDDEN' });
    if (resource === 'patients' && !canAccessPatientRegistry(req.user.role)) {
      return res.status(403).json({ error: 'The Patient Registry is available only to Admin and Registration Staff.', code: 'PATIENT_REGISTRY_FORBIDDEN' });
    }
    const version = await getStateVersion();
    const state = await loadState() || blankState();
    const q = String(req.query.q || '').trim().slice(0, 160).toLowerCase();
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '50', 10) || 50));
    let sourceItems = state[resourceConfig[resource].stateKey] || [];
    if (resource === 'schedules' && req.user.role !== 'Admin') {
      sourceItems = sourceItems.filter((item) => isScheduleAssignedToUser(state, req.user, item));
    }
    if (req.user.role === 'Patient') {
      if (!req.user.patientId) throw Object.assign(new Error('This patient login is not linked to a patient record.'), { statusCode: 403, code: 'PATIENT_LINK_REQUIRED' });
      if (resource !== 'tests') sourceItems = sourceItems.filter((item) => resource === 'patients' ? String(item.id) === String(req.user.patientId) : String(item.patientId) === String(req.user.patientId));
    } else if ((req.user.role === 'Doctor' && ['patients', 'labOrders', 'prescriptions'].includes(resource)) || (req.user.role === 'Lab Technician' && resource === 'labOrders')) {
      sourceItems = sourceItems.filter((item) => userRecordAllowed(state, req.user, resource, item));
    }
    let items = sourceItems.map((item) => redactedItem(req.user.role, resource, item));
    if (q) items = items.filter((item) => Object.values(item).some((value) => String(value ?? '').toLowerCase().includes(q)));
    const total = items.length;
    const start = (page - 1) * limit;
    setVersionHeaders(res, version);
    res.json({ items: items.slice(start, start + limit), page, limit, total, stateVersion: version });
  } catch (error) { apiError(res, error); }
});

app.get('/api/v1/:resource/:id', async (req, res) => {
  try {
    const resource = req.params.resource;
    if (!resourceConfig[resource]) return res.status(404).json({ error: 'Unknown resource.', code: 'RESOURCE_NOT_FOUND' });
    if (!canRead(req.user.role, resource)) return res.status(403).json({ error: 'Your account is not permitted to read this resource.', code: 'FORBIDDEN' });
    const version = await getStateVersion();
    const state = await loadState() || blankState();
    const item = findRecord(state, resource, req.params.id);
    if (!item || (req.user.role === 'Patient' && String(resource === 'patients' ? item.id : item.patientId) !== String(req.user.patientId || '')) || !userRecordAllowed(state, req.user, resource, item)) return res.status(404).json({ error: 'Record not found.', code: 'RECORD_NOT_FOUND' });
    setVersionHeaders(res, version);
    res.json({ item: redactedItem(req.user.role, resource, item), stateVersion: version });
  } catch (error) { apiError(res, error); }
});

app.post('/api/v1/:resource', async (req, res) => {
  try {
    const resource = req.params.resource;
    const cfg = resourceConfig[resource];
    if (!cfg) return res.status(404).json({ error: 'Unknown resource.', code: 'RESOURCE_NOT_FOUND' });
    if (!canCreate(req.user.role, resource)) return res.status(403).json({ error: `Your role cannot create ${resource}.`, code: 'FORBIDDEN' });
    const expectedVersion = stateVersionFromRequest(req);
    const schema = RESOURCE_SCHEMAS[resource];
    const input = schema.parse(req.body || {});
    const state = cloneState(await loadState());
    const row = makeResourceItem(resource, input, state, req.user.role);
    if (!userRecordAllowed(state, req.user, resource, row)) throw Object.assign(new Error('Doctors can only create records for patients assigned to their linked doctor profile.'), { statusCode: 403, code: 'DOCTOR_SCOPE_FORBIDDEN' });
    if (resource === 'storeInventory') {
      state.storeInventory.push(row);
    } else {
      state[cfg.stateKey].unshift(row);
      if (resource === 'inventory' && !state.storeInventory.some((m) => String(m.id) === String(row.id))) {
        state.storeInventory.push({ id: row.id, name: row.name, stock: 0, unit: row.unit, price: row.price });
      }
    }
    const result = await saveState(state, { expectedVersion, audit: { userId: req.user.id, action: 'CREATE', resource, resourceId: row.id, changes: { fields: Object.keys(input) }, ipAddress: req.ip, userAgent: req.get('user-agent') } });
    setVersionHeaders(res, result.stateVersion);
    res.status(201).json({ item: row, stateVersion: result.stateVersion });
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') error = Object.assign(new Error('A record with this identifier or unique value already exists.'), { statusCode: 409, code: 'DUPLICATE_RECORD' });
    apiError(res, error);
  }
});

app.patch('/api/v1/:resource/:id', async (req, res) => {
  try {
    const resource = req.params.resource;
    if (!resourceConfig[resource]) return res.status(404).json({ error: 'Unknown resource.', code: 'RESOURCE_NOT_FOUND' });
    if (!canUpdate(req.user.role, resource)) return res.status(403).json({ error: `Your role cannot update ${resource}.`, code: 'FORBIDDEN' });
    const expectedVersion = stateVersionFromRequest(req);
    const baseSchema = RESOURCE_SCHEMAS[resource];
    const schema = resource === 'storeInventory' ? baseSchema.omit({ id: true }).partial() : baseSchema.partial();
    const input = schema.parse(req.body || {});
    if (!Object.keys(input).length) throw Object.assign(new Error('Provide at least one field to update.'), { statusCode: 400 });
    const state = cloneState(await loadState());
    const item = findRecord(state, resource, req.params.id);
    if (!item || !userRecordAllowed(state, req.user, resource, item)) throw Object.assign(new Error('Record not found.'), { statusCode: 404, code: 'RECORD_NOT_FOUND' });
    const previousStatus = item.status;
    const nextItem = { ...item, ...input };
    if (req.user.role === 'Lab Technician' && resource === 'labOrders' && nextItem.technicianId && String(nextItem.technicianId) !== String(req.user.staffId || '')) {
      throw Object.assign(new Error('You can only submit results under your own technician ID.'), { statusCode: 403, code: 'TECHNICIAN_SCOPE_FORBIDDEN' });
    }
    assertAllowedFieldChanges(req.user.role, resource, item, nextItem);
    validateReferences(resource, nextItem, state);
    if (resource === 'prescriptions' && req.user.role === 'Dispensary Staff' && item.status !== 'Pending') {
      throw Object.assign(new Error('Only pending prescriptions can be issued.'), { statusCode: 422, code: 'INVALID_TRANSITION' });
    }
    if (resource === 'requisitions' && req.user.role === 'Store Manager' && item.status !== 'Requested') {
      throw Object.assign(new Error('Only requested requisitions can be fulfilled.'), { statusCode: 422, code: 'INVALID_TRANSITION' });
    }
    // Keep critical workflows atomic in the database: dispense stock when issuing an Rx,
    // transfer store stock when fulfilling a requisition, and bill on discharge.
    if (resource === 'prescriptions' && input.status === 'Issued' && item.status !== 'Issued' && req.user.role === 'Dispensary Staff') {
      const medicine = state.inventory.find((m) => String(m.id) === String(item.medicineId));
      ensureReference(Boolean(medicine), 'Medicine is not available in dispensary inventory.');
      if (Number(medicine.stock) < Number(item.quantity)) throw Object.assign(new Error(`Insufficient stock for ${medicine.name}.`), { statusCode: 422, code: 'INSUFFICIENT_STOCK' });
      medicine.stock = Number(medicine.stock) - Number(item.quantity);
      if (medicine.stock <= Number(medicine.minStock || 0) && !state.requisitions.some((r) => r.medicineId === medicine.id && r.status === 'Requested')) {
        state.requisitions.unshift({ id: nextId('REQ-', state.requisitions), medicineId: medicine.id, medicineName: medicine.name, quantity: Math.max(Number(medicine.minStock || 0) * 2, 50), status: 'Requested', requested: today(), requestedBy: 'Auto alert' });
      }
    }
    if (resource === 'requisitions' && input.status === 'Fulfilled' && req.user.role === 'Store Manager' && item.status !== 'Fulfilled') {
      const central = state.storeInventory.find((m) => String(m.id) === String(item.medicineId));
      const local = state.inventory.find((m) => String(m.id) === String(item.medicineId));
      ensureReference(Boolean(central && local), 'Both central-store and dispensary stock records are required.');
      if (Number(central.stock) < Number(item.quantity)) throw Object.assign(new Error(`Central store has insufficient stock for ${item.medicineName}.`), { statusCode: 422, code: 'INSUFFICIENT_STOCK' });
      central.stock = Number(central.stock) - Number(item.quantity);
      local.stock = Number(local.stock) + Number(item.quantity);
    }
    Object.assign(item, input);
    if (resource === 'patients' && input.status === 'Discharged' && ['Admin', 'Billing Clerk'].includes(req.user.role) && previousStatus !== 'Discharged') {
      const existingBill = state.bills.find((bill) => String(bill.patientId) === String(item.id) && bill.date === today());
      if (!existingBill) {
        const patient = item;
        const billItems = [{ name: `${patient.visitType || 'OPD'} consultation`, amount: patient.visitType === 'Emergency' ? 900 : patient.visitType === 'IPD' ? 1200 : 500 }];
        for (const order of state.labOrders.filter((entry) => String(entry.patientId) === String(patient.id))) {
          const test = state.tests.find((entry) => String(entry.id) === String(order.testId));
          if (test) billItems.push({ name: test.name, amount: Number(test.price || 0) });
        }
        for (const rx of state.prescriptions.filter((entry) => String(entry.patientId) === String(patient.id) && entry.status === 'Issued')) {
          const medicine = state.inventory.find((entry) => String(entry.id) === String(rx.medicineId));
          if (medicine) billItems.push({ name: `${rx.medicineName || medicine.name} × ${rx.quantity}`, amount: Number(medicine.price || 0) * Number(rx.quantity || 0) });
        }
        const subtotal = billItems.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
        const discount = subtotal * Number(state.config.discountPercent || 0) / 100;
        const tax = Math.max(0, subtotal - discount) * Number(state.config.taxPercent || 0) / 100;
        state.bills.unshift({ id: nextId('BILL-', state.bills), patientId: patient.id, visitType: patient.visitType || 'OPD', date: today(), items: billItems, subtotal, discount, tax, total: Math.round((subtotal - discount + tax + Number.EPSILON) * 100) / 100, payment: 'Pending', duplicateOf: null });
      }
    }
    const result = await saveState(state, { expectedVersion, audit: { userId: req.user.id, action: 'UPDATE', resource, resourceId: item.id, changes: { fields: Object.keys(input) }, ipAddress: req.ip, userAgent: req.get('user-agent') } });
    setVersionHeaders(res, result.stateVersion);
    res.json({ item, stateVersion: result.stateVersion });
  } catch (error) { apiError(res, error); }
});

app.delete('/api/v1/:resource/:id', async (req, res) => {
  try {
    const resource = req.params.resource;
    if (!resourceConfig[resource]) return res.status(404).json({ error: 'Unknown resource.', code: 'RESOURCE_NOT_FOUND' });
    if (!canDelete(req.user.role, resource)) return res.status(403).json({ error: `Deletion is not permitted for ${resource}.`, code: 'FORBIDDEN' });
    const expectedVersion = stateVersionFromRequest(req);
    const state = cloneState(await loadState());
    const rows = state[resourceConfig[resource].stateKey];
    const index = rows.findIndex((item) => String(item.id) === String(req.params.id));
    if (index < 0) throw Object.assign(new Error('Record not found.'), { statusCode: 404, code: 'RECORD_NOT_FOUND' });
    const target = rows[index];
    const inUse =
      (resource === 'departments' && (state.doctors.some((d) => d.department === target.name) || state.patients.some((p) => p.department === target.name))) ||
      (resource === 'doctors' && (state.patients.some((p) => p.doctorId === target.id) || state.labOrders.some((o) => o.doctorId === target.id) || state.prescriptions.some((r) => r.doctorId === target.id))) ||
      (resource === 'tests' && state.labOrders.some((o) => o.testId === target.id)) ||
      (resource === 'staff' && (await hasLinkedUser(target.id)));
    if (inUse) throw Object.assign(new Error('This record is linked to other records or user accounts and cannot be deleted.'), { statusCode: 409, code: 'RECORD_IN_USE' });
    rows.splice(index, 1);
    const result = await saveState(state, { expectedVersion, audit: { userId: req.user.id, action: 'DELETE', resource, resourceId: req.params.id, ipAddress: req.ip, userAgent: req.get('user-agent') } });
    setVersionHeaders(res, result.stateVersion);
    res.json({ ok: true, stateVersion: result.stateVersion });
  } catch (error) {
    if (error?.code === 'ER_ROW_IS_REFERENCED_2') error = Object.assign(new Error('This record is referenced by other records and cannot be deleted.'), { statusCode: 409, code: 'RECORD_IN_USE' });
    apiError(res, error);
  }
});

// In production, serve the compiled Vite app from the same origin as the API.
// This keeps browser API calls on relative /api URLs and avoids a separate CORS setup.
if (process.env.NODE_ENV === 'production') {
  const frontendDist = path.resolve(__dirname, '..', 'dist');
  app.use(express.static(frontendDist, { index: false, fallthrough: true }));
  app.get('*', (req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(frontendDist, 'index.html'), (error) => {
      if (error) next(error);
    });
  });
}

// Keep unknown API requests as JSON errors, while letting browser routes
// (including the role-specific login query strings) load the React SPA.
app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' }));
app.get('*', (_req, res, next) => {
  res.sendFile(path.join(frontendDist, 'index.html'), (error) => {
    if (error) next(error);
  });
});
app.use((_req, res) => res.status(404).send('Not found.'));
app.use((err, _req, res, _next) => apiError(res, err));

async function start() {
  await initializeDatabase();
  await ensureBootstrapAdmin();

  // One-time migration from the previous JSON-file version, then seed synthetic sample data if empty.
  if (!(await hasSavedState()) && fs.existsSync(legacyJsonFile)) {
    try {
      const legacy = JSON.parse(fs.readFileSync(legacyJsonFile, 'utf8'));
      const migrated = await saveState(legacy);
      console.log(`Imported server/db.json to MySQL (state version ${migrated.stateVersion}).`);
    } catch (error) {
      console.error('Legacy JSON migration failed:', error.message);
    }
  }
  if (!(await hasSavedState())) {
    const seeded = await saveState(initialData);
    console.log(`Seeded MLDIS with synthetic demo data (state version ${seeded.stateVersion}).`);
  }

  app.listen(PORT, '0.0.0.0', () => console.log(`MLDIS API listening on http://localhost:${PORT}`));
}

start().catch(async (error) => {
  console.error('\nMLDIS backend could not start. Check MySQL, .env values and database permissions.');
  console.error(error.message);
  await closeDatabase().catch(() => {});
  process.exit(1);
});
