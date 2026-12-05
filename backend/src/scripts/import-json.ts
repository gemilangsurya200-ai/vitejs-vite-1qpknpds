import dotenv from "dotenv";
import fs from "fs";
import path from "path";
dotenv.config();

import { setupDatabase } from "../db";
import { importLegacyJson } from "../db/legacy-import";

async function main() {
  const legacyFile = path.resolve(__dirname, "../../data/db.json");
  if (!fs.existsSync(legacyFile)) {
    console.log("[db] File backend/data/db.json tidak ditemukan; tidak ada yang diimpor.");
    return;
  }

  await setupDatabase();
  const data: unknown = JSON.parse(fs.readFileSync(legacyFile, "utf8"));
  const result = await importLegacyJson(data);
  if (!result.imported) {
    console.log("[db] Impor backend/data/db.json sudah pernah dilakukan; dilewati.");
    return;
  }
  console.log(
    `[db] Impor selesai: ${result.questions} pertanyaan, ${result.submissions} submission.`
  );
}

main().catch((error: unknown) => {
  console.error("[db] Gagal mengimpor JSON lama:", error);
  process.exit(1);
});
