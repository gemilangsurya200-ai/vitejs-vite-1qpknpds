import type {
  AssessmentResult,
  DimensionScores,
  StudentAssessmentRecord,
  UserProfile,
} from "../types";
import {
  getCurrentUser,
  logout,
} from "../services/authService";
import {
  getHistory,
  getLatest,
} from "../services/assessmentService";

export const getAssessmentHistory = getHistory;
export const getLatestAssessment = getLatest;

const KEY_USERS = "aem:users";
const KEY_SESSION = "aem:session";
const keyHistory = (userId: string) => `aem:history:${userId}`;

function clearLegacySession(): void {
  try {
    localStorage.removeItem(KEY_SESSION);
  } catch {
    // The API cookie remains the source of truth if browser storage is unavailable.
  }
}

export async function getUser(): Promise<UserProfile | null> {
  clearLegacySession();
  return getCurrentUser();
}

export async function clearUser(): Promise<void> {
  try {
    await logout();
  } finally {
    clearLegacySession();
  }
}

function isUserProfile(value: unknown): value is UserProfile {
  if (!value || typeof value !== "object") return false;
  const user = value as Record<string, unknown>;
  return (
    typeof user.id === "string" &&
    typeof user.email === "string" &&
    typeof user.academicYear === "string"
  );
}

function isAssessmentResult(value: unknown): value is AssessmentResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Record<string, unknown>;
  const scores = result.dimensionScores as Partial<DimensionScores> | undefined;
  return (
    typeof result.id === "string" &&
    typeof result.timestamp === "string" &&
    !!scores &&
    ["frequency", "reliance", "transparency", "ethics", "autonomy"].every(
      (key) => typeof scores[key as keyof DimensionScores] === "number"
    ) &&
    typeof result.persona === "string" &&
    typeof result.dominantWeakness === "string"
  );
}

function readLegacyValue<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Keeps previously saved browser records visible in the existing admin view. */
export function getAllStudentAssessmentRecords(): StudentAssessmentRecord[] {
  const users = readLegacyValue<Record<string, unknown>>(KEY_USERS, {});
  return Object.values(users).flatMap((value) => {
    if (!isUserProfile(value)) return [];
    const history = readLegacyValue<unknown>(keyHistory(value.id), []);
    if (!Array.isArray(history)) return [];
    const latest = [...history].reverse().find(isAssessmentResult);
    return latest ? [{ user: value, result: latest }] : [];
  });
}
