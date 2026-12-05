import { Router, Request, Response } from "express";
import crypto from "crypto";
import {
  getLocalizedDimensionAverages,
  getSubmissionStats,
  listRecentSubmissions,
} from "../db/assessments.repo";
import {
  createQuestion as insertQuestion,
  deleteQuestion as removeQuestion,
  listQuestions,
} from "../db/questions.repo";
import { requireAdmin } from "../middleware/auth";
import { createAuthRateLimit } from "../middleware/rateLimit";
import { Lang, Question } from "../types";

const router = Router();
const adminLoginRateLimit = createAuthRateLimit("admin-login");

function parseLang(raw?: unknown): Lang {
  return raw === "en" ? "en" : "id";
}

// POST /api/admin/login
router.post("/login", adminLoginRateLimit, (req: Request, res: Response) => {
  const { username, password } = req.body || {};
  const validUser = process.env.ADMIN_USER || "admin";
  const validPass = process.env.ADMIN_PASS;
  const token = process.env.ADMIN_TOKEN || "ai-ethic-admin-secret-token";

  if (!validPass) {
    return res.status(500).json({
      success: false,
      message: "Admin authentication is not configured.",
    });
  }

  const passwordMatches =
    typeof password === "string" &&
    crypto.timingSafeEqual(
      crypto.createHash("sha256").update(password).digest(),
      crypto.createHash("sha256").update(validPass).digest()
    );

  if (username === validUser && passwordMatches) {
    return res.json({
      success: true,
      token,
      admin: { username: validUser, role: "admin" },
    });
  }

  return res.status(401).json({
    success: false,
    message: "Invalid admin credentials",
  });
});

// GET /api/admin/overview?lang=id|en
router.get("/overview", requireAdmin, async (req: Request, res: Response) => {
  const lang = parseLang(req.query.lang);
  try {
    const [stats, questions, chartByDimension, recentSubmissions] =
      await Promise.all([
        getSubmissionStats(),
        listQuestions(),
        getLocalizedDimensionAverages(lang),
        listRecentSubmissions(10),
      ]);

    res.json({
      success: true,
      lang,
      data: {
        totalSubmissions: stats.totalSubmissions,
        totalQuestions: questions.length,
        averagePercentage: Math.round(stats.averagePercentage * 10) / 10,
        chartByDimension: chartByDimension.map(({ dimension, averageScore }) => ({
          dimension,
          averageScore: Math.round(averageScore * 100) / 100,
        })),
        recentSubmissions,
      },
    });
  } catch (error) {
    console.error("[admin] Gagal memuat overview:", error);
    res.status(500).json({
      success: false,
      message: "Gagal memuat ringkasan admin.",
    });
  }
});

// GET /api/admin/questions
router.get("/questions", requireAdmin, async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, data: await listQuestions() });
  } catch (error) {
    console.error("[admin] Gagal memuat pertanyaan:", error);
    res.status(500).json({
      success: false,
      message: "Gagal memuat pertanyaan.",
    });
  }
});

// POST /api/admin/questions
router.post("/questions", requireAdmin, async (req: Request, res: Response) => {
  const { dimensionId, dimensionEn, promptId, promptEn, weight } = req.body || {};

  if (
    typeof promptId !== "string" ||
    !promptId ||
    typeof promptEn !== "string" ||
    !promptEn
  ) {
    return res.status(400).json({
      success: false,
      message: "promptId and promptEn are required",
    });
  }

  const newQuestion: Question = {
    id: `q_${crypto.randomUUID().slice(0, 6)}`,
    dimension: {
      id: typeof dimensionId === "string" ? dimensionId : "Etika Umum",
      en: typeof dimensionEn === "string" ? dimensionEn : "General Ethics",
    },
    prompt: {
      id: promptId,
      en: promptEn,
    },
    weight: Math.min(5, Math.max(1, Number(weight) || 1)),
  };

  try {
    const question = await insertQuestion(newQuestion);
    res.status(201).json({ success: true, data: question });
  } catch (error) {
    console.error("[admin] Gagal menyimpan pertanyaan:", error);
    res.status(500).json({
      success: false,
      message: "Gagal menyimpan pertanyaan.",
    });
  }
});

// DELETE /api/admin/questions/:id
router.delete("/questions/:id", requireAdmin, async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    if (!(await removeQuestion(id))) {
      return res.status(404).json({
        success: false,
        message: "Question not found",
      });
    }

    return res.json({
      success: true,
      message: "Question deleted",
    });
  } catch (error) {
    console.error("[admin] Gagal menghapus pertanyaan:", error);
    return res.status(500).json({
      success: false,
      message: "Gagal menghapus pertanyaan.",
    });
  }
});

export default router;
