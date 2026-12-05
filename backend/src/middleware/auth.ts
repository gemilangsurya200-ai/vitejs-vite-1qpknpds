import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { findUserById, type User } from "../db/users.repo";

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const expectedToken = process.env.ADMIN_TOKEN || "ai-ethic-admin-secret-token";

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized: Missing Bearer token",
    });
  }

  const token = authHeader.replace("Bearer ", "").trim();
  if (token !== expectedToken) {
    return res.status(403).json({
      success: false,
      message: "Forbidden: Invalid admin token",
    });
  }

  next();
}

const SESSION_COOKIE = "aem_session";
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface AuthenticatedRequest extends Request {
  user: User;
}

function cookieOptions() {
  const isProduction = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? ("none" as const) : ("lax" as const),
    path: "/",
  };
}

function sessionSecret(): string {
  const secret = process.env.AUTH_TOKEN_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_TOKEN_SECRET harus diisi dengan minimal 32 karakter.");
  }
  return secret;
}

function sign(payload: string): string {
  return crypto
    .createHmac("sha256", sessionSecret())
    .update(payload)
    .digest("base64url");
}

function readCookie(req: Request, name: string): string | null {
  const cookie = req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie ? cookie.slice(name.length + 1) : null;
}

function getSessionUserId(req: Request): string | null {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;

  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;

  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  if (
    expected.length !== received.length ||
    !crypto.timingSafeEqual(expected, received)
  ) {
    return null;
  }

  const decoded = Buffer.from(payload, "base64url").toString("utf8");
  const separator = decoded.lastIndexOf(".");
  if (separator <= 0) return null;

  const userId = decoded.slice(0, separator);
  const expiresAt = Number(decoded.slice(separator + 1));
  if (!userId || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    return null;
  }
  return userId;
}

export function setUserSession(res: Response, userId: string): void {
  const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;
  const payload = Buffer.from(`${userId}.${expiresAt}`).toString("base64url");
  const token = `${payload}.${sign(payload)}`;
  res.cookie(SESSION_COOKIE, token, {
    ...cookieOptions(),
    maxAge: SESSION_TTL_SECONDS * 1000,
  });
}

export function clearUserSession(res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}

export async function requireUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = getSessionUserId(req);
    if (!userId) {
      clearUserSession(res);
      res.status(401).json({ success: false, message: "Sesi tidak valid." });
      return;
    }

    const user = await findUserById(userId);
    if (!user || user.status !== "active") {
      clearUserSession(res);
      res.status(401).json({ success: false, message: "Sesi tidak valid." });
      return;
    }

    (req as AuthenticatedRequest).user = user;
    next();
  } catch (error) {
    console.error("[auth] Gagal memvalidasi sesi:", error);
    res.status(500).json({
      success: false,
      message: "Gagal memvalidasi sesi pengguna.",
    });
  }
}
