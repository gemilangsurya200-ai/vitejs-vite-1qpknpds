import crypto from "crypto";

/**
 * Token login (format JWT, ditandatangani HMAC-SHA256).
 *
 * Setelah login berhasil, backend memberi token ini ke frontend. Frontend
 * mengirimnya kembali di header `Authorization: Bearer <token>` pada setiap
 * permintaan, sehingga backend tahu siapa yang sedang login.
 *
 * Kuncinya diambil dari JWT_SECRET di .env. Siapa pun yang tahu kunci ini bisa
 * membuat token palsu, jadi perlakukan seperti password database.
 */

export type Role = "user" | "admin";

export interface TokenPayload {
  sub: string; // id pengguna atau admin
  role: Role;
  iat: number; // dibuat (detik sejak 1970)
  exp: number; // kedaluwarsa (detik sejak 1970)
}

/** Lama berlaku token. "Ingat saya" memakai masa berlaku yang lebih panjang. */
export const TOKEN_TTL_SECONDS = {
  short: 12 * 60 * 60, // 12 jam
  long: 30 * 24 * 60 * 60, // 30 hari
  admin: 8 * 60 * 60, // 8 jam
};

let cachedSecret: Buffer | null = null;

function getSecret(): Buffer {
  if (cachedSecret) return cachedSecret;
  const fromEnv = process.env.JWT_SECRET;
  if (fromEnv && fromEnv.length >= 32) {
    cachedSecret = Buffer.from(fromEnv, "utf8");
  } else {
    if (process.env.NODE_ENV === "production") {
      throw new Error("JWT_SECRET wajib diisi (minimal 32 karakter) di environment production.");
    }
    console.warn(
      "[auth] JWT_SECRET belum diisi (atau kurang dari 32 karakter). Memakai kunci sementara: " +
        "semua pengguna harus login ulang setiap kali server di-restart."
    );
    cachedSecret = crypto.randomBytes(32);
  }
  return cachedSecret;
}

const b64url = (buf: Buffer | string) => Buffer.from(buf).toString("base64url");

const HEADER = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));

function sign(data: string): string {
  return crypto.createHmac("sha256", getSecret()).update(data).digest("base64url");
}

export function signToken(sub: string, role: Role, ttlSeconds: number): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = { sub, role, iat: now, exp: now + ttlSeconds };
  const body = `${HEADER}.${b64url(JSON.stringify(payload))}`;
  return `${body}.${sign(body)}`;
}

/** Memeriksa tanda tangan & masa berlaku. Null jika token palsu, rusak, atau kedaluwarsa. */
export function verifyToken(token: string): TokenPayload | null {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== HEADER) return null;

  const expected = Buffer.from(sign(`${parts[0]}.${parts[1]}`));
  const actual = Buffer.from(parts[2]);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;

  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as TokenPayload;
    if (
      typeof payload.sub !== "string" ||
      (payload.role !== "user" && payload.role !== "admin") ||
      typeof payload.exp !== "number" ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
