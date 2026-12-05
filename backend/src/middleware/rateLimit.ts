import rateLimit from "express-rate-limit";

const WINDOW_MS = 15 * 60 * 1000;

export function createAuthRateLimit() {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      success: false,
      message: "Terlalu banyak percobaan. Coba lagi dalam 15 menit.",
    },
  });
}

export const assessmentRateLimit = rateLimit({
  windowMs: WINDOW_MS,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak submission. Coba lagi dalam 15 menit.",
  },
});
