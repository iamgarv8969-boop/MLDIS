import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const schemaPath = path.join(projectRoot, 'database', 'schema.sql');
const databaseName = process.env.DB_NAME || 'mldis';

if (!/^[A-Za-z0-9_]+$/.test(databaseName)) {
  throw new Error('DB_NAME may contain only letters, digits, and underscores.');
}

const connectionOptions = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'mldis_user',
  password: process.env.DB_PASSWORD || '',
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_POOL_SIZE || 10),
  queueLimit: 0,
  charset: 'utf8mb4',
  decimalNumbers: true,
  dateStrings: true,
};

let pool;

export async function initializeDatabase() {
  // The database itself is created manually by the WSL setup instructions.
  // The app user only needs privileges on that database, not global privileges.
  pool = mysql.createPool({ ...connectionOptions, database: databaseName });
  await pool.query('SELECT 1');

  const schemaText = fs.readFileSync(schemaPath, 'utf8');
  const statements = schemaText
    .split(';')
    .map((statement) => statement.replace(/^\s*--.*$/gm, '').trim())
    .filter(Boolean);
  for (const statement of statements) await pool.query(statement);

  // Forward-only, idempotent migrations keep an existing WSL database compatible
  // with the expanded data dictionary without asking users to drop their data.
  const migrations = {
    staff: { contact_no: 'VARCHAR(40) NULL' },
    tests: { test_code: 'VARCHAR(40) NULL' },
    patients: { address: 'TEXT NULL' },
    lab_orders: {
      parameter_values: 'TEXT NULL', reference_range: 'TEXT NULL', technician_id: 'VARCHAR(40) NULL',
      report_id: 'VARCHAR(40) NULL', generated_date: 'DATE NULL',
    },
    prescriptions: { batch_no: 'VARCHAR(100) NULL' },
    bills: {
      service_type: 'VARCHAR(40) NULL', amount_paid: 'DECIMAL(12,2) NOT NULL DEFAULT 0',
      payment_mode: "ENUM('UPI','Card','Net Banking') NULL", auth_token: 'VARCHAR(120) NULL',
      receipt_id: 'VARCHAR(40) NULL', payment_date: 'DATETIME NULL', transaction_type: 'VARCHAR(80) NULL',
    },
    user_accounts: { contact_no: 'VARCHAR(40) NULL', force_password_change: 'TINYINT(1) NOT NULL DEFAULT 0', patient_id: 'VARCHAR(40) NULL', doctor_id: 'VARCHAR(40) NULL' },
    schedules: { user_id: 'VARCHAR(80) NULL', staff_id: 'VARCHAR(40) NULL', doctor_id: 'VARCHAR(40) NULL' },
  };
  for (const [table, columns] of Object.entries(migrations)) {
    for (const [column, definition] of Object.entries(columns)) {
      const [found] = await pool.execute(
        'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1',
        [databaseName, table, column],
      );
      if (!found.length) await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    }
  }
  // Keep account roles aligned with the role enum in the current schema.
  await pool.query("ALTER TABLE user_accounts MODIFY role ENUM('Admin','Registration','Doctor','Lab Technician','Dispensary Staff','Store Manager','Billing Clerk','Patient') NOT NULL");
  const [patientFk] = await pool.execute(
    "SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = ? AND TABLE_NAME = 'user_accounts' AND CONSTRAINT_NAME = 'fk_user_account_patient' LIMIT 1",
    [databaseName],
  );
  if (!patientFk.length) {
    await pool.query('ALTER TABLE user_accounts ADD CONSTRAINT fk_user_account_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON UPDATE CASCADE ON DELETE SET NULL');
  }
  const [doctorFk] = await pool.execute(
    "SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = ? AND TABLE_NAME = 'user_accounts' AND CONSTRAINT_NAME = 'fk_user_account_doctor' LIMIT 1",
    [databaseName],
  );
  const [doctorUniqueIndex] = await pool.execute(
    "SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'user_accounts' AND INDEX_NAME = 'uq_user_accounts_doctor_id' LIMIT 1",
    [databaseName],
  );
  if (!doctorUniqueIndex.length) await pool.query('ALTER TABLE user_accounts ADD UNIQUE KEY uq_user_accounts_doctor_id (doctor_id)');
  if (!doctorFk.length) {
    await pool.query('ALTER TABLE user_accounts ADD CONSTRAINT fk_user_account_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON UPDATE CASCADE ON DELETE SET NULL');
  }
  await pool.query("UPDATE tests SET test_code = id WHERE test_code IS NULL OR test_code = ''");

  console.log(`MLDIS connected to MySQL database "${databaseName}" at ${connectionOptions.host}:${connectionOptions.port}`);
  return pool;
}

export function getPool() {
  if (!pool) throw new Error('Database has not been initialized.');
  return pool;
}

const safeArray = (value) => Array.isArray(value) ? value : [];
const text = (value) => value === undefined || value === null || value === '' ? null : String(value);
const number = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const date = (value) => {
  if (!value) return null;
  const candidate = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(candidate) ? candidate : null;
};
const lower = (value) => String(value ?? '').trim().toLowerCase();

async function insertRows(conn, table, columns, rows) {
  const list = safeArray(rows);
  if (!list.length) return;
  const columnSql = columns.map((column) => `\`${column}\``).join(', ');
  const placeholders = columns.map(() => '?').join(', ');
  const sql = `INSERT INTO \`${table}\` (${columnSql}) VALUES (${placeholders})`;
  for (const row of list) {
    await conn.execute(sql, columns.map((column) => row[column] === undefined ? null : row[column]));
  }
}

async function clearRelationalState(conn) {
  // Break self-references before deleting all invoices in one transaction.
  await conn.query('UPDATE bills SET duplicate_of = NULL');
  // Child tables are cleared before their parent tables to respect foreign keys.
  for (const table of [
    'payment_receipts', 'bill_items', 'bills', 'lab_orders', 'prescriptions', 'requisitions',
    'patients', 'doctors', 'staff', 'schedules', 'activity',
    'dispensary_stock', 'central_store_stock', 'medicines', 'tests',
    'departments', 'system_config',
  ]) {
    await conn.query(`DELETE FROM \`${table}\``);
  }
  // Keep the monotonically increasing concurrency version across full snapshot writes.
  await conn.query("DELETE FROM system_meta WHERE meta_key = 'state_initialized'");
}

export async function getStateVersion() {
  const [rows] = await getPool().query("SELECT meta_value FROM system_meta WHERE meta_key = 'state_version' LIMIT 1");
  return Number(rows[0]?.meta_value || 0);
}

export async function writeAuditLog({ userId = null, action, resource, resourceId = null, changes = null, ipAddress = null, userAgent = null }) {
  await getPool().execute(
    'INSERT INTO audit_logs (user_id, action, resource, resource_id, changes_json, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [userId, action, resource, resourceId, changes ? JSON.stringify(changes).slice(0, 60000) : null, ipAddress, userAgent]
  );
}

export async function hasSavedState() {
  const [rows] = await getPool().query("SELECT meta_value FROM system_meta WHERE meta_key = 'state_initialized' LIMIT 1");
  return rows.length > 0;
}

export async function loadState() {
  const conn = getPool();
  if (!(await hasSavedState())) return null;

  const [departments] = await conn.query('SELECT id, name, head, floor FROM departments ORDER BY id');
  const [doctors] = await conn.query(`
    SELECT d.id, d.name, d.specialty, COALESCE(dep.name, '') AS department,
           d.availability, d.patient_count AS patients
    FROM doctors d LEFT JOIN departments dep ON dep.id = d.department_id ORDER BY d.id`);
  const [staff] = await conn.query('SELECT id, name, email, contact_no AS contactNo, role, department, status FROM staff ORDER BY id');
  const [tests] = await conn.query('SELECT id, name, COALESCE(test_code, id) AS code, category, price, turnaround FROM tests ORDER BY id');
  const [patients] = await conn.query(`
    SELECT p.id, p.name, p.age, p.sex, p.phone, p.address, COALESCE(dep.name, '') AS department,
           p.doctor_id AS doctorId, p.visit_type AS visitType, p.registered,
           p.status, p.summary, p.allergies
    FROM patients p LEFT JOIN departments dep ON dep.id = p.department_id ORDER BY p.registered DESC, p.id`);

  const [inventoryRows] = await conn.query(`
    SELECT m.id, m.name, m.category, m.batch, m.expiry, COALESCE(ds.stock, 0) AS stock,
           m.min_stock AS minStock, m.unit, m.price, m.location
    FROM medicines m INNER JOIN dispensary_stock ds ON ds.medicine_id = m.id ORDER BY m.id`);
  const inventory = inventoryRows.map((item) => ({ ...item, expiry: item.expiry || '' }));
  const [storeRows] = await conn.query(`
    SELECT m.id, m.name, COALESCE(cs.stock, 0) AS stock, COALESCE(cs.unit, m.unit, '') AS unit,
           COALESCE(cs.price, m.price, 0) AS price
    FROM medicines m INNER JOIN central_store_stock cs ON cs.medicine_id = m.id ORDER BY m.id`);

  const [labOrders] = await conn.query(`
    SELECT id, patient_id AS patientId, test_id AS testId, doctor_id AS doctorId,
           ordered, status, result, parameter_values AS parameterValues,
           reference_range AS referenceRange, technician_id AS technicianId,
           report_id AS reportId, generated_date AS generatedDate, notes
    FROM lab_orders ORDER BY ordered DESC, id`);
  const [prescriptions] = await conn.query(`
    SELECT p.id, p.patient_id AS patientId, p.doctor_id AS doctorId, p.medicine_id AS medicineId,
           m.name AS medicineName, p.quantity, p.batch_no AS batchNo, p.directions, p.status, p.created
    FROM prescriptions p JOIN medicines m ON m.id = p.medicine_id ORDER BY p.created DESC, p.id`);
  const [billRows] = await conn.query(`
    SELECT id, patient_id AS patientId, visit_type AS visitType, bill_date AS date,
           subtotal, discount, tax, total, payment, service_type AS serviceType, amount_paid AS amountPaid,
           payment_mode AS paymentMode, auth_token AS authToken, receipt_id AS receiptId,
           payment_date AS paymentDate, transaction_type AS transactionType, duplicate_of AS duplicateOf
    FROM bills ORDER BY bill_date DESC, id`);
  const [billItems] = await conn.query('SELECT bill_id, line_no, name, amount FROM bill_items ORDER BY bill_id, line_no');
  const itemsByBill = new Map();
  for (const item of billItems) {
    if (!itemsByBill.has(item.bill_id)) itemsByBill.set(item.bill_id, []);
    itemsByBill.get(item.bill_id).push({ name: item.name, amount: item.amount });
  }
  const bills = billRows.map((bill) => ({ ...bill, items: itemsByBill.get(bill.id) || [] }));
  const [paymentReceipts] = await conn.query(`
    SELECT id, patient_id AS patientId, bill_id AS billId, amount_paid AS amountPaid,
           payment_mode AS paymentMode, auth_token AS authToken, payment_date AS paymentDate,
           transaction_type AS transactionType, payment_status AS paymentStatus
    FROM payment_receipts ORDER BY payment_date DESC, id`);
  const [requisitions] = await conn.query(`
    SELECT r.id, r.medicine_id AS medicineId, m.name AS medicineName, r.quantity,
           r.status, r.requested, r.requested_by AS requestedBy
    FROM requisitions r JOIN medicines m ON m.id = r.medicine_id ORDER BY r.requested DESC, r.id`);
  const [schedules] = await conn.query('SELECT id, name, role, department, day, time, location, status, user_id AS userId, staff_id AS staffId, doctor_id AS doctorId FROM schedules ORDER BY id');
  const [configRows] = await conn.query('SELECT tax_percent AS taxPercent, discount_percent AS discountPercent, hospital_name AS hospitalName FROM system_config WHERE id = 1 LIMIT 1');
  const [activity] = await conn.query('SELECT id, title, detail, time, kind FROM activity ORDER BY position_no');

  return {
    departments,
    doctors: doctors.map((doctor) => ({ ...doctor, patients: number(doctor.patients) })),
    staff,
    tests,
    patients: patients.map((patient) => ({ ...patient, age: patient.age === null ? '' : Number(patient.age) })),
    inventory,
    storeInventory: storeRows,
    labOrders,
    prescriptions,
    bills,
    paymentReceipts,
    requisitions,
    schedules,
    config: configRows[0] || { taxPercent: 5, discountPercent: 0, hospitalName: 'MediLab Clinical Centre' },
    activity,
  };
}

export async function saveState(state, options = {}) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw new TypeError('Expected an MLDIS state object.');
  }
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const [versionRows] = await conn.query("SELECT meta_value FROM system_meta WHERE meta_key = 'state_version' FOR UPDATE");
    const currentVersion = Number(versionRows[0]?.meta_value || 0);
    if (options.expectedVersion !== undefined && Number(options.expectedVersion) !== currentVersion) {
      const conflict = new Error('The records changed since you loaded them. Refresh and retry your change.');
      conflict.statusCode = 409;
      conflict.code = 'STATE_VERSION_CONFLICT';
      conflict.currentVersion = currentVersion;
      throw conflict;
    }
    const [linkedStaffAccounts] = await conn.query('SELECT id, staff_id FROM user_accounts WHERE staff_id IS NOT NULL');
    const [linkedPatientAccounts] = await conn.query('SELECT id, patient_id FROM user_accounts WHERE patient_id IS NOT NULL');

    const data = {
      departments: safeArray(state.departments), doctors: safeArray(state.doctors), staff: safeArray(state.staff),
      tests: safeArray(state.tests), patients: safeArray(state.patients), inventory: safeArray(state.inventory),
      storeInventory: safeArray(state.storeInventory), labOrders: safeArray(state.labOrders),
      prescriptions: safeArray(state.prescriptions), bills: safeArray(state.bills), requisitions: safeArray(state.requisitions),
      schedules: safeArray(state.schedules), activity: safeArray(state.activity),
      paymentReceipts: safeArray(state.paymentReceipts),
      config: state.config && typeof state.config === 'object' ? state.config : {},
    };

    const staffIdsInSnapshot = new Set(data.staff.map((row) => String(row.id)));
    const missingStaffLink = linkedStaffAccounts.find((account) => !staffIdsInSnapshot.has(String(account.staff_id)));
    if (missingStaffLink) {
      const conflict = new Error('A staff profile linked to a login account cannot be removed from a state snapshot. Deactivate the account first or use the admin account endpoint.');
      conflict.statusCode = 409; conflict.code = 'STAFF_PROFILE_IN_USE';
      throw conflict;
    }

    await clearRelationalState(conn);
    const departmentIds = new Map(data.departments.map((item) => [lower(item.name), item.id]));
    const doctorIds = new Set(data.doctors.map((item) => String(item.id)));
    const testIds = new Set(data.tests.map((item) => String(item.id)));

    await insertRows(conn, 'departments', ['id', 'name', 'head', 'floor'], data.departments.map((d) => ({
      id: String(d.id), name: String(d.name || 'Unnamed department'), head: text(d.head), floor: text(d.floor),
    })));
    await insertRows(conn, 'doctors', ['id', 'name', 'specialty', 'department_id', 'availability', 'patient_count'], data.doctors.map((d) => ({
      id: String(d.id), name: String(d.name || 'Unnamed doctor'), specialty: text(d.specialty),
      department_id: departmentIds.get(lower(d.department)) || null, availability: text(d.availability), patient_count: number(d.patients),
    })));
    await insertRows(conn, 'staff', ['id', 'name', 'email', 'contact_no', 'role', 'department', 'status'], data.staff.map((s) => ({
      id: String(s.id), name: String(s.name || 'Unnamed staff'), email: text(s.email), contact_no: text(s.contactNo), role: String(s.role || 'Staff'),
      department: text(s.department), status: text(s.status),
    })));
    const staffIdsAfterSave = new Set(data.staff.map((item) => String(item.id)));
    for (const linked of linkedStaffAccounts) {
      if (staffIdsAfterSave.has(String(linked.staff_id))) {
        await conn.execute('UPDATE user_accounts SET staff_id = ? WHERE id = ?', [linked.staff_id, linked.id]);
      }
    }
    // Admin edits to a linked staff profile also update the corresponding login's role/status.
    // A duplicate email fails the transaction, preserving the prior consistent state.
    await conn.query(`UPDATE user_accounts u INNER JOIN staff s ON s.id = u.staff_id
      SET u.name = s.name, u.email = COALESCE(NULLIF(s.email, ''), u.email),
          u.contact_no = s.contact_no, u.role = s.role, u.status = COALESCE(s.status, u.status)`);
    // Disabling a linked staff profile also revokes existing sessions; reactivation requires a fresh login.
    await conn.query(`UPDATE auth_sessions a JOIN user_accounts u ON u.id = a.user_id
      JOIN staff s ON s.id = u.staff_id SET a.revoked_at = NOW()
      WHERE s.status = 'Inactive' AND a.revoked_at IS NULL`);
    await insertRows(conn, 'tests', ['id', 'name', 'test_code', 'category', 'price', 'turnaround'], data.tests.map((t) => ({
      id: String(t.id), name: String(t.name || 'Unnamed test'), test_code: String(t.code || t.id), category: text(t.category), price: number(t.price), turnaround: text(t.turnaround),
    })));

    // A shared medicine master allows prescriptions, dispensary stock, central-store stock,
    // and requisitions to reference the same medicine ID while retaining different prices.
    const medicineMap = new Map();
    for (const m of data.inventory) medicineMap.set(String(m.id), { ...m });
    for (const m of data.storeInventory) {
      const key = String(m.id);
      if (!medicineMap.has(key)) medicineMap.set(key, { ...m, category: '', batch: '', expiry: null, minStock: 0, location: '' });
    }
    await insertRows(conn, 'medicines', ['id', 'name', 'category', 'batch', 'expiry', 'min_stock', 'unit', 'price', 'location'], [...medicineMap.values()].map((m) => ({
      id: String(m.id), name: String(m.name || 'Unnamed medicine'), category: text(m.category), batch: text(m.batch),
      expiry: date(m.expiry), min_stock: number(m.minStock), unit: text(m.unit), price: number(m.price), location: text(m.location),
    })));
    await insertRows(conn, 'dispensary_stock', ['medicine_id', 'stock'], data.inventory.map((m) => ({ medicine_id: String(m.id), stock: Math.max(0, Math.trunc(number(m.stock))) })));
    await insertRows(conn, 'central_store_stock', ['medicine_id', 'stock', 'unit', 'price'], data.storeInventory.map((m) => ({
      medicine_id: String(m.id), stock: Math.max(0, Math.trunc(number(m.stock))), unit: text(m.unit), price: number(m.price),
    })));

    await insertRows(conn, 'patients', ['id', 'name', 'age', 'sex', 'phone', 'address', 'department_id', 'doctor_id', 'visit_type', 'registered', 'status', 'summary', 'allergies'], data.patients.map((p) => ({
      id: String(p.id), name: String(p.name || 'Unnamed patient'), age: p.age === '' || p.age === null ? null : number(p.age),
      sex: text(p.sex), phone: text(p.phone), address: text(p.address), department_id: departmentIds.get(lower(p.department)) || null,
      doctor_id: doctorIds.has(String(p.doctorId)) ? String(p.doctorId) : null, visit_type: text(p.visitType), registered: date(p.registered),
      status: text(p.status), summary: text(p.summary), allergies: text(p.allergies),
    })));
    const patientIdsAfterSave = new Set(data.patients.map((item) => String(item.id)));
    for (const linked of linkedPatientAccounts) {
      if (patientIdsAfterSave.has(String(linked.patient_id))) {
        await conn.execute('UPDATE user_accounts SET patient_id = ? WHERE id = ?', [linked.patient_id, linked.id]);
      }
    }
    await insertRows(conn, 'lab_orders', ['id', 'patient_id', 'test_id', 'doctor_id', 'ordered', 'status', 'result', 'parameter_values', 'reference_range', 'technician_id', 'report_id', 'generated_date', 'notes'], data.labOrders
      .filter((item) => testIds.has(String(item.testId)))
      .map((item) => ({
        id: String(item.id), patient_id: String(item.patientId), test_id: String(item.testId),
        doctor_id: doctorIds.has(String(item.doctorId)) ? String(item.doctorId) : null, ordered: date(item.ordered),
        status: String(item.status || 'Pending'), result: text(item.result), parameter_values: text(item.parameterValues),
        reference_range: text(item.referenceRange), technician_id: text(item.technicianId), report_id: text(item.reportId),
        generated_date: date(item.generatedDate), notes: text(item.notes),
      })));

    const medicineIds = new Set(medicineMap.keys());
    await insertRows(conn, 'prescriptions', ['id', 'patient_id', 'doctor_id', 'medicine_id', 'quantity', 'batch_no', 'directions', 'status', 'created'], data.prescriptions
      .filter((p) => medicineIds.has(String(p.medicineId)))
      .map((p) => ({
        id: String(p.id), patient_id: String(p.patientId), doctor_id: doctorIds.has(String(p.doctorId)) ? String(p.doctorId) : null,
        medicine_id: String(p.medicineId), quantity: Math.max(1, Math.trunc(number(p.quantity, 1))), batch_no: text(p.batchNo), directions: text(p.directions),
        status: String(p.status || 'Pending'), created: date(p.created),
      })));

    // Insert bills first with no duplicate link, then restore copy relationships afterwards.
    await insertRows(conn, 'bills', ['id', 'patient_id', 'visit_type', 'bill_date', 'subtotal', 'discount', 'tax', 'total', 'payment', 'service_type', 'amount_paid', 'payment_mode', 'auth_token', 'receipt_id', 'payment_date', 'transaction_type', 'duplicate_of'], data.bills.map((b) => ({
      id: String(b.id), patient_id: String(b.patientId), visit_type: text(b.visitType), bill_date: date(b.date),
      subtotal: number(b.subtotal), discount: number(b.discount), tax: number(b.tax), total: number(b.total),
      payment: text(b.payment), service_type: text(b.serviceType), amount_paid: number(b.amountPaid), payment_mode: text(b.paymentMode),
      auth_token: text(b.authToken), receipt_id: text(b.receiptId), payment_date: b.paymentDate ? String(b.paymentDate).slice(0, 19).replace('T', ' ') : null,
      transaction_type: text(b.transactionType), duplicate_of: null,
    })));
    const billIds = new Set(data.bills.map((bill) => String(bill.id)));
    await insertRows(conn, 'bill_items', ['bill_id', 'line_no', 'name', 'amount'], data.bills.flatMap((bill) => safeArray(bill.items).map((item, index) => ({
      bill_id: String(bill.id), line_no: index + 1, name: String(item.name || 'Item'), amount: number(item.amount),
    }))));
    await insertRows(conn, 'payment_receipts', ['id', 'patient_id', 'bill_id', 'amount_paid', 'payment_mode', 'auth_token', 'payment_date', 'transaction_type', 'payment_status'], data.paymentReceipts.map((payment) => ({
      id: String(payment.id), patient_id: String(payment.patientId), bill_id: String(payment.billId),
      amount_paid: number(payment.amountPaid), payment_mode: String(payment.paymentMode || 'UPI'), auth_token: String(payment.authToken || ''),
      payment_date: payment.paymentDate ? String(payment.paymentDate).slice(0, 19).replace('T', ' ') : '1970-01-01 00:00:00',
      transaction_type: String(payment.transactionType || 'Bill Settlement'), payment_status: String(payment.paymentStatus || 'Paid'),
    })));
    for (const bill of data.bills) {
      if (bill.duplicateOf && billIds.has(String(bill.duplicateOf))) {
        await conn.execute('UPDATE bills SET duplicate_of = ? WHERE id = ?', [String(bill.duplicateOf), String(bill.id)]);
      }
    }

    await insertRows(conn, 'requisitions', ['id', 'medicine_id', 'quantity', 'status', 'requested', 'requested_by'], data.requisitions
      .filter((r) => medicineIds.has(String(r.medicineId)))
      .map((r) => ({
        id: String(r.id), medicine_id: String(r.medicineId), quantity: Math.max(1, Math.trunc(number(r.quantity, 1))),
        status: String(r.status || 'Requested'), requested: date(r.requested), requested_by: text(r.requestedBy),
      })));
    await insertRows(conn, 'schedules', ['id', 'name', 'role', 'department', 'day', 'time', 'location', 'status', 'user_id', 'staff_id', 'doctor_id'], data.schedules.map((s) => ({
      id: String(s.id), name: String(s.name || 'Unnamed staff'), role: String(s.role || 'Staff'), department: text(s.department),
      day: text(s.day), time: text(s.time), location: text(s.location), status: text(s.status),
      user_id: text(s.userId), staff_id: text(s.staffId), doctor_id: text(s.doctorId),
    })));
    await insertRows(conn, 'activity', ['id', 'title', 'detail', 'time', 'kind', 'position_no'], data.activity.map((a, index) => ({
      id: String(a.id || `ACT-${index + 1}`), title: String(a.title || 'Activity'), detail: text(a.detail), time: text(a.time), kind: text(a.kind), position_no: index,
    })));

    await conn.execute(`INSERT INTO system_config (id, tax_percent, discount_percent, hospital_name)
      VALUES (1, ?, ?, ?) ON DUPLICATE KEY UPDATE tax_percent = VALUES(tax_percent),
      discount_percent = VALUES(discount_percent), hospital_name = VALUES(hospital_name)`, [
      number(data.config.taxPercent, 5), number(data.config.discountPercent), String(data.config.hospitalName || 'MediLab Clinical Centre'),
    ]);
    const savedAt = new Date().toISOString();
    const nextVersion = currentVersion + 1;
    await conn.execute(`INSERT INTO system_meta (meta_key, meta_value) VALUES ('state_initialized', ?)
      ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)`, [savedAt]);
    await conn.execute(`INSERT INTO system_meta (meta_key, meta_value) VALUES ('state_version', ?)
      ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)`, [String(nextVersion)]);

    if (options.audit?.userId) {
      await conn.execute(
        'INSERT INTO audit_logs (user_id, action, resource, resource_id, changes_json, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [options.audit.userId, options.audit.action || 'UPDATE', options.audit.resource || 'state', options.audit.resourceId || null,
          options.audit.changes ? JSON.stringify(options.audit.changes).slice(0, 60000) : null, options.audit.ipAddress || null, options.audit.userAgent || null]
      );
    }

    await conn.commit();
    return { ok: true, savedAt, stateVersion: nextVersion, storage: 'MySQL' };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function clearState(options = {}) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const [versionRows] = await conn.query("SELECT meta_value FROM system_meta WHERE meta_key = 'state_version' FOR UPDATE");
    const currentVersion = Number(versionRows[0]?.meta_value || 0);
    if (options.expectedVersion !== undefined && Number(options.expectedVersion) !== currentVersion) {
      const conflict = new Error('The records changed since you loaded them. Refresh and retry your action.');
      conflict.statusCode = 409; conflict.code = 'STATE_VERSION_CONFLICT'; conflict.currentVersion = currentVersion;
      throw conflict;
    }
    const nextVersion = currentVersion + 1;
    await clearRelationalState(conn);
    await conn.execute(`INSERT INTO system_meta (meta_key, meta_value) VALUES ('state_version', ?)
      ON DUPLICATE KEY UPDATE meta_value = VALUES(meta_value)`, [String(nextVersion)]);
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function closeDatabase() {
  if (pool) await pool.end();
  pool = null;
}
