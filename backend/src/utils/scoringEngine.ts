import {
  AssessmentAnswer,
  AssessmentResult,
  DimensionKey,
  DimensionScores,
  PersonaType,
} from "../types";

const DIMENSION_SOURCES: Record<
  DimensionKey,
  { questionId: string; invert?: boolean }[]
> = {
  frequency: [{ questionId: "Q2" }],
  reliance: [{ questionId: "Q3" }, { questionId: "Q4" }],
  transparency: [{ questionId: "Q5" }],
  ethics: [{ questionId: "Q6" }],
  autonomy: [{ questionId: "Q7", invert: true }, { questionId: "Q8" }],
};

const QUESTION_WEIGHTS: Record<string, number> = {
  Q2: 1,
  Q3: 1,
  Q4: 1,
  Q5: 1,
  Q6: 1,
  Q7: 1,
  Q8: 1,
};
const DIMENSION_KEYS = Object.keys(DIMENSION_SOURCES) as DimensionKey[];

function calculateDimensionScores(
  answers: AssessmentAnswer[]
): DimensionScores {
  const answerMap = new Map(
    answers.map(({ questionId, selectedValue }) => [questionId, selectedValue])
  );

  return DIMENSION_KEYS.reduce((scores, dimension) => {
    let total = 0;
    let weightSum = 0;
    for (const { questionId, invert } of DIMENSION_SOURCES[dimension]) {
      const value = answerMap.get(questionId);
      const weight = QUESTION_WEIGHTS[questionId];
      if (value === undefined || !weight) continue;

      const normalized = ((invert ? 3 - value : value) / 3) * 100;
      total += normalized * weight;
      weightSum += weight;
    }
    scores[dimension] =
      weightSum > 0 ? Math.round(total / weightSum) : 0;
    return scores;
  }, {} as DimensionScores);
}

function determinePersona(scores: DimensionScores): PersonaType {
  const { frequency, reliance, transparency, ethics, autonomy } = scores;
  const integrity = (transparency + ethics) / 2;

  if (integrity < 40 && (reliance >= 50 || frequency >= 50)) {
    return "High-Risk Shortcutter";
  }
  if (reliance >= 50 && autonomy < 50) return "Vulnerable Dependent";
  if (transparency >= 60 && ethics >= 60 && autonomy >= 60) {
    return "Strategic Co-Pilot";
  }
  return "Ethical Pragmatist";
}

function identifyWeakestDimension(scores: DimensionScores): DimensionKey {
  const risk: DimensionScores = {
    frequency: scores.frequency,
    reliance: scores.reliance,
    transparency: 100 - scores.transparency,
    ethics: 100 - scores.ethics,
    autonomy: 100 - scores.autonomy,
  };
  return DIMENSION_KEYS.reduce((worst, key) =>
    risk[key] > risk[worst] ? key : worst
  );
}

export function calculateAssessmentResult(
  id: string,
  timestamp: string,
  answers: AssessmentAnswer[]
): AssessmentResult {
  const dimensionScores = calculateDimensionScores(answers);
  return {
    id,
    timestamp,
    dimensionScores,
    persona: determinePersona(dimensionScores),
    dominantWeakness: identifyWeakestDimension(dimensionScores),
  };
}
