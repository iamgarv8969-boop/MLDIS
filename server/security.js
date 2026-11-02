import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getPool, writeAuditLog } from './database.js';

export const ROLES = [
  'Admin', 'Registration', 'Doctor', 'Lab Technician',
  'Dispensary Staff', 'Store Manager', 'Billing Clerk', 'Patient',
];

const DUMMY_HASH = bcrypt.hash(crypto.randomUUID(), 12);

const getSecret = () => {
  const secret = process.env.JWT_SECRET || '';
  if (secret.length < 32 || /REPLACE_WITH|CHANGE_ME|changeme/i.test(secret)) {
    throw new Error('JWT_SECRET is missing or unsafe. Set a unique random secret of at least 32 characters in .env (openssl rand -hex 32).');
  }
  return secret;
};

const ttlHours = () => {
  const value = Number(process.env.SESSION_TTL_HOURS || 8);
  if (!Number.isInteger(value) || value < 1 || value > 72) throw new Error('SESSION_TTL_HOURS must be an integer from 1 to 72.');
  return value;
};

export function publicUser(row) {
  return {
    id: row.id,
    staffId: row.staff_id || null,
    patientId: row.patient_id || null,
    doctorId: row.doctor_id || null,
    contactNo: row.contact_no || null,
    forcePasswordChange: Boolean(row.force_password_change),
    name: row.name,
    email: row.email,
    role: row.role,
    status: row.status,
    createdAt: row.created_at || null,
  };
}

export async function ensureBootstrapAdmin() {
  getSecret();
  ttlHours();
  // Bootstrap based on administrator accounts, not merely any account. A database
  // with staff logins but no Admin must still be recoverable during initial setup.
  const [admins] = await getPool().query("SELECT id FROM user_accounts WHERE role = 'Admin' LIMIT 1");
  if (admins.length > 0) return { created: false };

  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  const name = String(process.env.ADMIN_NAME || 'MLDIS Administrator').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('No login accounts exist. Set ADMIN_EMAIL to a valid email in .env to create the initial administrator.');
  }
  if (password.length < 12 || /REPLACE_WITH|CHANGE_ME|password123/i.test(password)) {
    throw new Error('No login accounts exist. Set ADMIN_PASSWORD to a unique password of at least 12 characters in .env.');
  }
  const [emailRows] = await getPool().execute('SELECT id, role FROM user_accounts WHERE email = ? LIMIT 1', [email]);
  if (emailRows.length) {
    throw new Error(`ADMIN_EMAIL (${email}) is already assigned to a non-admin account. Choose another unused ADMIN_EMAIL in .env, or reset an existing administrator with npm run admin:reset.`);
  }
  const id = `USR-${crypto.randomUUID()}`;
  const hash = await bcrypt.hash(password, 12);
  await getPool().execute(
    'INSERT INTO user_accounts (id, name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?)',
    [id, name || 'MLDIS Administrator', email, hash, 'Admin', 'Active'],
  );
  console.log(`Created initial MLDIS administrator account for ${email}. Change its password after first login.`);
  return { created: true, id };
}

export async function authenticateCredentials(emailValue, password, metadata = {}) {
  const email = String(emailValue || '').trim().toLowerCase();
  const [rows] = await getPool().execute(
    'SELECT id, staff_id, patient_id, doctor_id, name, email, contact_no, force_password_change, password_hash, role, status, created_at FROM user_accounts WHERE email = ? LIMIT 1',
    [email],
  );
  const account = rows[0];
  // Do a real bcrypt comparison for unknown emails as well, reducing basic timing leakage.
  const fallbackHash = await DUMMY_HASH;
  const validPassword = await bcrypt.compare(String(password || ''), account?.password_hash || fallbackHash).catch(() => false);
  if (!account || !validPassword || account.status !== 'Active') return null;
  if (metadata.expectedRole && account.role !== metadata.expectedRole) return { roleMismatch: true };

  const sessionId = crypto.randomUUID();
  const hours = ttlHours();
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
  await getPool().execute(
    'INSERT INTO auth_sessions (id, user_id, expires_at, ip_address, user_agent) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR), ?, ?)',
    [sessionId, account.id, hours, String(metadata.ipAddress || '').slice(0, 64) || null, String(metadata.userAgent || '').slice(0, 500) || null],
  );
  const token = jwt.sign({ sid: sessionId }, getSecret(), {
    subject: account.id,
    issuer: 'mldis-api',
    audience: 'mldis-client',
    expiresIn: `${hours}h`,
  });
  return { token, expiresAt: expiresAt.toISOString(), user: publicUser(account), sessionId };
}

export async function authenticateRequest(req, res, next) {
  try {
    const header = String(req.headers.authorization || '');
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) return res.status(401).json({ error: 'Authentication required', code: 'AUTH_REQUIRED' });
    let payload;
    try {
      payload = jwt.verify(match[1], getSecret(), { issuer: 'mldis-api', audience: 'mldis-client' });
    } catch {
      return res.status(401).json({ error: 'Invalid or expired access token', code: 'TOKEN_INVALID' });
    }
    if (!payload.sub || !payload.sid) return res.status(401).json({ error: 'Invalid access token', code: 'TOKEN_INVALID' });

    const [rows] = await getPool().execute(`
      SELECT u.id, u.staff_id, u.patient_id, u.doctor_id, u.name, u.email, u.contact_no, u.force_password_change, u.role, u.status, u.created_at,
             s.id AS session_id, s.expires_at, s.revoked_at
      FROM user_accounts u JOIN auth_sessions s ON s.user_id = u.id
      WHERE u.id = ? AND s.id = ? AND s.expires_at > NOW() LIMIT 1`, [payload.sub, payload.sid]);
    const row = rows[0];
    const expired = !row || row.revoked_at;
    if (expired || row.status !== 'Active') {
      return res.status(401).json({ error: 'Session expired or account is inactive', code: 'SESSION_INVALID' });
    }
    req.user = publicUser(row);
    req.sessionId = row.session_id;
    req.accessToken = match[1];
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required', code: 'AUTH_REQUIRED' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Your account is not permitted to perform this action', code: 'FORBIDDEN' });
    next();
  };
}

export async function revokeSession(sessionId) {
  if (!sessionId) return;
  await getPool().execute('UPDATE auth_sessions SET revoked_at = NOW() WHERE id = ? AND revoked_at IS NULL', [sessionId]);
}

export async function logSecurityEvent(req, action, resource = 'auth', resourceId = null, changes = null) {
  try {
    await writeAuditLog({
      userId: req.user?.id || null,
      action,
      resource,
      resourceId,
      changes,
      ipAddress: String(req.ip || '').slice(0, 64) || null,
      userAgent: String(req.get('user-agent') || '').slice(0, 500) || null,
    });
  } catch (error) {
    console.error('Audit event could not be written:', error.message);
  }
}
