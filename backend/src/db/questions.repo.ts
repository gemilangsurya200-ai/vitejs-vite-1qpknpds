import { query, queryOne } from "./database";
import type { Question } from "../types";

interface QuestionRow {
  id: string;
  dimension_id: string;
  dimension_en: string;
  prompt_id: string;
  prompt_en: string;
  weight: number;
}

export const DEFAULT_QUESTIONS: Question[] = [
  {
    id: "q1",
    dimension: {
      id: "Transparansi & Kejujuran Akademik",
      en: "Transparency & Academic Integrity",
    },
    prompt: {
      id: "Saya menyatakan secara jujur kapan dan bagaimana Generative AI digunakan dalam tugas atau karya saya.",
      en: "I transparently disclose when and how Generative AI is used in my assignments or work.",
    },
    weight: 1,
  },
  {
    id: "q2",
    dimension: {
      id: "Verifikasi Kritis & Akurasi",
      en: "Critical Verification & Accuracy",
    },
    prompt: {
      id: "Saya selalu memeriksa fakta, sumber, dan logika output AI sebelum menggunakannya.",
      en: "I always verify facts, sources, and the logic of AI outputs before using them.",
    },
    weight: 1,
  },
  {
    id: "q3",
    dimension: {
      id: "Privasi & Keamanan Data",
      en: "Privacy & Data Security",
    },
    prompt: {
      id: "Saya menghindari memasukkan data pribadi, rahasia, atau kredensial ke dalam prompt AI.",
      en: "I avoid entering personal data, confidential info, or credentials into AI prompts.",
    },
    weight: 1,
  },
  {
    id: "q4",
    dimension: {
      id: "Kemandirian Berpikir",
      en: "Cognitive Agency",
    },
    prompt: {
      id: "Saya menggunakan AI sebagai alat bantu belajar/eksplorasi, bukan pengganti proses berpikir utama.",
      en: "I use AI as a learning/exploration aid rather than a replacement for my own thinking.",
    },
    weight: 1,
  },
];

function toQuestion(row: QuestionRow): Question {
  return {
    id: row.id,
    dimension: { id: row.dimension_id, en: row.dimension_en },
    prompt: { id: row.prompt_id, en: row.prompt_en },
    weight: row.weight,
  };
}

export async function listQuestions(): Promise<Question[]> {
  const rows = await query<QuestionRow>(
    `SELECT id, dimension_id, dimension_en, prompt_id, prompt_en, weight
       FROM questions
      ORDER BY id`
  );
  return rows.map(toQuestion);
}

export async function createQuestion(question: Question): Promise<Question> {
  const row = await queryOne<QuestionRow>(
    `INSERT INTO questions (id, dimension_id, dimension_en, prompt_id, prompt_en, weight)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, dimension_id, dimension_en, prompt_id, prompt_en, weight`,
    [
      question.id,
      question.dimension.id,
      question.dimension.en,
      question.prompt.id,
      question.prompt.en,
      question.weight,
    ]
  );
  if (!row) throw new Error("Database tidak mengembalikan pertanyaan yang dibuat.");
  return toQuestion(row);
}

export async function deleteQuestion(id: string): Promise<boolean> {
  const rows = await query("DELETE FROM questions WHERE id = $1 RETURNING id", [id]);
  return rows.length > 0;
}

export async function seedDefaultQuestions(): Promise<void> {
  const columns = "(id, dimension_id, dimension_en, prompt_id, prompt_en, weight)";
  const values = DEFAULT_QUESTIONS.map((_, index) => {
    const firstParam = index * 6 + 1;
    return `($${firstParam}, $${firstParam + 1}, $${firstParam + 2}, $${firstParam + 3}, $${firstParam + 4}, $${firstParam + 5})`;
  }).join(", ");
  const params = DEFAULT_QUESTIONS.flatMap((question) => [
    question.id,
    question.dimension.id,
    question.dimension.en,
    question.prompt.id,
    question.prompt.en,
    question.weight,
  ]);

  await query(
    `INSERT INTO questions ${columns}
     SELECT seeded.*
       FROM (VALUES ${values}) AS seeded(id, dimension_id, dimension_en, prompt_id, prompt_en, weight)
      WHERE NOT EXISTS (SELECT 1 FROM questions)
     ON CONFLICT (id) DO NOTHING`,
    params
  );
}

