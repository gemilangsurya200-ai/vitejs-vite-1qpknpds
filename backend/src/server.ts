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
  "1";
const trustProxy =
  trustProxyValue === "true"
    ? true
    : trustProxyValue === "false"
      ? false
      : /^\d+$/.test(trustProxyValue)
        ? Number(trustProxyValue)
        : trustProxyValue;

app.set("trust proxy", trustProxy);
function isAllowedOrigin(req: express.Request, origin: string): boolean {
  if (ALLOWED_ORIGINS.includes(origin)) return true;

  let originHost: string;
  try {
    const parsedOrigin = new URL(origin);
    if (
      !["http:", "https:"].includes(parsedOrigin.protocol) ||
      parsedOrigin.protocol !== `${req.protocol}:` ||
      parsedOrigin.username ||
      parsedOrigin.password ||
      parsedOrigin.pathname !== "/" ||
      parsedOrigin.search ||
      parsedOrigin.hash
    ) {
      return false;
    }
    originHost = parsedOrigin.host;
  } catch {
    return false;
  }

  const normalizeHost = (value: string): string | null => {
    const candidate = value.trim();
    if (!candidate || /[\\/?#@\s]/.test(candidate)) return null;
    try {
      const parsedHost = new URL(`http://${candidate}`);
      if (
        parsedHost.username ||
        parsedHost.password ||
        parsedHost.pathname !== "/" ||
        parsedHost.search ||
        parsedHost.hash
      ) {
        return null;
      }
      return parsedHost.host;
    } catch {
      return null;
    }
  };
  const hostHeaders = [
    req.get("host"),
    req.get("x-forwarded-host")?.split(",")[0],
  ].filter((value): value is string => Boolean(value));

  return hostHeaders.some((host) => normalizeHost(host) === originHost);
}

app.use((req, res, next) => {
  const origin = req.get("Origin");
  if (
    STATE_CHANGING_METHODS.has(req.method) &&
    origin &&
    !isAllowedOrigin(req, origin)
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
  cors((req, callback) => {
    const origin = req.get("Origin");
    callback(null, {
      origin: origin && isAllowedOrigin(req, origin) ? origin : false,
      credentials: true,
    });
  })
);
app.use(express.json());

app.use(async (_req, res, next) => {
  try {
    await setupDatabase();
    next();
  } catch (error) {
    console.error("[db] Gagal menyiapkan database:", error);
    res.status(503).json({
      success: false,
      message: "Database belum siap. Coba lagi nanti.",
    });
  }
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "ai-ethic-meter-backend" });
});

app.use("/api", assessmentRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);

export default app;

if (!process.env.VERCEL) {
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
}