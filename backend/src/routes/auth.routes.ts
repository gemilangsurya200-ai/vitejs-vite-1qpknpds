import { Router, Request, Response } from "express";
import {
  authenticateUser,
  createUser,
  findUserById,
} from "../db/users.repo";
import { ConflictError, ValidationError } from "../db/password";
import {
  AuthenticatedRequest,
  clearUserSession,
  requireUser,
  setUserSession,
} from "../middleware/auth";
import { createAuthRateLimit } from "../middleware/rateLimit";

const router = Router();
const registerRateLimit = createAuthRateLimit("register");
const loginRateLimit = createAuthRateLimit("login");

function toProfile(user: NonNullable<Awaited<ReturnType<typeof findUserById>>>) {
  return {
    id: user.id,
    email: user.email,
    studentNumber: user.studentNumber,
    academicYear: user.academicLevel,
    fullName: user.fullName,
  };
}

function respondWithAuthError(res: Response, error: unknown): void {
  if (error instanceof ValidationError) {
    res.status(400).json({ success: false, message: error.message });
    return;
  }
  if (error instanceof ConflictError) {
    res.status(409).json({ success: false, message: error.message });
    return;
  }

  console.error("[auth] Kesalahan pada endpoint auth:", error);
  res.status(500).json({
    success: false,
    message: "Terjadi kesalahan saat memproses autentikasi.",
  });
}

router.post("/register", registerRateLimit, async (req: Request, res: Response) => {
  try {
    const user = await createUser({
      fullName: req.body?.fullName,
      identifier: req.body?.identifier,
      academicLevel: req.body?.academicLevel,
      password: req.body?.password,
    });
    setUserSession(res, user.id);
    res.status(201).json({ success: true, data: { user: toProfile(user) } });
  } catch (error) {
    respondWithAuthError(res, error);
  }
});

router.post("/login", loginRateLimit, async (req: Request, res: Response) => {
  const { identifier, password } = req.body || {};
  try {
    const result = await authenticateUser(identifier, password);
    if (!result.ok) {
      return res.status(result.reason === "disabled" ? 403 : 401).json({
        success: false,
        message:
          result.reason === "disabled"
            ? "Akun ini dinonaktifkan."
            : "NIM/email atau kata sandi salah.",
      });
    }

    setUserSession(res, result.user.id);
    return res.json({
      success: true,
      data: { user: toProfile(result.user) },
    });
  } catch (error) {
    respondWithAuthError(res, error);
    return undefined;
  }
});

router.post("/logout", (_req: Request, res: Response) => {
  clearUserSession(res);
  res.json({ success: true, message: "Berhasil keluar." });
});

router.get("/me", requireUser, (req: Request, res: Response) => {
  const user = (req as AuthenticatedRequest).user;
  res.json({ success: true, data: { user: toProfile(user) } });
});

export default router;
