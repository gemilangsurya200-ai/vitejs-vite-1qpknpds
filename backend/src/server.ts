import dotenv from "dotenv";
dotenv.config();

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
