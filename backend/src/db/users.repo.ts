import { isUniqueViolation, query, queryOne } from "./database";
import {
  ConflictError,
  ValidationError,
  assertPasswordStrength,
  hashPassword,
  verifyPassword,
} from "./password";

/* ═════════════════════════ Tipe ═════════════════════════ */

export type UserStatus = "active" | "disabled";

/**
 * Pilihan "Jenjang akademik" — harus sama persis dengan SEMESTER_OPTIONS
 * di frontend (src/components/auth/RegisterForm.tsx).
 */
export const ACADEMIC_LEVELS = [
  "Semester 1–2",
  "Semester 3–4",
  "Semester 5–6",
  "Di atas semester 6",
] as const;
export type AcademicLevel = (typeof ACADEMIC_LEVELS)[number];

/** Data pengguna yang aman dikirim ke frontend (tanpa password_hash). */
export interface User {
  id: string;
  fullName: string;
  email: string | null;
  studentNumber: string | null; // NIM
  academicLevel: string;
  status: UserStatus;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface UserRow {
  id: string;
  full_name: string;
  email: string | null;
  student_number: string | null;
  academic_level: string;
  password_hash: string;
  status: UserStatus;
  last_login_at: unknown;
  created_at: unknown;
  updated_at: unknown;
}

/** Sama dengan isi form daftar. `identifier` adalah kolom "Email / NIM". */
export interface CreateUserInput {
  fullName: string;
  identifier: string;
  academicLevel: string;
  password: string;
}

export interface UpdateUserInput {
  fullName?: string;
  academicLevel?: string;
  email?: string | null; // mis. pengguna yang daftar pakai NIM ingin menambahkan email
  studentNumber?: string | null;
}

export type AuthResult =
  | { ok: true; user: User }
  | { ok: false; reason: "invalid_credentials" | "disabled" };

/* ═════════════════════════ Helper ═════════════════════════ */

const USER_COLUMNS = `id, full_name, email, student_number, academic_level, password_hash, status,
  last_login_at, created_at, updated_at`;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** NIM: 4–20 karakter huruf/angka, boleh titik atau strip (format tiap kampus berbeda). */
const NIM_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{2,18}[A-Za-z0-9]$/;

const toIso = (v: unknown): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();

function toUser(row: UserRow): User {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    studentNumber: row.student_number,
    academicLevel: row.academic_level,
    status: row.status,
    lastLoginAt: toIso(row.last_login_at),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

type Identifier = { kind: "email"; value: string } | { kind: "nim"; value: string };

/**
 * Membaca isi kolom "Email / NIM": jika ada "@" dianggap email, selain itu NIM.
 * Email disimpan huruf kecil; NIM huruf besar agar "a123" dan "A123" dianggap sama.
 */
export function parseIdentifier(raw: string): Identifier {
  const value = (raw ?? "").trim();
  if (value.includes("@")) {
    const email = value.toLowerCase();
    if (!EMAIL_RE.test(email)) throw new ValidationError("Format email tidak valid.");
    return { kind: "email", value: email };
  }
  if (!NIM_RE.test(value)) {
    throw new ValidationError("Isi dengan email yang valid atau NIM (4–20 huruf/angka).");
  }
  return { kind: "nim", value: value.toUpperCase() };
}

function assertValidAcademicLevel(level: string): void {
  if (!(ACADEMIC_LEVELS as readonly string[]).includes(level)) {
    throw new ValidationError(`Jenjang akademik harus salah satu dari: ${ACADEMIC_LEVELS.join(", ")}.`);
  }
}

function mapUniqueViolation(err: unknown): never {
  if (isUniqueViolation(err, "users_email_key")) throw new ConflictError("Email sudah terdaftar.");
  if (isUniqueViolation(err, "users_student_number_key")) {
    throw new ConflictError("NIM sudah terdaftar.");
  }
  throw err;
}

/* ═════════════════════════ Create ═════════════════════════ */

/** Mendaftarkan pengguna baru dari form daftar. Akun langsung aktif. */
export async function createUser(input: CreateUserInput): Promise<User> {
  const fullName = input.fullName?.trim();
  if (!fullName) throw new ValidationError("Nama lengkap wajib diisi.");
  const id = parseIdentifier(input.identifier);
  assertValidAcademicLevel(input.academicLevel);
  assertPasswordStrength(input.password);

  const passwordHash = await hashPassword(input.password);

  try {
    const row = await queryOne<UserRow>(
      `INSERT INTO users (full_name, email, student_number, academic_level, password_hash)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${USER_COLUMNS}`,
      [
        fullName,
        id.kind === "email" ? id.value : null,
        id.kind === "nim" ? id.value : null,
        input.academicLevel,
        passwordHash,
      ]
    );
    return toUser(row!);
  } catch (err) {
    mapUniqueViolation(err);
  }
}

/* ═════════════════════════ Read ═════════════════════════ */

export async function findUserById(id: string): Promise<User | null> {
  const row = await queryOne<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  return row ? toUser(row) : null;
}

async function findRowByIdentifier(raw: string): Promise<UserRow | null> {
  let id: Identifier;
  try {
    id = parseIdentifier(raw);
  } catch {
    return null;
  }
  const column = id.kind === "email" ? "email" : "student_number";
  return queryOne<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE ${column} = $1`, [id.value]);
}

/** Mencari pengguna dari isi kolom "Email / NIM". */
export async function findUserByIdentifier(identifier: string): Promise<User | null> {
  const row = await findRowByIdentifier(identifier);
  return row ? toUser(row) : null;
}

export interface ListUsersOptions {
  academicLevel?: string;
  status?: UserStatus;
  search?: string; // nama, email, atau NIM
  limit?: number; // default 50, maks 200
  offset?: number;
}

export async function listUsers(
  options: ListUsersOptions = {}
): Promise<{ users: User[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (options.academicLevel) {
    params.push(options.academicLevel);
    where.push(`academic_level = $${params.length}`);
  }
  if (options.status) {
    params.push(options.status);
    where.push(`status = $${params.length}`);
  }
  if (options.search?.trim()) {
    params.push(`%${options.search.trim()}%`);
    const p = `$${params.length}`;
    where.push(`(full_name ILIKE ${p} OR email ILIKE ${p} OR student_number ILIKE ${p})`);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(200, Math.max(1, Math.floor(options.limit ?? 50)));
  const offset = Math.max(0, Math.floor(options.offset ?? 0));

  const [rows, countRow] = await Promise.all([
    query<UserRow>(
      `SELECT ${USER_COLUMNS} FROM users ${whereSql}
       ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params
    ),
    queryOne<{ total: string | number }>(`SELECT COUNT(*) AS total FROM users ${whereSql}`, params),
  ]);

  return { users: rows.map(toUser), total: Number(countRow?.total ?? 0) };
}

/* ═════════════════════════ Auth ═════════════════════════ */

/**
 * Login dengan "NIM / Email" + kata sandi.
 * Status "dinonaktifkan" hanya diberitahukan jika kata sandi BENAR,
 * agar orang lain tidak bisa menebak email/NIM mana yang terdaftar.
 */
export async function authenticateUser(identifier: string, password: string): Promise<AuthResult> {
  const row = await findRowByIdentifier(identifier);
  if (!row || !(await verifyPassword(password ?? "", row.password_hash))) {
    return { ok: false, reason: "invalid_credentials" };
  }
  if (row.status === "disabled") return { ok: false, reason: "disabled" };

  const updated = await queryOne<UserRow>(
    `UPDATE users SET last_login_at = now() WHERE id = $1 RETURNING ${USER_COLUMNS}`,
    [row.id]
  );
  return { ok: true, user: toUser(updated!) };
}

/* ═════════════════════════ Update ═════════════════════════ */

export async function updateUserProfile(id: string, input: UpdateUserInput): Promise<User | null> {
  const current = await queryOne<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  if (!current) return null;

  const fullName = input.fullName !== undefined ? input.fullName.trim() : current.full_name;
  const academicLevel = input.academicLevel ?? current.academic_level;

  let email = current.email;
  if (input.email !== undefined) {
    if (!input.email?.trim()) email = null;
    else {
      const parsed = parseIdentifier(input.email);
      if (parsed.kind !== "email") throw new ValidationError("Format email tidak valid.");
      email = parsed.value;
    }
  }

  let studentNumber = current.student_number;
  if (input.studentNumber !== undefined) {
    if (!input.studentNumber?.trim()) studentNumber = null;
    else {
      const parsed = parseIdentifier(input.studentNumber);
      if (parsed.kind !== "nim") throw new ValidationError("Format NIM tidak valid.");
      studentNumber = parsed.value;
    }
  }

  if (!fullName) throw new ValidationError("Nama lengkap wajib diisi.");
  assertValidAcademicLevel(academicLevel);
  if (!email && !studentNumber) {
    throw new ValidationError("Akun harus punya email atau NIM untuk login.");
  }

  try {
    const row = await queryOne<UserRow>(
      `UPDATE users
          SET full_name = $2, academic_level = $3, email = $4, student_number = $5,
              updated_at = now()
        WHERE id = $1
        RETURNING ${USER_COLUMNS}`,
      [id, fullName, academicLevel, email, studentNumber]
    );
    return row ? toUser(row) : null;
  } catch (err) {
    mapUniqueViolation(err);
  }
}

/** Mengganti kata sandi; false jika pengguna tidak ada atau kata sandi lama salah. */
export async function changeUserPassword(
  id: string,
  oldPassword: string,
  newPassword: string
): Promise<boolean> {
  const row = await queryOne<{ password_hash: string }>(
    "SELECT password_hash FROM users WHERE id = $1",
    [id]
  );
  if (!row || !(await verifyPassword(oldPassword ?? "", row.password_hash))) return false;
  assertPasswordStrength(newPassword);

  await query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1", [
    id,
    await hashPassword(newPassword),
  ]);
  return true;
}

/** Menonaktifkan / mengaktifkan kembali akun (untuk admin). */
export async function setUserDisabled(id: string, disabled: boolean): Promise<User | null> {
  const row = await queryOne<UserRow>(
    `UPDATE users SET status = $2, updated_at = now() WHERE id = $1 RETURNING ${USER_COLUMNS}`,
    [id, disabled ? "disabled" : "active"]
  );
  return row ? toUser(row) : null;
}

/* ═════════════════════════ Delete ═════════════════════════ */

/** Menghapus akun beserta datanya (hak penghapusan data pribadi, UU PDP). */
export async function deleteUser(id: string): Promise<boolean> {
  const rows = await query("DELETE FROM users WHERE id = $1 RETURNING id", [id]);
  return rows.length > 0;
}
