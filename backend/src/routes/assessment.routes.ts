import { Router } from "express";
import { createAssessment, getLatestAssessment, listAssessments } from "../db";
import { asyncHandler } from "../http";
import { requireUser } from "../middleware/auth";

/**
 * Hasil asesmen mahasiswa yang sedang login — dipasang di /api/assessments
 *
 *   POST /api/assessments          simpan hasil asesmen baru
 *   GET  /api/assessments/latest   hasil terakhir (atau null)
 *   GET  /api/assessments          riwayat, terbaru di atas
 */
const router = Router();
router.use(requireUser);

// POST /api/assessments  { answers, dimensionScores, persona, dominantWeakness }
router.post(
  "/",
  asyncHandler(async (req, res) => {
    const { answers, dimensionScores, persona, dominantWeakness } = req.body ?? {};
    const assessment = await createAssessment(req.user!.id, {
      answers,
      dimensionScores,
      persona,
      dominantWeakness,
    });
    res.status(201).json({ success: true, assessment });
  })
);

// GET /api/assessments/latest
router.get(
  "/latest",
  asyncHandler(async (req, res) => {
    res.json({ success: true, assessment: await getLatestAssessment(req.user!.id) });
  })
);

// GET /api/assessments
router.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json({ success: true, assessments: await listAssessments(req.user!.id) });
  })
);

export default router;
