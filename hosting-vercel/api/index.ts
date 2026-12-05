/**
 * Backend AI Ethic Meter sebagai Vercel Function.
 *
 * Di Vercel, frontend (hasil build Vite) dan backend berada di SATU alamat:
 *   https://<nama-proyek>.vercel.app          → tampilan aplikasi
 *   https://<nama-proyek>.vercel.app/api/...  → file ini (Express dari folder backend)
 *
 * vercel.json mengarahkan semua alamat /api/... ke sini.
 * Saat development (StackBlitz / npm run dev), file ini TIDAK dipakai:
 * backend dijalankan langsung dari backend/src/server.ts.
 *
 * Variabel yang wajib diisi di Vercel (Settings → Environment Variables):
 *   DATABASE_URL, JWT_SECRET
 */
import type { IncomingMessage, ServerResponse } from "http";
import { createApp } from "../backend/src/app.js";
import { setupDatabase } from "../backend/src/db/index.js";

const app = createApp();

// Migrasi database dijalankan sekali per "instance" Vercel (saat pertama kali dipanggil),
// lalu dipakai ulang untuk permintaan berikutnya.
let ready: Promise<void> | null = null;

/** Memastikan variabel rahasia sudah diisi di Vercel, dengan pesan yang jelas di log jika belum. */
async function checkEnvironment(): Promise<void> {
  const missing: string[] = [];
  if (!process.env.DATABASE_URL) missing.push("DATABASE_URL");
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    missing.push("JWT_SECRET (minimal 32 karakter)");
  }
  if (missing.length) {
    throw new Error(`Environment Variables belum diisi di Vercel: ${missing.join(", ")}.`);
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!ready) {
    ready = checkEnvironment()
      .then(setupDatabase)
      .catch((err) => {
        ready = null; // coba lagi di permintaan berikutnya
        throw err;
      });
  }

  try {
    await ready;
  } catch (err) {
    console.error("[setup] Backend belum siap:", err instanceof Error ? err.message : err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        success: false,
        code: "SERVER_ERROR",
        message: "Server belum siap. Periksa DATABASE_URL dan JWT_SECRET di pengaturan Vercel.",
      })
    );
    return;
  }

  return (app as unknown as (req: IncomingMessage, res: ServerResponse) => void)(req, res);
}
