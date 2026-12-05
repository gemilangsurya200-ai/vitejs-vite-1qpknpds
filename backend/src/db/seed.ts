import { countActiveAdmins, createAdmin } from "./admins.repo";
import { ConflictError, MIN_PASSWORD_LENGTH } from "./password";

/**
 * Membuat akun admin pertama jika belum ada admin aktif.
 * Kredensial diambil dari .env (ADMIN_USER, ADMIN_PASS, ADMIN_NAME).
 * Setelah admin pertama ada, nilai di .env tidak dipakai lagi.
 */
export async function seedDefaultAdmin(): Promise<void> {
  if ((await countActiveAdmins()) > 0) return;

  const username = process.env.ADMIN_USER || "admin";
  const password = process.env.ADMIN_PASS;
  const fullName = process.env.ADMIN_NAME || "Administrator";

  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `Belum ada admin. Isi ADMIN_PASS di .env (minimal ${MIN_PASSWORD_LENGTH} karakter) untuk membuat admin pertama.`
    );
  }

  try {
    await createAdmin({ username, password, fullName });
    console.log(`[db] Admin pertama dibuat: username "${username.toLowerCase()}".`);
  } catch (error) {
    if (error instanceof ConflictError && (await countActiveAdmins()) > 0) return;
    throw error;
  }
}
