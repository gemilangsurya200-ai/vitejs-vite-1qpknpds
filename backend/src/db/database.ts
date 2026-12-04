import { neon } from "@neondatabase/serverless";

/**
 * Koneksi PostgreSQL ke Neon lewat driver HTTP (@neondatabase/serverless).
 *
 * Driver HTTP dipilih karena berjalan di laptop, server hosting, maupun
 * StackBlitz (yang tidak mengizinkan koneksi TCP biasa ke database).
 *
 * Connection string diambil dari DATABASE_URL di file .env.
 */

export type Row = Record<string, unknown>;
export type QueryFn = (text: string, params?: unknown[]) => Promise<Row[]>;

let queryFn: QueryFn | null = null;

function getQueryFn(): QueryFn {
  if (queryFn) return queryFn;

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL belum diisi. Salin connection string dari dashboard Neon ke file backend/.env."
    );
  }

  const sql = neon(url);
  queryFn = (text, params = []) => sql.query(text, params) as Promise<Row[]>;
  return queryFn;
}

/** Menjalankan satu query SQL dengan parameter $1, $2, ... dan mengembalikan baris hasilnya. */
export function query<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  return getQueryFn()(text, params) as Promise<T[]>;
}

/** Seperti query(), tetapi hanya mengembalikan baris pertama (atau null). */
export async function queryOne<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/**
 * Hanya untuk pengujian: mengganti driver Neon dengan fungsi query lain
 * (misalnya PostgreSQL lokal). Jangan dipakai di kode aplikasi.
 */
export function setQueryFunctionForTesting(fn: QueryFn | null): void {
  queryFn = fn;
}

/** Kode error PostgreSQL untuk pelanggaran UNIQUE. */
export const PG_UNIQUE_VIOLATION = "23505";

export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  const e = err as { code?: string; constraint?: string } | null;
  return !!e && e.code === PG_UNIQUE_VIOLATION && (!constraint || e.constraint === constraint);
}
