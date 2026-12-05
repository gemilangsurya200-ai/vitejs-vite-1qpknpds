import { Router } from "express";
import { endSession, startSession } from "../auth/session";
import {
  authenticateAdmin,
  deleteUser,
  listLatestAssessmentPerStudent,
  listUsers,
  setUserDisabled,
  type UserStatus,
} from "../db";
import { HttpError, asyncHandler } from "../http";
import { requireAdmin } from "../middleware/auth";
import { clearLoginFailures, loginBlockedFor, recordLoginFailure } from "../middleware/rateLimit";

/**
 * Dosen / Admin — dipasang di /api/admin
 *
 *   POST   /api/admin/login        login admin (username + kata sandi dari tabel admins)
 *   POST   /api/admin/logout       keluar (hapus cookie sesi admin)
 *   GET    /api/admin/me           data admin yang sedang login
 *   GET    /api/admin/students     asesmen terakhir setiap mahasiswa (untuk dashboard)
 *   GET    /api/admin/users        daftar akun mahasiswa (?search=&status=&limit=&offset=)
 *   PATCH  /api/admin/users/:id    { disabled: true|false } nonaktifkan / aktifkan akun
 *   DELETE /api/admin/users/:id    hapus akun beserta semua hasil asesmennya
 */
const router = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// POST /api/admin/login  { username, password }
router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== "string" || !username.trim() || typeof password !== "string" || !password) {
      throw new HttpError(400, "VALIDATION", "Masukkan username dan kata sandi admin.");
    }

    const key = `admin:${username}`;
    const waitSeconds = loginBlockedFor(req.ip, key);
    if (waitSeconds > 0) {
      throw new HttpError(
        429,
        "TOO_MANY_ATTEMPTS",
        `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(waitSeconds / 60)} menit.`
      );
    }

    const admin = await authenticateAdmin(username, password);
    if (!admin) {
      recordLoginFailure(req.ip, key);
      throw new HttpError(401, "INVALID_CREDENTIALS", "Username atau kata sandi admin salah.");
    }

    clearLoginFailures(req.ip, key);
    startSession(res, "admin", admin.id);
    res.json({ success: true, admin });
  })
);

// POST /api/admin/logout
router.post("/logout", (_req, res) => {
  endSession(res, "admin");
  res.json({ success: true });
});

// Semua route di bawah ini wajib login admin
router.use(requireAdmin);

// GET /api/admin/me
router.get("/me", (req, res) => {
  res.json({ success: true, admin: req.admin });
});

// GET /api/admin/students
router.get(
  "/students",
  asyncHandler(async (_req, res) => {
    res.json({ success: true, records: await listLatestAssessmentPerStudent() });
  })
);

// GET /api/admin/users?search=&status=&limit=&offset=
router.get(
  "/users",
  asyncHandler(async (req, res) => {
    const status = req.query.status === "active" || req.query.status === "disabled"
      ? (req.query.status as UserStatus)
      : undefined;
    const result = await listUsers({
      search: typeof req.query.search === "string" ? req.query.search : undefined,
      status,
      limit: Number(req.query.limit) || undefined,
      offset: Number(req.query.offset) || undefined,
    });
    res.json({ success: true, ...result });
  })
);

// PATCH /api/admin/users/:id  { disabled: boolean }
router.patch(
  "/users/:id",
  asyncHandler(async (req, res) => {
    if (!UUID_RE.test(req.params.id)) throw new HttpError(404, "NOT_FOUND", "Pengguna tidak ditemukan.");
    if (typeof req.body?.disabled !== "boolean") {
      throw new HttpError(400, "VALIDATION", "Kirim { disabled: true } atau { disabled: false }.");
    }
    const user = await setUserDisabled(req.params.id, req.body.disabled);
    if (!user) throw new HttpError(404, "NOT_FOUND", "Pengguna tidak ditemukan.");
    res.json({ success: true, user });
  })
);

// DELETE /api/admin/users/:id
router.delete(
  "/users/:id",
  asyncHandler(async (req, res) => {
    if (!UUID_RE.test(req.params.id) || !(await deleteUser(req.params.id))) {
      throw new HttpError(404, "NOT_FOUND", "Pengguna tidak ditemukan.");
    }
    res.json({ success: true });
  })
);

export default router;
