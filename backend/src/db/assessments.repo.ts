import { query, queryOne } from "./database";
import { ValidationError } from "./password";

/* ═════════════════════════ Tipe (sama dengan frontend src/types) ═════════════════════════ */

export const DIMENSION_KEYS = ["frequency", "reliance", "transparency", "ethics", "autonomy"] as const;
export type DimensionKey = (typeof DIMENSION_KEYS)[number];
export type DimensionScores = Record<DimensionKey, number>;

export const PERSONAS = [
  "Strategic Co-Pilot",
  "Ethical Pragmatist",
  "Vulnerable Dependent",
  "High-Risk Shortcutter",
] as const;
export type PersonaType = (typeof PERSONAS)[number];

export interface AssessmentAnswer {
  questionId: string;
  selectedValue: number;
}

/** Bentuk hasil asesmen yang dipakai frontend (AssessmentResult). */
export interface Assessment {
  id: string;
  timestamp: string;
  dimensionScores: DimensionScores;
  persona: PersonaType;
  dominantWeakness: DimensionKey;
}

export interface CreateAssessmentInput {
  answers: AssessmentAnswer[];
  dimensionScores: DimensionScores;
  persona: PersonaType;
  dominantWeakness: DimensionKey;
}

interface AssessmentRow {
  id: string;
  dimension_scores: unknown;
  persona: PersonaType;
  dominant_weakness: DimensionKey;
  created_at: unknown;
}

/** Ringkasan untuk dashboard admin: data mahasiswa + asesmen terakhirnya. */
export interface StudentAssessmentRecord {
  user: {
    id: string;
    fullName: string;
    email: string | null;
    studentNumber: string | null;
    academicLevel: string;
  };
  result: Assessment;
}

/* ═════════════════════════ Helper ═════════════════════════ */

const toIso = (v: unknown): string =>
  v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();

const parseJson = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;

function toAssessment(row: AssessmentRow): Assessment {
  return {
    id: row.id,
    timestamp: toIso(row.created_at),
    dimensionScores: parseJson<DimensionScores>(row.dimension_scores),
    persona: row.persona,
    dominantWeakness: row.dominant_weakness,
  };
}

const MAX_ANSWERS = 50;

/** Memastikan data dari frontend masuk akal sebelum disimpan. */
function validate(input: CreateAssessmentInput): CreateAssessmentInput {
  const { answers, dimensionScores, persona, dominantWeakness } = input ?? ({} as CreateAssessmentInput);

  if (!Array.isArray(answers) || answers.length === 0 || answers.length > MAX_ANSWERS) {
    throw new ValidationError("Jawaban asesmen tidak valid.");
  }
  const cleanAnswers = answers.map((a) => {
    const questionId = typeof a?.questionId === "string" ? a.questionId.trim() : "";
    const selectedValue = Number(a?.selectedValue);
    if (!questionId || questionId.length > 20 || !Number.isInteger(selectedValue) || selectedValue < 0 || selectedValue > 10) {
      throw new ValidationError("Jawaban asesmen tidak valid.");
    }
    return { questionId, selectedValue };
  });

  if (!dimensionScores || typeof dimensionScores !== "object") {
    throw new ValidationError("Skor dimensi tidak valid.");
  }
  const cleanScores = {} as DimensionScores;
  for (const key of DIMENSION_KEYS) {
    const v = Number((dimensionScores as Record<string, unknown>)[key]);
    if (!Number.isFinite(v) || v < 0 || v > 100) {
      throw new ValidationError("Skor dimensi tidak valid.");
    }
    cleanScores[key] = Math.round(v);
  }

  if (!(PERSONAS as readonly string[]).includes(persona)) {
    throw new ValidationError("Persona tidak valid.");
  }
  if (!(DIMENSION_KEYS as readonly string[]).includes(dominantWeakness)) {
    throw new ValidationError("Dimensi terlemah tidak valid.");
  }

  return { answers: cleanAnswers, dimensionScores: cleanScores, persona, dominantWeakness };
}

/* ═════════════════════════ Query ═════════════════════════ */

export async function createAssessment(
  userId: string,
  input: CreateAssessmentInput
): Promise<Assessment> {
  const data = validate(input);
  const row = await queryOne<AssessmentRow>(
    `INSERT INTO assessments (user_id, answers, dimension_scores, persona, dominant_weakness)
     VALUES ($1, $2::jsonb, $3::jsonb, $4, $5)
     RETURNING id, dimension_scores, persona, dominant_weakness, created_at`,
    [
      userId,
      JSON.stringify(data.answers),
      JSON.stringify(data.dimensionScores),
      data.persona,
      data.dominantWeakness,
    ]
  );
  return toAssessment(row!);
}

export async function getLatestAssessment(userId: string): Promise<Assessment | null> {
  const row = await queryOne<AssessmentRow>(
    `SELECT id, dimension_scores, persona, dominant_weakness, created_at
       FROM assessments WHERE user_id = $1
      ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  return row ? toAssessment(row) : null;
}

export async function listAssessments(userId: string, limit = 50): Promise<Assessment[]> {
  const safeLimit = Math.min(200, Math.max(1, Math.floor(limit)));
  const rows = await query<AssessmentRow>(
    `SELECT id, dimension_scores, persona, dominant_weakness, created_at
       FROM assessments WHERE user_id = $1
      ORDER BY created_at DESC LIMIT ${safeLimit}`,
    [userId]
  );
  return rows.map(toAssessment);
}

/** Asesmen TERAKHIR dari setiap mahasiswa (untuk dashboard admin), terbaru di atas. */
export async function listLatestAssessmentPerStudent(): Promise<StudentAssessmentRecord[]> {
  const rows = await query<
    AssessmentRow & {
      user_id: string;
      full_name: string;
      email: string | null;
      student_number: string | null;
      academic_level: string;
    }
  >(
    `SELECT * FROM (
       SELECT DISTINCT ON (a.user_id)
              a.id, a.dimension_scores, a.persona, a.dominant_weakness, a.created_at,
              u.id AS user_id, u.full_name, u.email, u.student_number, u.academic_level
         FROM assessments a
         JOIN users u ON u.id = a.user_id
        ORDER BY a.user_id, a.created_at DESC
     ) latest
     ORDER BY created_at DESC`
  );

  return rows.map((r) => ({
    user: {
      id: r.user_id,
      fullName: r.full_name,
      email: r.email,
      studentNumber: r.student_number,
      academicLevel: r.academic_level,
    },
    result: toAssessment(r),
  }));
}
