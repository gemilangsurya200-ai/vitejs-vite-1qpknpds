import { query } from "./database";
import { seedDefaultQuestions } from "./questions.repo";

/**
 * Migrasi skema database.
 *
 * Setiap migrasi punya id unik dan daftar perintah SQL. Migrasi yang sudah
 * dijalankan dicatat di tabel schema_migrations sehingga tidak diulang.
 * Untuk mengubah skema nanti: JANGAN edit migrasi lama, tambahkan migrasi baru di akhir array.
 *
 * Perintah ditulis satu per satu (bukan satu string panjang) karena driver HTTP Neon
 * hanya menerima satu perintah per query.
 */
interface Migration {
  id: string;
  statements: string[];
  run?: () => Promise<void>;
}

export const MIGRATIONS: Migration[] = [
  {
    id: "001_init",
    statements: [
      /* ───── Pengguna (mahasiswa) ─────
         Sesuai form daftar: nama lengkap, Email / NIM, jenjang akademik, kata sandi.
         Pengguna mendaftar dengan email ATAU NIM, jadi salah satunya boleh kosong,
         tetapi tidak boleh dua-duanya kosong. */
      `CREATE TABLE IF NOT EXISTS users (
         id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
         full_name       TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
         email           TEXT CHECK (email IS NULL OR email = lower(email)),
         student_number  TEXT,                       -- NIM
         academic_level  TEXT NOT NULL CHECK (length(trim(academic_level)) > 0),
         password_hash   TEXT NOT NULL,
         status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
         last_login_at   TIMESTAMPTZ,
         created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
         updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
         CONSTRAINT users_email_or_nim CHECK (email IS NOT NULL OR student_number IS NOT NULL)
       )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (email) WHERE email IS NOT NULL`,
      `CREATE UNIQUE INDEX IF NOT EXISTS users_student_number_key
         ON users (student_number) WHERE student_number IS NOT NULL`,
      `CREATE INDEX IF NOT EXISTS users_academic_level_idx ON users (academic_level)`,

      /* ───── Admin ───── */
      `CREATE TABLE IF NOT EXISTS admins (
         id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
         username      TEXT NOT NULL CHECK (username ~ '^[a-z0-9_.-]{3,32}$'),
         full_name     TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
         email         TEXT CHECK (email IS NULL OR email = lower(email)),
         password_hash TEXT NOT NULL,
         is_active     BOOLEAN NOT NULL DEFAULT true,
         last_login_at TIMESTAMPTZ,
         created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
         updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
       )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS admins_username_key ON admins (username)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS admins_email_key ON admins (email) WHERE email IS NOT NULL`,
    ],
  },
  {
    id: "002_rate_limits",
    statements: [
      `CREATE TABLE IF NOT EXISTS rate_limits (
         key          TEXT PRIMARY KEY,
         window_start TIMESTAMPTZ NOT NULL,
         count        INTEGER NOT NULL CHECK (count >= 0)
       )`,
      `CREATE INDEX IF NOT EXISTS rate_limits_window_start_idx
         ON rate_limits (window_start)`,
    ],
  },
  {
    id: "003_assessments_and_questions",
    statements: [
      `CREATE TABLE IF NOT EXISTS questions (
         id            TEXT PRIMARY KEY,
         dimension_id  TEXT NOT NULL,
         dimension_en  TEXT NOT NULL,
         prompt_id     TEXT NOT NULL,
         prompt_en     TEXT NOT NULL,
         weight        INTEGER NOT NULL CHECK (weight BETWEEN 1 AND 5)
       )`,
      `CREATE TABLE IF NOT EXISTS assessment_submissions (
         id                TEXT PRIMARY KEY,
         user_id           UUID REFERENCES users(id) ON DELETE SET NULL,
         lang              TEXT NOT NULL CHECK (lang IN ('id', 'en')),
         answers           JSONB NOT NULL,
         dimension_scores  JSONB NOT NULL,
         persona           TEXT NOT NULL,
         dominant_weakness TEXT NOT NULL,
         created_at        TIMESTAMPTZ NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS assessment_submissions_user_created_idx
         ON assessment_submissions (user_id, created_at DESC)`,
      `CREATE TABLE IF NOT EXISTS legacy_imports (
         source      TEXT PRIMARY KEY,
         imported_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`,
    ],
  },
  {
    id: "004_seed_default_questions",
    statements: [],
    run: seedDefaultQuestions,
  },
];

/** Id migrasi dari versi rancangan awal (dengan tanggal lahir dll.) yang sudah tidak dipakai. */
const OBSOLETE_MIGRATION_IDS = ["001_users_admins", "002_remove_guardian_consent"];

/** Menjalankan semua migrasi yang belum pernah dijalankan. Aman dipanggil berulang kali. */
export async function runMigrations(log: (msg: string) => void = console.log): Promise<string[]> {
  await query(`CREATE TABLE IF NOT EXISTS schema_migrations (
                 id         TEXT PRIMARY KEY,
                 applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
               )`);

  const applied = new Set(
    (await query<{ id: string }>("SELECT id FROM schema_migrations")).map((r) => r.id)
  );

  if (OBSOLETE_MIGRATION_IDS.some((id) => applied.has(id))) {
    throw new Error(
      "Database ini dibuat dengan rancangan lama (ada kolom tanggal lahir, dll.). " +
        "Hapus tabel lama dulu lewat SQL Editor di dashboard Neon:\n" +
        "  DROP TABLE IF EXISTS guardian_consent_tokens, users, admins, schema_migrations;\n" +
        "lalu jalankan lagi: npm run db:init"
    );
  }

  const newlyApplied: string[] = [];
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    for (const statement of migration.statements) {
      await query(statement);
    }
    await migration.run?.();
    await query(
      "INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT (id) DO NOTHING",
      [migration.id]
    );
    newlyApplied.push(migration.id);
    log(`[db] Migrasi dijalankan: ${migration.id}`);
  }
  return newlyApplied;
}
