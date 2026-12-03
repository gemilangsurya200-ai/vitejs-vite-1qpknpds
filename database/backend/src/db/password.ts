import bcrypt from "bcryptjs";

/**
 * Hash password dengan bcrypt (bcryptjs = implementasi JavaScript murni,
 * sehingga jalan di Node.js maupun StackBlitz).
 */
const SALT_ROUNDS = 10;
export const MIN_PASSWORD_LENGTH = 8;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function assertPasswordStrength(plain: string): void {
  if (typeof plain !== "string" || plain.length < MIN_PASSWORD_LENGTH) {
    throw new ValidationError(`Password minimal ${MIN_PASSWORD_LENGTH} karakter.`);
  }
}

/** Error untuk input yang tidak valid (nanti dipetakan ke HTTP 400). */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

/** Error untuk data yang bentrok, mis. email sudah terdaftar (nanti HTTP 409). */
export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}
