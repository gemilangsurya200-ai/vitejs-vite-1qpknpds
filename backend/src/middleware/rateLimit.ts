import type { RequestHandler } from "express";
import { query } from "../db/database";

const WINDOW_MS = 15 * 60 * 1000;

interface RateLimitRow {
  count: number;
  window_start: string | Date;
}

function createRateLimit(
  scope: string,
  limit: number,
  message: string
): RequestHandler {
  return async (req, res, next) => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      if (!ip) throw new Error("Alamat IP request tidak tersedia.");

      const now = Date.now();
      const windowStart = new Date(
        Math.floor(now / WINDOW_MS) * WINDOW_MS
      ).toISOString();
      const rows = await query<RateLimitRow>(
        `WITH incremented AS (
           INSERT INTO rate_limits (key, window_start, count)
           VALUES ($1, $2::timestamptz, 1)
           ON CONFLICT (key) DO UPDATE
             SET window_start = GREATEST(
                   rate_limits.window_start,
                   EXCLUDED.window_start
                 ),
                 count = CASE
                   WHEN rate_limits.window_start = EXCLUDED.window_start
                     THEN rate_limits.count + 1
                   WHEN rate_limits.window_start < EXCLUDED.window_start
                     THEN 1
                   ELSE rate_limits.count
                 END
           RETURNING count, window_start
         ),
         expired AS (
           DELETE FROM rate_limits
           WHERE window_start < $3::timestamptz
             - ($4::integer * INTERVAL '1 millisecond')
           RETURNING key
         )
         SELECT count, window_start FROM incremented`,
        [`${scope}:${ip}`, windowStart, new Date(now).toISOString(), WINDOW_MS]
      );

      const count = rows[0]?.count;
      const currentWindowStart = rows[0]?.window_start;
      if (typeof count !== "number" || currentWindowStart === undefined) {
        throw new Error("Database tidak mengembalikan hitungan rate limit.");
      }

      const currentWindowStartMs =
        currentWindowStart instanceof Date
          ? currentWindowStart.getTime()
          : Date.parse(currentWindowStart);
      const resetAt = currentWindowStartMs + WINDOW_MS;
      if (!Number.isFinite(resetAt)) {
        throw new Error("Database mengembalikan awal jendela rate limit yang tidak valid.");
      }
      const remaining = Math.max(0, limit - count);
      res.setHeader("RateLimit-Limit", String(limit));
      res.setHeader("RateLimit-Remaining", String(remaining));
      res.setHeader(
        "RateLimit-Reset",
        String(Math.max(0, Math.ceil((resetAt - now) / 1000)))
      );

      if (count > limit) {
        const retryAfter = Math.max(1, Math.ceil((resetAt - now) / 1000));
        res.setHeader("Retry-After", String(retryAfter));
        res.status(429).json({ success: false, message });
        return;
      }

      next();
    } catch (error) {
      console.error("[rate-limit] Gagal memeriksa batas permintaan:", error);
      res.status(503).json({
        success: false,
        message: "Batas permintaan tidak dapat diperiksa. Coba lagi nanti.",
      });
    }
  };
}

export function createAuthRateLimit(scope: string): RequestHandler {
  return createRateLimit(
    scope,
    10,
    "Terlalu banyak percobaan. Coba lagi dalam 15 menit."
  );
}

export const assessmentRateLimit = createRateLimit(
  "submission",
  60,
  "Terlalu banyak submission. Coba lagi dalam 15 menit."
);
