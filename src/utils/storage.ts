/**
 * Penyimpanan di browser.
 *
 * Sejak login memakai cookie httpOnly dari backend, frontend TIDAK menyimpan
 * token, data akun, maupun hasil asesmen di browser. Semuanya ada di database.
 *
 * Yang tersisa di file ini hanya pembersihan data versi lama yang dulu
 * disimpan di localStorage/sessionStorage.
 */

const LEGACY_KEYS = ["aem:session", "aem:users"];
const LEGACY_PREFIXES = ["aem:history:"];

function safe(fn: () => void): void {
  try {
    fn();
  } catch {
    // penyimpanan browser tidak tersedia (mis. mode privat ketat): abaikan
  }
}

/**
 * Menghapus data versi lama dari browser: akun & riwayat asesmen (sebelum ada
 * database) dan token login lama (sebelum memakai cookie). Aman dipanggil berkali-kali.
 */
export function removeLegacyLocalData(): void {
  for (const store of [() => localStorage, () => sessionStorage]) {
    safe(() => {
      const target = store();
      const keys: string[] = [];
      for (let i = 0; i < target.length; i++) {
        const key = target.key(i);
        if (key && (LEGACY_KEYS.includes(key) || LEGACY_PREFIXES.some((p) => key.startsWith(p)))) {
          keys.push(key);
        }
      }
      keys.forEach((key) => target.removeItem(key));
    });
  }
}
