import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import assessmentRoutes from "./routes/assessment.routes";
import adminRoutes from "./routes/admin.routes";
import authRoutes from "./routes/auth.routes";
import { setupDatabase } from "./db";

dotenv.config();

if (!process.env.ADMIN_PASS?.trim()) {
  throw new Error("ADMIN_PASS wajib diisi sebelum backend dijalankan.");
}

if (!process.env.AUTH_TOKEN_SECRET || process.env.AUTH_TOKEN_SECRET.length < 32) {
  throw new Error(
    "AUTH_TOKEN_SECRET wajib diisi dengan minimal 32 karakter untuk autentikasi pengguna."
  );
}

const app = express();
const PORT = Number(process.env.PORT) || 4000;

// Boleh lebih dari satu origin, dipisah koma.
const ALLOWED_ORIGINS = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const trustProxyValue =
  process.env.TRUST_PROXY?.trim() ||
  (process.env.NODE_ENV === "production" ? "1" : "false");
const trustProxy =
  trustProxyValue === "true"
    ? true
    : trustProxyValue === "false"
      ? false
      : /^\d+$/.test(trustProxyValue)
        ? Number(trustProxyValue)
        : trustProxyValue;

app.set("trust proxy", trustProxy);
app.use((req, res, next) => {
  const origin = req.get("Origin");
  if (
    STATE_CHANGING_METHODS.has(req.method) &&
    origin &&
    !ALLOWED_ORIGINS.includes(origin)
  ) {
    console.warn(
      `[origin] ditolak: "${origin}" (diizinkan: "${ALLOWED_ORIGINS.join(", ")}")`
    );
    res.status(403).json({
      success: false,
      message: "Origin tidak diizinkan.",
    });
    return;
  }
  next();
});
app.use(
  cors({
    origin: ALLOWED_ORIGINS,
    credentials: true,
  })
);
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "ai-ethic-meter-backend" });
});

app.use("/api", assessmentRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);

setupDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Backend running at http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("[db] Gagal menyiapkan database:", err);
    process.exit(1);
  });