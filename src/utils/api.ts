import type {
  AssessmentAnswer,
  AssessmentResult,
  StudentAssessmentRecord,
  UserProfile,
} from "../types";

/**
 * Penghubung frontend ke backend Express.
 *
 * Login memakai COOKIE httpOnly yang diatur backend. Frontend tidak menyimpan
 * token apa pun: browser otomatis mengirim cookie itu ke /api
 * (credentials: "include"), dan JavaScript tidak bisa membacanya.
 *
 * Saat development (npm run dev), alamat /api diteruskan Vite ke backend di
 * http://localhost:4000 (lihat vite.config.js), jadi VITE_API_URL tidak perlu diisi.
 * Saat deploy, isi VITE_API_URL dengan alamat backend, mis. https://ai-ethic-api.onrender.com
 */
const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

/** Kode error dari backend (lihat backend/src/http.ts), ditambah NETWORK jika server tak terjangkau. */
export type ApiErrorCode =
  | "VALIDATION"
  | "EMAIL_TAKEN"
  | "NIM_TAKEN"
  | "CONFLICT"
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_DISABLED"
  | "TOO_MANY_ATTEMPTS"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "SERVER_ERROR"
  | "NETWORK";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: ApiErrorCode,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Dipanggil saat sesi ditolak server di tengah pemakaian (mis. kedaluwarsa); App memakainya untuk kembali ke halaman login. */
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

async function request<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
  /** inSession: permintaan dari pengguna yang sedang login → jika sesi ditolak, kembali ke halaman login */
  options: { inSession?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
      method,
      headers,
      credentials: "include", // kirim cookie sesi
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Tidak dapat terhubung ke server.");
  }

  let data: { success?: boolean; code?: ApiErrorCode; message?: string } & Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    // respons bukan JSON (mis. backend belum jalan dan yang menjawab halaman HTML)
    throw new ApiError(res.status, res.status >= 500 || res.status === 404 ? "NETWORK" : "SERVER_ERROR", "Respons server tidak valid.");
  }

  if (!res.ok) {
    const code = data.code ?? (res.status >= 500 ? "SERVER_ERROR" : "VALIDATION");
    if (options.inSession && (res.status === 401 || code === "ACCOUNT_DISABLED")) {
      onUnauthorized?.();
    }
    throw new ApiError(res.status, code, data.message ?? "Permintaan gagal.");
  }
  return data as T;
}

/* ───────── Mahasiswa ───────── */

export interface RegisterPayload {
  fullName: string;
  identifier: string; // isi kolom "Email / NIM"
  academicLevel: string;
  password: string;
}

export const api = {
  register: (payload: RegisterPayload) =>
    request<{ user: UserProfile }>("POST", "/auth/register", payload),

  login: (identifier: string, password: string, remember: boolean) =>
    request<{ user: UserProfile }>("POST", "/auth/login", { identifier, password, remember }),

  logout: () => request<{ success: true }>("POST", "/auth/logout"),

  /** Mahasiswa yang sedang login (dipakai saat halaman dibuka). */
  me: () => request<{ user: UserProfile }>("GET", "/auth/me"),

  latestAssessment: () =>
    request<{ assessment: AssessmentResult | null }>("GET", "/assessments/latest", undefined, {
      inSession: true,
    }),

  saveAssessment: (payload: Omit<AssessmentResult, "id" | "timestamp"> & { answers: AssessmentAnswer[] }) =>
    request<{ assessment: AssessmentResult }>("POST", "/assessments", payload, { inSession: true }),

  /* ───────── Admin ───────── */

  adminLogin: (username: string, password: string) =>
    request<{ admin: AdminProfile }>("POST", "/admin/login", { username, password }),

  adminLogout: () => request<{ success: true }>("POST", "/admin/logout"),

  /** Admin yang sedang login (dipakai saat halaman dibuka). */
  adminMe: () => request<{ admin: AdminProfile }>("GET", "/admin/me"),

  adminStudents: () =>
    request<{ records: StudentAssessmentRecord[] }>("GET", "/admin/students", undefined, {
      inSession: true,
    }),
};

export interface AdminProfile {
  id: string;
  username: string;
  fullName: string;
}

/** Pesan error dalam bahasa yang sedang dipakai, berdasarkan kode dari backend. */
export function errorText(
  err: unknown,
  copy: {
    errorInvalidCredentials: string;
    errorEmailTaken: string;
    errorNimTaken: string;
    errorAccountDisabled: string;
    errorTooManyAttempts: string;
    errorSessionExpired: string;
    errorNetwork: string;
    errorServer: string;
  }
): string {
  if (!(err instanceof ApiError)) return copy.errorServer;
  switch (err.code) {
    case "INVALID_CREDENTIALS":
      return copy.errorInvalidCredentials;
    case "EMAIL_TAKEN":
      return copy.errorEmailTaken;
    case "NIM_TAKEN":
      return copy.errorNimTaken;
    case "ACCOUNT_DISABLED":
      return copy.errorAccountDisabled;
    case "TOO_MANY_ATTEMPTS":
      return copy.errorTooManyAttempts;
    case "UNAUTHORIZED":
      return copy.errorSessionExpired;
    case "NETWORK":
      return copy.errorNetwork;
    case "VALIDATION":
      return err.message; // pesan validasi dari server (bahasa Indonesia)
    default:
      return copy.errorServer;
  }
}
