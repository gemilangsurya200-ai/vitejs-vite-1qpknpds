/**
 * Pembatas percobaan login sederhana (disimpan di memori server).
 *
 * Mencegah orang menebak password berkali-kali: setelah terlalu banyak
 * percobaan GAGAL untuk akun yang sama dari alamat IP yang sama, percobaan
 * berikutnya ditolak sampai jendela waktunya lewat. Login yang berhasil
 * menghapus hitungannya.
 *
 * Catatan: hitungan hilang saat server restart, dan tidak dibagi antar server.
 * Untuk satu server backend itu sudah cukup.
 */

const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000; // 15 menit

const failures = new Map<string, { count: number; resetAt: number }>();

const keyOf = (ip: string | undefined, identifier: string) =>
  `${ip ?? "unknown"}|${String(identifier ?? "").trim().toLowerCase()}`;

/** Berapa detik lagi sampai boleh mencoba; 0 jika boleh sekarang. */
export function loginBlockedFor(ip: string | undefined, identifier: string): number {
  const entry = failures.get(keyOf(ip, identifier));
  if (!entry) return 0;
  if (Date.now() >= entry.resetAt) {
    failures.delete(keyOf(ip, identifier));
    return 0;
  }
  return entry.count >= MAX_FAILURES ? Math.ceil((entry.resetAt - Date.now()) / 1000) : 0;
}

export function recordLoginFailure(ip: string | undefined, identifier: string): void {
  const key = keyOf(ip, identifier);
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || now >= entry.resetAt) {
    failures.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
  // bersih-bersih sesekali agar memori tidak terus bertambah
  if (failures.size > 10_000) {
    for (const [k, v] of failures) if (now >= v.resetAt) failures.delete(k);
  }
}

export function clearLoginFailures(ip: string | undefined, identifier: string): void {
  failures.delete(keyOf(ip, identifier));
}
