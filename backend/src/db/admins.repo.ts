import { isUniqueViolation, query, queryOne } from "./database";
import {
  ConflictError,
  ValidationError,
  assertPasswordStrength,
  hashPassword,
  verifyPassword,
} from "./password";

/** Data admin yang aman dikirim ke frontend (tanpa password_hash). */
export interface Admin {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AdminRow {
  id: string;
  username: string;
  full_name: string;
  email: string | null;
  password_hash: string;
  is_active: boolean;
  last_login_at: unknown;
  created_at: unknown;
  updated_at: unknown;
}

export interface CreateAdminInput {
  username: string;
  fullName: string;
  password: string;
  email?: string | null;
}

const ADMIN_COLUMNS =
  "id, username, full_name, email, password_hash, is_active, last_login_at, created_at, updated_at";
const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;

const toIso = (v: unknown): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();

function toAdmin(row: AdminRow): Admin {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email,
    isActive: row.is_active,
    lastLoginAt: toIso(row.last_login_at),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

export async function createAdmin(input: CreateAdminInput): Promise<Admin> {
  const username = (input.username ?? "").trim().toLowerCase();
  const fullName = input.fullName?.trim();
  const email = input.email?.trim() ? input.email.trim().toLowerCase() : null;

  if (!USERNAME_RE.test(username)) {
    throw new ValidationError(
      "Username 3–32 karakter: huruf kecil, angka, titik, garis bawah, atau strip."
    );
  }
  if (!fullName) throw new ValidationError("Nama lengkap wajib diisi.");
  assertPasswordStrength(input.password);

  try {
    const row = await queryOne<AdminRow>(
      `INSERT INTO admins (username, full_name, email, password_hash)
       VALUES ($1, $2, $3, $4) RETURNING ${ADMIN_COLUMNS}`,
      [username, fullName, email, await hashPassword(input.password)]
    );
    return toAdmin(row!);
  } catch (err) {
    if (isUniqueViolation(err, "admins_username_key")) {
      throw new ConflictError("Username admin sudah dipakai.");
    }
    if (isUniqueViolation(err, "admins_email_key")) {
      throw new ConflictError("Email admin sudah dipakai.");
    }
    throw err;
  }
}

export async function findAdminById(id: string): Promise<Admin | null> {
  const row = await queryOne<AdminRow>(`SELECT ${ADMIN_COLUMNS} FROM admins WHERE id = $1`, [id]);
  return row ? toAdmin(row) : null;
}

export async function findAdminByUsername(username: string): Promise<Admin | null> {
  const row = await queryOne<AdminRow>(`SELECT ${ADMIN_COLUMNS} FROM admins WHERE username = $1`, [
    (username ?? "").trim().toLowerCase(),
  ]);
  return row ? toAdmin(row) : null;
}

export async function listAdmins(): Promise<Admin[]> {
  const rows = await query<AdminRow>(`SELECT ${ADMIN_COLUMNS} FROM admins ORDER BY created_at`);
  return rows.map(toAdmin);
}

export async function countActiveAdmins(): Promise<number> {
  const row = await queryOne<{ total: string | number }>(
    "SELECT COUNT(*) AS total FROM admins WHERE is_active"
  );
  return Number(row?.total ?? 0);
}

/** Memeriksa username + password admin. Null jika salah atau akun nonaktif. */
export async function authenticateAdmin(username: string, password: string): Promise<Admin | null> {
  const row = await queryOne<AdminRow>(`SELECT ${ADMIN_COLUMNS} FROM admins WHERE username = $1`, [
    (username ?? "").trim().toLowerCase(),
  ]);
  if (!row || !row.is_active) return null;
  if (!(await verifyPassword(password ?? "", row.password_hash))) return null;

  const updated = await queryOne<AdminRow>(
    `UPDATE admins SET last_login_at = now() WHERE id = $1 RETURNING ${ADMIN_COLUMNS}`,
    [row.id]
  );
  return toAdmin(updated!);
}

export async function changeAdminPassword(
  id: string,
  oldPassword: string,
  newPassword: string
): Promise<boolean> {
  const row = await queryOne<{ password_hash: string }>(
    "SELECT password_hash FROM admins WHERE id = $1",
    [id]
  );
  if (!row || !(await verifyPassword(oldPassword ?? "", row.password_hash))) return false;
  assertPasswordStrength(newPassword);

  await query("UPDATE admins SET password_hash = $2, updated_at = now() WHERE id = $1", [
    id,
    await hashPassword(newPassword),
  ]);
  return true;
}

/**
 * Mengatur ulang kata sandi admin TANPA kata sandi lama (mis. karena lupa).
 * Hanya dipakai lewat perintah terminal `npm run admin:password`, yang memerlukan
 * akses DATABASE_URL. Mengembalikan false jika username tidak ditemukan.
 */
export async function resetAdminPassword(username: string, newPassword: string): Promise<boolean> {
  assertPasswordStrength(newPassword);
  const rows = await query(
    "UPDATE admins SET password_hash = $2, updated_at = now() WHERE username = $1 RETURNING id",
    [(username ?? "").trim().toLowerCase(), await hashPassword(newPassword)]
  );
  return rows.length > 0;
}

/**
 * Menghapus admin. Ditolak jika ini satu-satunya admin aktif, agar sistem tidak terkunci.
 * Pengecekan dan penghapusan dilakukan dalam satu perintah SQL supaya aman dari race condition.
 */
export async function deleteAdmin(id: string): Promise<boolean> {
  const exists = await queryOne("SELECT 1 FROM admins WHERE id = $1", [id]);
  if (!exists) return false;

  const rows = await query(
    `DELETE FROM admins
      WHERE id = $1
        AND (NOT is_active OR (SELECT COUNT(*) FROM admins WHERE is_active) > 1)
      RETURNING id`,
    [id]
  );
  if (rows.length === 0) throw new ValidationError("Tidak bisa menghapus admin aktif terakhir.");
  return true;
}
