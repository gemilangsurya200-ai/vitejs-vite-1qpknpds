import { Router, Request, Response } from "express";
import crypto from "crypto";
import { readDb, writeDb } from "../data/store";
import {
  AssessmentSubmission,
  DimensionKey,
  Lang,
  LocalizedText,
} from "../types";
import { AuthenticatedRequest, requireUser } from "../middleware/auth";
import { calculateAssessmentResult } from "../utils/scoringEngine";
import { assessmentRateLimit } from "../middleware/rateLimit";
import { z } from "zod";

const router = Router();

function parseLang(raw?: unknown): Lang {
  return raw === "en" ? "en" : "id";
}

function classifyScore(percentage: number): LocalizedText {
  if (percentage >= 80) {
    return {
      id: "Sangat Bertanggung Jawab",
      en: "Highly Responsible",
    };
  }
  if (percentage >= 55) {
    return {
      id: "Cukup Sadar & Berkembang",
      en: "Moderately Aware & Developing",
    };
  }
  return {
    id: "Perlu Penguatan Etika AI",
    en: "Needs AI Ethics Strengthening",
  };
}

// GET /api/questions?lang=id|en
router.get("/questions", (req: Request, res: Response) => {
  const lang = parseLang(req.query.lang);
  const db = readDb();

  const formatted = db.questions.map((q) => ({
    id: q.id,
    dimension: q.dimension[lang],
    dimensionRaw: q.dimension,
    prompt: q.prompt[lang],
    promptRaw: q.prompt,
    weight: q.weight,
  }));

  res.json({
    success: true,
    lang,
    data: formatted,
  });
});

const REQUIRED_QUESTION_IDS = ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q8"] as const;
const assessmentSubmissionSchema = z
  .object({
    lang: z.enum(["id", "en"]).optional(),
    answers: z
      .array(
        z
          .object({
            questionId: z.enum(REQUIRED_QUESTION_IDS),
            selectedValue: z.number().int().min(0).max(3),
          })
          .strict()
      )
      .length(REQUIRED_QUESTION_IDS.length)
      .refine(
        (answers) =>
          new Set(answers.map((answer) => answer.questionId)).size ===
          answers.length,
        "Question IDs must not be duplicated."
      ),
  })
  .strict();
const DIMENSION_LABELS: Record<DimensionKey, LocalizedText> = {
  frequency: { id: "Frekuensi", en: "Frequency" },
  reliance: { id: "Porsi AI", en: "AI Contribution" },
  transparency: { id: "Transparansi", en: "Transparency" },
  ethics: { id: "Etika", en: "Ethics" },
  autonomy: { id: "Kemandirian", en: "Autonomy" },
};

// POST /api/assessments
router.post(
  "/assessments",
  assessmentRateLimit,
  requireUser,
  (req: Request, res: Response) => {
    const parsedBody = assessmentSubmissionSchema.safeParse(req.body);
    if (!parsedBody.success) {
      return res.status(400).json({
        success: false,
        message: "Jawaban asesmen tidak valid.",
        errors: parsedBody.error.issues.map(({ path, message }) => ({
          path,
          message,
        })),
      });
    }

    const { answers } = parsedBody.data;
    const lang = parsedBody.data.lang ?? "id";
    const userId = (req as AuthenticatedRequest).user.id;
    const id = `sub_${crypto.randomUUID().slice(0, 8)}`;
    const createdAt = new Date().toISOString();
    const result = calculateAssessmentResult(id, createdAt, answers);
    const scoreValues = Object.values(result.dimensionScores);
    const totalScore = scoreValues.reduce((sum, score) => sum + score, 0);
    const maxScore = 500;
    const percentage = Math.round((totalScore / 5) * 10) / 10;
    const level = classifyScore(percentage);
    const dimensionAverages = (
      Object.keys(DIMENSION_LABELS) as DimensionKey[]
    ).map((dimension) => ({
      dimensionId: dimension,
      dimension: DIMENSION_LABELS[dimension],
      dimensionLabel: DIMENSION_LABELS[dimension][lang],
      average: result.dimensionScores[dimension],
    }));

    const submission: AssessmentSubmission = {
      id,
      createdAt,
      lang,
      answers,
      totalScore,
      maxScore,
      percentage,
      level,
      dimensionAverages,
      userId,
      result,
    };

    const db = readDb();
    db.submissions.push(submission);
    writeDb(db);

    res.status(201).json({
      success: true,
      lang,
      data: {
        ...submission,
        levelLabel: level[lang],
      },
    });
  }
);

router.get(
  "/assessments/history",
  requireUser,
  (req: Request, res: Response) => {
    const userId = (req as AuthenticatedRequest).user.id;
    const history = readDb()
      .submissions.filter(
        (submission) => submission.userId === userId && submission.result
      )
      .reverse()
      .map((submission) => submission.result);
    res.json({ success: true, data: history });
  }
);

router.get(
  "/assessments/latest",
  requireUser,
  (req: Request, res: Response) => {
    const userId = (req as AuthenticatedRequest).user.id;
    const latest = readDb().submissions
      .slice()
      .reverse()
      .find(
        (submission) =>
          submission.userId === userId && submission.result !== undefined
      );
    res.json({ success: true, data: latest?.result ?? null });
  }
);

export default router;
