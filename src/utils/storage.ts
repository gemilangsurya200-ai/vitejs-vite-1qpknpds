/**
 * Penyimpanan sesi login di browser.
 *
 * Yang disimpan hanya TOKEN dari backend dan perannya (mahasiswa/admin).
 * Data akun dan hasil asesmen sekarang tersimpan di database, bukan di browser.
 *
 * - "Ingat saya" dicentang  → localStorage (tetap login setelah browser ditutup)
 * - tidak dicentang / admin → sessionStorage (keluar otomatis saat tab ditutup)
 */

export type SessionRole = "user" | "admin";

interface Session {
  token: string;
  role: SessionRole;
}

const KEY = "aem:session";

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

function parse(raw: string | null): Session | null {
  if (!raw) return null;
  const value = safe(() => JSON.parse(raw) as Partial<Session>, null);
  return value && typeof value.token === "string" && (value.role === "user" || value.role === "admin")
    ? { token: value.token, role: value.role }
    : null;
}

export function saveSession(token: string, role: SessionRole, remember: boolean): void {
  clearSession();
  const target = remember ? localStorage : sessionStorage;
  safe(() => target.setItem(KEY, JSON.stringify({ token, role })), undefined);
}

export function getSession(): Session | null {
  return (
    parse(safe(() => sessionStorage.getItem(KEY), null)) ??
    parse(safe(() => localStorage.getItem(KEY), null))
  );
}

export function getToken(): string | null {
  return getSession()?.token ?? null;
}

export function clearSession(): void {
  safe(() => sessionStorage.removeItem(KEY), undefined);
  safe(() => localStorage.removeItem(KEY), undefined);
}

/**
 * Membersihkan data versi lama (sebelum ada database) yang dulu disimpan di browser:
 * akun, riwayat asesmen, dan sesi. Aman dipanggil berkali-kali.
 */
export function removeLegacyLocalData(): void {
  safe(() => {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k === "aem:users" || k.startsWith("aem:history:"))) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
    const old = localStorage.getItem(KEY);
    if (old && !parse(old)) localStorage.removeItem(KEY); // format sesi lama
  }, undefined);
}
