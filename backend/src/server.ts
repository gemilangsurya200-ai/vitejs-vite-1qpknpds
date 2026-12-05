import path from "path";
import dotenv from "dotenv";
// Baca backend/.env, lalu .env di folder paling luar (tempat rahasia di StackBlitz)
dotenv.config({ path: [path.resolve(process.cwd(), ".env"), path.resolve(process.cwd(), "../.env")] });

import { createApp } from "./app";
import { setupDatabase } from "./db";

const PORT = Number(process.env.PORT) || 4000;

setupDatabase()
  .then(() => {
    createApp().listen(PORT, () => {
      console.log(`Backend running at http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("[db] Gagal menyiapkan database:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
