import { query, queryOne } from "./database";
import type {
  AssessmentResult,
  AssessmentSubmission,
  DimensionKey,
  DimensionScores,
  Lang,
  LocalizedText,
  PersonaType,
} from "../types";

interface SubmissionRow {
  id: string;
  user_id: string | null;
  lang: Lang;
  answers: AssessmentSubmission["answers"] | string;
  dimension_scores: DimensionScores | string;
  persona: PersonaType;
  dominant_weakness: DimensionKey;
  created_at: string | Date;
}

interface SubmissionStatsRow {
  total_submissions: number | string;
  average_percentage: number | string;
}

interface DimensionAverageRow {
  dimension: DimensionKey;
  average_score: number | string;
}

const DIMENSION_LABELS: Record<DimensionKey, LocalizedText> = {
  frequency: { id: "Frekuensi", en: "Frequency" },
  reliance: { id: "Porsi AI", en: "AI Contribution" },
  transparency: { id: "Transparansi", en: "Transparency" },
  ethics: { id: "Etika", en: "Ethics" },
  autonomy: { id: "Kemandirian", en: "Autonomy" },
};

function parseJson<T>(value: T | string): T {
  return typeof value === "string" ? (JSON.parse(value) as T) : value;
}

function toIso(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error("Database mengembalikan waktu submission yang tidak valid.");
  }
  return date.toISOString();
}

function toResult(row: SubmissionRow): AssessmentResult {
  const timestamp = toIso(row.created_at);
  return {
    id: row.id,
    timestamp,
    dimensionScores: parseJson(row.dimension_scores),
    persona: row.persona,
    dominantWeakness: row.dominant_weakness,
  };
}

function classifyScore(percentage: number): LocalizedText {
  if (percentage >= 80) {
    return { id: "Sangat Bertanggung Jawab", en: "Highly Responsible" };
  }
  if (percentage >= 55) {
    return { id: "Cukup Sadar & Berkembang", en: "Moderately Aware & Developing" };
  }
  return { id: "Perlu Penguatan Etika AI", en: "Needs AI Ethics Strengthening" };
}

function toSubmission(row: SubmissionRow): AssessmentSubmission {
  const result = toResult(row);
  const dimensionScores = result.dimensionScores;
  const scoreValues = Object.values(dimensionScores);
  const totalScore = scoreValues.reduce((sum, score) => sum + score, 0);
  const percentage = Math.round((totalScore / 5) * 10) / 10;

  return {
    id: row.id,
    createdAt: result.timestamp,
    lang: row.lang,
    answers: parseJson(row.answers),
    totalScore,
    maxScore: 500,
    percentage,
    level: classifyScore(percentage),
    dimensionAverages: (Object.keys(DIMENSION_LABELS) as DimensionKey[]).map(
      (dimensionId) => ({
        dimensionId,
        dimension: DIMENSION_LABELS[dimensionId],
        dimensionLabel: DIMENSION_LABELS[dimensionId][row.lang],
        average: dimensionScores[dimensionId],
      })
    ),
    ...(row.user_id ? { userId: row.user_id } : {}),
    result,
  };
}

export async function createSubmission(
  submission: AssessmentSubmission
): Promise<void> {
  const result = submission.result;
  if (!result) throw new Error("Hasil asesmen wajib ada sebelum disimpan.");

  await query(
    `INSERT INTO assessment_submissions
       (id, user_id, lang, answers, dimension_scores, persona, dominant_weakness, created_at)
     VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8::timestamptz)`,
    [
      submission.id,
      submission.userId ?? null,
      submission.lang,
      JSON.stringify(submission.answers),
      JSON.stringify(result.dimensionScores),
      result.persona,
      result.dominantWeakness,
      submission.createdAt,
    ]
  );
}

export async function listUserAssessmentHistory(
  userId: string
): Promise<AssessmentResult[]> {
  const rows = await query<SubmissionRow>(
    `SELECT id, user_id, lang, answers, dimension_scores, persona, dominant_weakness, created_at
       FROM assessment_submissions
      WHERE user_id = $1
      ORDER BY created_at DESC`,
    [userId]
  );
  return rows.map(toResult);
}

export async function findLatestUserAssessment(
  userId: string
): Promise<AssessmentResult | null> {
  const row = await queryOne<SubmissionRow>(
    `SELECT id, user_id, lang, answers, dimension_scores, persona, dominant_weakness, created_at
       FROM assessment_submissions
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 1`,
    [userId]
  );
  return row ? toResult(row) : null;
}

export async function getSubmissionStats(): Promise<{
  totalSubmissions: number;
  averagePercentage: number;
}> {
  const row = await queryOne<SubmissionStatsRow>(
    `SELECT COUNT(*) AS total_submissions,
            COALESCE(
              AVG((
                SELECT AVG((score.value)::numeric)
                  FROM jsonb_each_text(submission.dimension_scores) AS score
              )),
              0
            ) AS average_percentage
       FROM assessment_submissions AS submission`
  );
  return {
    totalSubmissions: Number(row?.total_submissions ?? 0),
    averagePercentage: Number(row?.average_percentage ?? 0),
  };
}

export async function getDimensionAverages(): Promise<
  { dimension: DimensionKey; averageScore: number }[]
> {
  const rows = await query<DimensionAverageRow>(
    `SELECT score.key AS dimension,
            AVG((score.value)::numeric) AS average_score
       FROM assessment_submissions AS submission
       CROSS JOIN LATERAL jsonb_each_text(submission.dimension_scores) AS score
      GROUP BY score.key
      ORDER BY score.key`
  );
  return rows.map((row) => ({
    dimension: row.dimension,
    averageScore: Number(row.average_score),
  }));
}

export async function getLocalizedDimensionAverages(
  lang: Lang
): Promise<{ dimension: string; averageScore: number }[]> {
  const averages = await getDimensionAverages();
  return averages.map(({ dimension, averageScore }) => ({
    dimension: DIMENSION_LABELS[dimension][lang],
    averageScore,
  }));
}

export async function listRecentSubmissions(
  limit: number
): Promise<AssessmentSubmission[]> {
  const rows = await query<SubmissionRow>(
    `SELECT id, user_id, lang, answers, dimension_scores, persona, dominant_weakness, created_at
       FROM assessment_submissions
      ORDER BY created_at DESC
      LIMIT $1`,
    [limit]
  );
  return rows.map(toSubmission);
}
