import cors from "cors";
import express from "express";
import { errorHandler, sendError } from "./http";
import adminRoutes from "./routes/admin.routes";
import assessmentRoutes from "./routes/assessment.routes";
import authRoutes from "./routes/auth.routes";

/**
 * Aplikasi Express (tanpa menyalakan server), dipisah dari server.ts
 * supaya mudah diuji.
 */
export function createApp() {
  const app = express();

  // Alamat frontend yang boleh memanggil API. Bisa lebih dari satu, pisahkan dengan koma:
  // CORS_ORIGIN=http://localhost:5173,https://ai-ethic-meter.vercel.app
  const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  // Perlu di belakang hosting (Vercel, Render, dll.) agar req.ip berisi IP asli pengguna
  app.set("trust proxy", 1);

  /**
   * Perlindungan CSRF (cek Origin).
   * Karena sesi memakai cookie, browser mengirim cookie itu otomatis. Permintaan yang
   * MENGUBAH data (POST/PUT/PATCH/DELETE) hanya diterima dari:
   *  - halaman di alamat yang sama dengan API (mis. satu domain Vercel, atau StackBlitz
   *    lewat proxy Vite), atau
   *  - alamat yang terdaftar di CORS_ORIGIN.
   * Situs lain yang mencoba mengirim permintaan atas nama pengguna akan ditolak.
   */
  app.use((req, res, next) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
    const origin = req.get("origin");
    if (!origin) return next(); // bukan dari browser (mis. curl / tes server)

    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = null;
    }
    const requestHost = (req.get("x-forwarded-host") ?? req.get("host") ?? "").split(",")[0].trim();
    const sameOrigin = originHost !== null && originHost === requestHost;

    if (sameOrigin || allowedOrigins.includes(origin.replace(/\/+$/, ""))) return next();

    console.warn(`[origin] Permintaan ditolak dari "${origin}".`);
    return sendError(res, 403, "FORBIDDEN", "Permintaan dari alamat ini tidak diizinkan.");
  });

  // credentials: true → izinkan cookie sesi dikirim dari alamat di CORS_ORIGIN
  app.use(cors({ origin: allowedOrigins, credentials: true }));
  app.use(express.json({ limit: "100kb" }));

  // Halaman depan backend: backend hanya berisi API, tampilan aplikasinya ada di frontend
  app.get("/", (_req, res) => {
    res
      .type("text/plain")
      .send(
        "AI Ethic Meter API berjalan.\n\n" +
          "Ini server backend (hanya API), bukan tampilan aplikasi.\n" +
          "Buka frontend di port 5173 (npm run dev) untuk memakai aplikasinya.\n" +
          "Cek status API: /api/health"
      );
  });

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "ai-ethic-meter-backend" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/assessments", assessmentRoutes);
  app.use("/api/admin", adminRoutes);

  app.use("/api", (_req, res) => {
    sendError(res, 404, "NOT_FOUND", "Endpoint tidak ditemukan.");
  });
  app.use(errorHandler);

  return app;
}
