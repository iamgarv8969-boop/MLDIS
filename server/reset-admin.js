import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { initializeDatabase, getPool, closeDatabase } from './database.js';

function readConfig() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  const name = String(process.env.ADMIN_NAME || 'MLDIS Administrator').trim() || 'MLDIS Administrator';
  const jwtSecret = String(process.env.JWT_SECRET || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Set ADMIN_EMAIL to a valid administrator email in .env.');
  }
  if (password.length < 12 || /REPLACE_WITH|CHANGE_ME|changeme|password123/i.test(password)) {
    throw new Error('Set ADMIN_PASSWORD in .env to a unique password of at least 12 characters before running recovery.');
  }
  if (jwtSecret.length < 32 || /REPLACE_WITH|CHANGE_ME|changeme/i.test(jwtSecret)) {
    throw new Error('Set JWT_SECRET in .env to a random secret of at least 32 characters (generate with: openssl rand -hex 32).');
  }
  return { email, password, name };
}

async function main() {
  const config = readConfig();
  await initializeDatabase();
  const pool = getPool();
  const conn = await pool.getConnection();
  let action = 'created';
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute(
      'SELECT id, role FROM user_accounts WHERE email = ? LIMIT 1 FOR UPDATE', [config.email],
    );
    const existing = rows[0];
    if (existing && existing.role !== 'Admin') {
      throw new Error(`The configured email ${config.email} belongs to a ${existing.role} account. Refusing to elevate it. Set ADMIN_EMAIL to a dedicated administrator email.`);
    }

    const passwordHash = await bcrypt.hash(config.password, 12);
    let userId;
    if (existing) {
      userId = existing.id;
      action = 'reset';
      await conn.execute(
        "UPDATE user_accounts SET name = ?, password_hash = ?, status = 'Active' WHERE id = ?",
        [config.name, passwordHash, userId],
      );
      await conn.execute(
        'UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [userId],
      );
    } else {
      userId = `USR-${crypto.randomUUID()}`;
      await conn.execute(
        "INSERT INTO user_accounts (id, name, email, password_hash, role, status) VALUES (?, ?, ?, ?, 'Admin', 'Active')",
        [userId, config.name, config.email, passwordHash],
      );
    }
    await conn.commit();
    console.log(`Administrator ${action} successfully for ${config.email}.`);
    console.log('Use ADMIN_EMAIL and ADMIN_PASSWORD from .env to sign in. Existing sessions were revoked when the password was reset.');
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }
}

main()
  .catch((error) => {
    console.error(`Administrator recovery failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase().catch(() => {});
  });
