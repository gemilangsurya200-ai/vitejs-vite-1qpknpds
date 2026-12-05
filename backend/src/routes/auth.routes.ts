import { Router } from "express";
import { endSession, startSession } from "../auth/session";
import { authenticateUser, createUser } from "../db";
import { HttpError, asyncHandler } from "../http";
import { requireUser } from "../middleware/auth";
import {
  clearLoginFailures,
  loginBlockedFor,
  recordLoginFailure,
  registerAttempt,
} from "../middleware/rateLimit";

/**
 * Akun mahasiswa — dipasang di /api/auth
 *
 *   POST /api/auth/register   daftar akun baru, langsung login (cookie sesi)
 *   POST /api/auth/login      login dengan NIM/email + kata sandi
 *   POST /api/auth/logout     keluar (hapus cookie sesi)
 *   GET  /api/auth/me         data mahasiswa yang sedang login
 */
const router = Router();

// POST /api/auth/register  { fullName, identifier, academicLevel, password }
router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const waitSeconds = registerAttempt(req.ip);
    if (waitSeconds > 0) {
      throw new HttpError(
        429,
        "TOO_MANY_ATTEMPTS",
        `Terlalu banyak pendaftaran dari jaringan ini. Coba lagi dalam ${Math.ceil(waitSeconds / 60)} menit.`
      );
    }

    const { fullName, identifier, academicLevel, password } = req.body ?? {};
    const user = await createUser({ fullName, identifier, academicLevel, password });
    startSession(res, "user", user.id, false);
    res.status(201).json({ success: true, user });
  })
);

// POST /api/auth/login  { identifier, password, remember? }
router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { identifier, password, remember } = req.body ?? {};
    if (typeof identifier !== "string" || !identifier.trim() || typeof password !== "string" || !password) {
      throw new HttpError(400, "VALIDATION", "Masukkan NIM/email dan kata sandi.");
    }

    const waitSeconds = loginBlockedFor(req.ip, identifier);
    if (waitSeconds > 0) {
      throw new HttpError(
        429,
        "TOO_MANY_ATTEMPTS",
        `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(waitSeconds / 60)} menit.`
      );
    }

    const result = await authenticateUser(identifier, password);
    if ("reason" in result) {
      if (result.reason === "disabled") {
        throw new HttpError(403, "ACCOUNT_DISABLED", "Akun Anda dinonaktifkan. Hubungi admin.");
      }
      recordLoginFailure(req.ip, identifier);
      throw new HttpError(401, "INVALID_CREDENTIALS", "NIM/email atau kata sandi salah.");
    }

    clearLoginFailures(req.ip, identifier);
    startSession(res, "user", result.user.id, remember === true);
    res.json({ success: true, user: result.user });
  })
);

// POST /api/auth/logout
router.post("/logout", (_req, res) => {
  endSession(res, "user");
  res.json({ success: true });
});

// GET /api/auth/me
router.get("/me", requireUser, (req, res) => {
  res.json({ success: true, user: req.user });
});

export default router;
