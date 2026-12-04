import dotenv from "dotenv";
dotenv.config();

import { listAdmins, listUsers, setupDatabase } from "../db";

/** `npm run db:init` — membuat tabel di Neon (migrasi) dan admin pertama. */
async function main() {
  await setupDatabase();
  const admins = await listAdmins();
  const { total } = await listUsers({ limit: 1 });
  console.log(`[db] Database siap. Admin: ${admins.length}, Pengguna: ${total}`);
}

main().catch((err) => {
  console.error("[db] Gagal inisialisasi:", err instanceof Error ? err.message : err);
  process.exit(1);
});
