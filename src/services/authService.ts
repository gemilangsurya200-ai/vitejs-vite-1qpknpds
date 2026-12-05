import apiClient, { ApiError } from "./apiClient";
import type { UserProfile } from "../types";

interface ApiUser {
  id: string;
  email: string | null;
  studentNumber: string | null;
  academicYear: string;
  fullName: string;
}

interface AuthResponse {
  success: true;
  data: { user: ApiUser };
}

function mapUser(user: ApiUser): UserProfile {
  return {
    id: user.id,
    email: user.email ?? user.studentNumber ?? "",
    academicYear: user.academicYear,
    fullName: user.fullName,
  };
}

export async function login(
  identifier: string,
  password: string
): Promise<UserProfile> {
  const response = await apiClient.post<AuthResponse>("/auth/login", {
    identifier,
    password,
  });
  return mapUser(response.data.user);
}

export async function register(input: {
  fullName: string;
  email: string;
  academicYear: string;
  password: string;
}): Promise<UserProfile> {
  const response = await apiClient.post<AuthResponse>("/auth/register", {
    fullName: input.fullName,
    identifier: input.email,
    academicLevel: input.academicYear,
    password: input.password,
  });
  return mapUser(response.data.user);
}

export async function logout(): Promise<void> {
  await apiClient.post<{ success: true }>("/auth/logout");
}

export async function getCurrentUser(): Promise<UserProfile | null> {
  try {
    const response = await apiClient.get<AuthResponse>("/auth/me");
    return mapUser(response.data.user);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}
