import type { AssessmentAnswer, AssessmentResult } from "../types";
import type { Language } from "../data/translations";
import apiClient from "./apiClient";

interface ApiAssessmentResult {
  id: string;
  timestamp: string;
  dimensionScores: AssessmentResult["dimensionScores"];
  persona: AssessmentResult["persona"];
  dominantWeakness: AssessmentResult["dominantWeakness"];
}

interface AssessmentResponse {
  success: true;
  data: { result: ApiAssessmentResult };
}

interface AssessmentListResponse {
  success: true;
  data: ApiAssessmentResult[];
}

interface LatestAssessmentResponse {
  success: true;
  data: ApiAssessmentResult | null;
}

function mapResult(result: ApiAssessmentResult): AssessmentResult {
  return {
    id: result.id,
    timestamp: result.timestamp,
    dimensionScores: result.dimensionScores,
    persona: result.persona,
    dominantWeakness: result.dominantWeakness,
  };
}

export async function submitAssessment(
  answers: AssessmentAnswer[],
  language: Language
): Promise<AssessmentResult> {
  const response = await apiClient.post<AssessmentResponse>("/assessments", {
    lang: language,
    answers,
  });
  return mapResult(response.data.result);
}

export async function getHistory(): Promise<AssessmentResult[]> {
  const response =
    await apiClient.get<AssessmentListResponse>("/assessments/history");
  return response.data.map(mapResult);
}

export async function getLatest(): Promise<AssessmentResult | null> {
  const response =
    await apiClient.get<LatestAssessmentResponse>("/assessments/latest");
  return response.data ? mapResult(response.data) : null;
}
