export type Lang = "id" | "en";

export interface LocalizedText {
  id: string;
  en: string;
}

export interface Question {
  id: string;
  dimension: LocalizedText;
  prompt: LocalizedText;
  weight: number; // 1 - 5
}

export interface AnswerItem {
  questionId: string;
  score: number; // 1 - 5
}

export type DimensionKey =
  | "frequency"
  | "reliance"
  | "transparency"
  | "ethics"
  | "autonomy";

export type DimensionScores = Record<DimensionKey, number>;

export type PersonaType =
  | "Strategic Co-Pilot"
  | "Ethical Pragmatist"
  | "Vulnerable Dependent"
  | "High-Risk Shortcutter";

export interface AssessmentAnswer {
  questionId: string;
  selectedValue: number;
}

export interface AssessmentResult {
  id: string;
  timestamp: string;
  dimensionScores: Record<DimensionKey, number>;
  persona: PersonaType;
  dominantWeakness: DimensionKey;
}

export interface AssessmentSubmission {
  id: string;
  createdAt: string;
  lang: Lang;
  answers: Array<AnswerItem | AssessmentAnswer>;
  totalScore: number;
  maxScore: number;
  percentage: number;
  level: LocalizedText;
  dimensionAverages: {
    dimensionId: string;
    dimension: LocalizedText;
    average: number;
  }[];
  userId?: string;
  result?: AssessmentResult;
}

export interface DatabaseSchema {
  questions: Question[];
  submissions: AssessmentSubmission[];
}
