import { Router } from "express";
import { TOKEN_TTL_SECONDS, signToken } from "../auth/token";
import { authenticateUser, createUser } from "../db";
import { HttpError, asyncHandler } from "../http";
import { requireUser } from "../middleware/auth";
import { clearLoginFailures, loginBlockedFor, recordLoginFailure } from "../middleware/rateLimit";

/**
 * Akun mahasiswa — dipasang di /api/auth
 *
 *   POST /api/auth/register   daftar akun baru, langsung login
 *   POST /api/auth/login      login dengan NIM/email + kata sandi
 *   GET  /api/auth/me         data mahasiswa yang sedang login
 */
const router = Router();

// POST /api/auth/register  { fullName, identifier, academicLevel, password }
router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const { fullName, identifier, academicLevel, password } = req.body ?? {};
    const user = await createUser({ fullName, identifier, academicLevel, password });
    const token = signToken(user.id, "user", TOKEN_TTL_SECONDS.short);
    res.status(201).json({ success: true, user, token });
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
    if (!result.ok) {
      if (result.reason === "disabled") {
        throw new HttpError(403, "ACCOUNT_DISABLED", "Akun Anda dinonaktifkan. Hubungi admin.");
      }
      recordLoginFailure(req.ip, identifier);
      throw new HttpError(401, "INVALID_CREDENTIALS", "NIM/email atau kata sandi salah.");
    }

    clearLoginFailures(req.ip, identifier);
    const ttl = remember === true ? TOKEN_TTL_SECONDS.long : TOKEN_TTL_SECONDS.short;
    res.json({ success: true, user: result.user, token: signToken(result.user.id, "user", ttl) });
  })
);

// GET /api/auth/me
router.get("/me", requireUser, (req, res) => {
  res.json({ success: true, user: req.user });
});

export default router;
