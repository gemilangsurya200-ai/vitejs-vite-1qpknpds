import type { NextFunction, Request, Response } from "express";
import { verifyToken } from "../auth/token";
import { findAdminById, findUserById, type Admin, type User } from "../db";
import { asyncHandler, sendError } from "../http";

/**
 * Middleware login.
 *
 * Membaca token dari header `Authorization: Bearer <token>`, memeriksa tanda
 * tangannya, lalu mengambil data terbaru dari database. Jadi akun yang
 * dinonaktifkan atau dihapus admin langsung tidak bisa dipakai lagi,
 * walaupun tokennya belum kedaluwarsa.
 */

declare module "express-serve-static-core" {
  interface Request {
    user?: User;
    admin?: Admin;
  }
}

function readToken(req: Request) {
  const header = req.headers.authorization ?? "";
  if (!header.startsWith("Bearer ")) return null;
  return verifyToken(header.slice("Bearer ".length).trim());
}

/** Hanya untuk mahasiswa yang sudah login. Mengisi req.user. */
export const requireUser = asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
  const payload = readToken(req);
  if (!payload || payload.role !== "user") {
    return sendError(res, 401, "UNAUTHORIZED", "Silakan login terlebih dahulu.");
  }
  const user = await findUserById(payload.sub);
  if (!user) return sendError(res, 401, "UNAUTHORIZED", "Sesi tidak valid. Silakan login ulang.");
  if (user.status === "disabled") {
    return sendError(res, 403, "ACCOUNT_DISABLED", "Akun Anda dinonaktifkan. Hubungi admin.");
  }
  req.user = user;
  next();
});

/** Hanya untuk admin yang sudah login. Mengisi req.admin. */
export const requireAdmin = asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
  const payload = readToken(req);
  if (!payload || payload.role !== "admin") {
    return sendError(res, 401, "UNAUTHORIZED", "Silakan login sebagai admin.");
  }
  const admin = await findAdminById(payload.sub);
  if (!admin || !admin.isActive) {
    return sendError(res, 401, "UNAUTHORIZED", "Sesi admin tidak valid. Silakan login ulang.");
  }
  req.admin = admin;
  next();
});
