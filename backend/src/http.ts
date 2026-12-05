import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ConflictError, ValidationError } from "./db";

/**
 * Kode error yang dikirim ke frontend. Frontend menerjemahkan kode ini ke
 * bahasa yang sedang dipakai (ID/EN); `message` hanya cadangan.
 */
export type ErrorCode =
  | "VALIDATION"
  | "EMAIL_TAKEN"
  | "NIM_TAKEN"
  | "CONFLICT"
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_DISABLED"
  | "TOO_MANY_ATTEMPTS"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "SERVER_ERROR";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode,
    message: string
  ) {
    super(message);
  }
}

export function sendError(res: Response, status: number, code: ErrorCode, message: string) {
  return res.status(status).json({ success: false, code, message });
}

/** Membungkus handler async supaya error-nya diteruskan ke errorHandler (Express 4 tidak melakukannya sendiri). */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

/** Mengubah error dari kode database menjadi respons HTTP yang rapi. Dipasang paling akhir di app. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return sendError(res, err.status, err.code, err.message);
  if (err instanceof ValidationError) return sendError(res, 400, "VALIDATION", err.message);
  if (err instanceof ConflictError) {
    const code: ErrorCode = /email/i.test(err.message)
      ? "EMAIL_TAKEN"
      : /NIM/i.test(err.message)
        ? "NIM_TAKEN"
        : "CONFLICT";
    return sendError(res, 409, code, err.message);
  }
  // JSON rusak dari klien
  if ((err as { type?: string })?.type === "entity.parse.failed") {
    return sendError(res, 400, "VALIDATION", "Format data tidak valid.");
  }

  console.error("[server] Error tak terduga:", err);
  return sendError(res, 500, "SERVER_ERROR", "Terjadi kesalahan pada server. Coba lagi nanti.");
}
