import { queryOne } from "./database";
import type {
  AssessmentAnswer,
  AssessmentSubmission,
  DimensionKey,
  DimensionScores,
  Lang,
  PersonaType,
  Question,
} from "../types";
import { calculateAssessmentResult } from "../utils/scoringEngine";

const IMPORT_SOURCE = "backend/data/db.json";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIMENSIONS: DimensionKey[] = [
  "frequency",
  "reliance",
  "transparency",
  "ethics",
  "autonomy",
];
const PERSONAS: PersonaType[] = [
  "Strategic Co-Pilot",
  "Ethical Pragmatist",
  "Vulnerable Dependent",
  "High-Risk Shortcutter",
];

interface LegacyQuestionRecord {
  id: string;
  dimension_id: string;
  dimension_en: string;
  prompt_id: string;
  prompt_en: string;
  weight: number;
}

interface LegacySubmissionRecord {
  id: string;
  user_id: string;
  lang: Lang;
  answers: unknown[];
  dimension_scores: DimensionScores;
  persona: PersonaType;
  dominant_weakness: DimensionKey;
  created_at: string;
}

interface LegacyImportResult {
  imported: boolean;
  questions: number | string;
  submissions: number | string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toQuestion(value: unknown): { question: Question; record: LegacyQuestionRecord } {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !isRecord(value.dimension) ||
    typeof value.dimension.id !== "string" ||
    typeof value.dimension.en !== "string" ||
    !isRecord(value.prompt) ||
    typeof value.prompt.id !== "string" ||
    typeof value.prompt.en !== "string" ||
    typeof value.weight !== "number" ||
    !Number.isInteger(value.weight) ||
    value.weight < 1 ||
    value.weight > 5
  ) {
    throw new Error("Ada pertanyaan lama dengan format yang tidak valid.");
  }

  const question: Question = {
    id: value.id,
    dimension: { id: value.dimension.id, en: value.dimension.en },
    prompt: { id: value.prompt.id, en: value.prompt.en },
    weight: value.weight,
  };
  return {
    question,
    record: {
      id: question.id,
      dimension_id: question.dimension.id,
      dimension_en: question.dimension.en,
      prompt_id: question.prompt.id,
      prompt_en: question.prompt.en,
      weight: question.weight,
    },
  };
}

function isDimensionScores(value: unknown): value is DimensionScores {
  return (
    isRecord(value) &&
    DIMENSIONS.every(
      (key) => typeof value[key] === "number" && Number.isFinite(value[key])
    )
  );
}

function isPersona(value: unknown): value is PersonaType {
  return typeof value === "string" && PERSONAS.includes(value as PersonaType);
}

function isDimensionKey(value: unknown): value is DimensionKey {
  return typeof value === "string" && DIMENSIONS.includes(value as DimensionKey);
}

function normalizeSubmission(value: unknown): LegacySubmissionRecord {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !Array.isArray(value.answers)
  ) {
    throw new Error("Ada submission lama dengan format yang tidak valid.");
  }

  const legacyResult = isRecord(value.result) ? value.result : {};
  const rawTimestamp = value.createdAt ?? legacyResult.timestamp;
  const timestamp =
    typeof rawTimestamp === "string" ? new Date(rawTimestamp) : new Date(NaN);
  if (!Number.isFinite(timestamp.getTime())) {
    throw new Error(`Waktu submission lama "${value.id}" tidak valid.`);
  }

  const answersForScoring: AssessmentAnswer[] = value.answers.flatMap(
    (answer): AssessmentAnswer[] => {
      if (!isRecord(answer) || typeof answer.questionId !== "string") return [];
      if (
        typeof answer.selectedValue === "number" &&
        Number.isInteger(answer.selectedValue) &&
        answer.selectedValue >= 0 &&
        answer.selectedValue <= 3
      ) {
        return [{ questionId: answer.questionId, selectedValue: answer.selectedValue }];
      }
      if (
        typeof answer.score === "number" &&
        Number.isInteger(answer.score) &&
        answer.score >= 1 &&
        answer.score <= 4
      ) {
        return [{ questionId: answer.questionId, selectedValue: answer.score - 1 }];
      }
      return [];
    }
  );
  const calculated = calculateAssessmentResult(
    value.id,
    timestamp.toISOString(),
    answersForScoring
  );
  const dimensionScores = isDimensionScores(legacyResult.dimensionScores)
    ? legacyResult.dimensionScores
    : calculated.dimensionScores;

  return {
    id: value.id,
    user_id:
      typeof value.userId === "string" && UUID_PATTERN.test(value.userId)
        ? value.userId
        : "",
    lang: value.lang === "en" ? "en" : "id",
    answers: value.answers,
    dimension_scores: dimensionScores,
    persona: isPersona(legacyResult.persona)
      ? legacyResult.persona
      : calculated.persona,
    dominant_weakness: isDimensionKey(legacyResult.dominantWeakness)
      ? legacyResult.dominantWeakness
      : calculated.dominantWeakness,
    created_at: timestamp.toISOString(),
  };
}

function ensureUnique<T>(items: T[], getId: (item: T) => string, label: string): void {
  const ids = new Set<string>();
  for (const item of items) {
    const id = getId(item);
    if (ids.has(id)) throw new Error(`ID ${label} lama duplikat: "${id}".`);
    ids.add(id);
  }
}

export async function importLegacyJson(data: unknown): Promise<{
  imported: boolean;
  questions: number;
  submissions: number;
}> {
  if (
    !isRecord(data) ||
    !Array.isArray(data.questions) ||
    !Array.isArray(data.submissions)
  ) {
    throw new Error("File JSON lama harus berisi array questions dan submissions.");
  }

  const questions = data.questions.map(toQuestion).map(({ record }) => record);
  const submissions = data.submissions.map(normalizeSubmission);
  ensureUnique(questions, (item) => item.id, "pertanyaan");
  ensureUnique(submissions, (item) => item.id, "submission");

  const result = await queryOne<LegacyImportResult>(
    `WITH claimed AS (
       INSERT INTO legacy_imports (source)
       VALUES ($1)
       ON CONFLICT (source) DO NOTHING
       RETURNING source
     ),
     imported_questions AS (
       INSERT INTO questions
         (id, dimension_id, dimension_en, prompt_id, prompt_en, weight)
       SELECT id, dimension_id, dimension_en, prompt_id, prompt_en, weight
         FROM jsonb_to_recordset($2::jsonb) AS question(
           id TEXT,
           dimension_id TEXT,
           dimension_en TEXT,
           prompt_id TEXT,
           prompt_en TEXT,
           weight INTEGER
         )
         CROSS JOIN claimed
       ON CONFLICT (id) DO UPDATE SET
         dimension_id = EXCLUDED.dimension_id,
         dimension_en = EXCLUDED.dimension_en,
         prompt_id = EXCLUDED.prompt_id,
         prompt_en = EXCLUDED.prompt_en,
         weight = EXCLUDED.weight
       RETURNING id
     ),
     imported_submissions AS (
       INSERT INTO assessment_submissions
         (id, user_id, lang, answers, dimension_scores, persona, dominant_weakness, created_at)
       SELECT submission.id,
              CASE WHEN users.id IS NULL THEN NULL ELSE users.id END,
              submission.lang,
              submission.answers,
              submission.dimension_scores,
              submission.persona,
              submission.dominant_weakness,
              submission.created_at
         FROM jsonb_to_recordset($3::jsonb) AS submission(
           id TEXT,
           user_id TEXT,
           lang TEXT,
           answers JSONB,
           dimension_scores JSONB,
           persona TEXT,
           dominant_weakness TEXT,
           created_at TIMESTAMPTZ
         )
         CROSS JOIN claimed
         LEFT JOIN users ON users.id = NULLIF(submission.user_id, '')::uuid
       ON CONFLICT (id) DO NOTHING
       RETURNING id
     )
     SELECT EXISTS (SELECT 1 FROM claimed) AS imported,
            (SELECT COUNT(*) FROM imported_questions) AS questions,
            (SELECT COUNT(*) FROM imported_submissions) AS submissions`,
    [IMPORT_SOURCE, JSON.stringify(questions), JSON.stringify(submissions)]
  );

  return {
    imported: result?.imported ?? false,
    questions: Number(result?.questions ?? 0),
    submissions: Number(result?.submissions ?? 0),
  };
}
