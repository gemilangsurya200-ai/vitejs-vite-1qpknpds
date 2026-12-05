import type { CookieOptions, Request, Response } from "express";
import { TOKEN_TTL_SECONDS, signToken, verifyToken, type Role, type TokenPayload } from "./token";

/**
 * Sesi login lewat COOKIE httpOnly.
 *
 * Setelah login, backend menyimpan token bertanda tangan di cookie. Browser
 * otomatis mengirim cookie itu di setiap permintaan ke /api, dan JavaScript di
 * halaman TIDAK bisa membacanya (httpOnly), sehingga tidak bisa dicuri lewat XSS.
 *
 * Mahasiswa dan admin memakai cookie terpisah:
 *   aem_session → mahasiswa
 *   aem_admin   → dosen / admin
 */

const COOKIE_NAME: Record<Role, string> = {
  user: "aem_session",
  admin: "aem_admin",
};

/**
 * SameSite:
 *  - "lax" (bawaan): frontend dan backend di domain yang SAMA (mis. satu proyek Vercel,
 *    atau StackBlitz lewat proxy Vite). Paling aman dan didukung semua browser.
 *  - "none": hanya jika frontend dan backend di domain BERBEDA. Wajib HTTPS, dan
 *    sebagian browser (mis. Safari) bisa memblokir cookie lintas domain.
 */
function sameSite(): "lax" | "none" | "strict" {
  const value = (process.env.COOKIE_SAMESITE || "lax").toLowerCase();
  return value === "none" || value === "strict" ? value : "lax";
}

function baseOptions(): CookieOptions {
  const site = sameSite();
  const secure =
    site === "none" ||
    process.env.COOKIE_SECURE === "true" ||
    (process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false");
  return { httpOnly: true, secure, sameSite: site, path: "/" };
}

/**
 * Membuat sesi baru.
 * - persistent = true  → cookie bertahan walau browser ditutup ("Ingat saya", 30 hari)
 * - persistent = false → cookie sesi: hilang saat browser ditutup (token tetap kedaluwarsa
 *   setelah 12 jam untuk mahasiswa / 8 jam untuk admin)
 */
export function startSession(res: Response, role: Role, subjectId: string, persistent = false): void {
  const ttl =
    role === "admin"
      ? TOKEN_TTL_SECONDS.admin
      : persistent
        ? TOKEN_TTL_SECONDS.long
        : TOKEN_TTL_SECONDS.short;

  res.cookie(COOKIE_NAME[role], signToken(subjectId, role, ttl), {
    ...baseOptions(),
    ...(persistent && role === "user" ? { maxAge: ttl * 1000 } : {}),
  });

  // Satu browser hanya login sebagai SATU peran: login mahasiswa mengakhiri sesi admin, dan sebaliknya
  endSession(res, role === "user" ? "admin" : "user");
}

export function endSession(res: Response, role: Role): void {
  res.clearCookie(COOKIE_NAME[role], baseOptions());
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Membaca & memeriksa cookie sesi. Null jika tidak ada, palsu, atau kedaluwarsa. */
export function readSession(req: Request, role: Role): TokenPayload | null {
  const token = readCookie(req, COOKIE_NAME[role]);
  if (!token) return null;
  const payload = verifyToken(token);
  return payload && payload.role === role ? payload : null;
}
