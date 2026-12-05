import type { NextFunction, Request, Response } from "express";
import { endSession, readSession } from "../auth/session";
import { findAdminById, findUserById, type Admin, type User } from "../db";
import { asyncHandler, sendError } from "../http";

/**
 * Middleware login.
 *
 * Membaca cookie sesi (lihat auth/session.ts), memeriksa tanda tangannya, lalu
 * mengambil data terbaru dari database. Jadi akun yang dinonaktifkan atau dihapus
 * admin langsung tidak bisa dipakai lagi, walaupun cookie-nya belum kedaluwarsa.
 */

declare module "express-serve-static-core" {
  interface Request {
    user?: User;
    admin?: Admin;
  }
}

/** Hanya untuk mahasiswa yang sudah login. Mengisi req.user. */
export const requireUser = asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
  const session = readSession(req, "user");
  if (!session) {
    endSession(res, "user");
    return sendError(res, 401, "UNAUTHORIZED", "Silakan login terlebih dahulu.");
  }
  const user = await findUserById(session.sub);
  if (!user) {
    endSession(res, "user");
    return sendError(res, 401, "UNAUTHORIZED", "Sesi tidak valid. Silakan login ulang.");
  }
  if (user.status === "disabled") {
    endSession(res, "user");
    return sendError(res, 403, "ACCOUNT_DISABLED", "Akun Anda dinonaktifkan. Hubungi admin.");
  }
  req.user = user;
  next();
});

/** Hanya untuk admin yang sudah login. Mengisi req.admin. */
export const requireAdmin = asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
  const session = readSession(req, "admin");
  if (!session) {
    endSession(res, "admin");
    return sendError(res, 401, "UNAUTHORIZED", "Silakan login sebagai admin.");
  }
  const admin = await findAdminById(session.sub);
  if (!admin || !admin.isActive) {
    endSession(res, "admin");
    return sendError(res, 401, "UNAUTHORIZED", "Sesi admin tidak valid. Silakan login ulang.");
  }
  req.admin = admin;
  next();
});
