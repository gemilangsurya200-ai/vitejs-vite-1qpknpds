import { useEffect, useState } from "react";
import AuthLayout from "./components/auth/AuthLayout";
import LoginForm from "./components/auth/LoginForm";
import RegisterForm, { type RegisterData } from "./components/auth/RegisterForm";
import AdminLoginForm from "./components/auth/AdminLoginForm";
import AssessmentWizard from "./components/assessment/AssessmentWizard";
import Dashboard from "./pages/Dashboard";
import AdminDashboardView from "./pages/AdminDashboardView";
import { translations, type Language } from "./data/translations";
import { api, ApiError, setUnauthorizedHandler } from "./utils/api";
import { removeLegacyLocalData } from "./utils/storage";
import {
  calculateDimensionScores,
  determinePersona,
  identifyWeakestDimension,
} from "./utils/scoringEngine";
import type { AssessmentAnswer, AssessmentResult, UserProfile } from "./types";

type View = "loading" | "auth" | "assessment" | "dashboard" | "admin";
type AuthMode = "login" | "register" | "admin";

const createId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const [view, setView] = useState<View>("loading");
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [language, setLanguage] = useState<Language>("id");
  const [notice, setNotice] = useState("");
  const copy = translations[language];

  const goToLogin = (mode: AuthMode = "login") => {
    setUser(null);
    setResult(null);
    setAuthMode(mode);
    setView("auth");
  };

  /** Setelah login/daftar: ke dashboard jika sudah pernah asesmen, jika belum ke asesmen. */
  const enterAsStudent = async (profile: UserProfile) => {
    const { assessment } = await api.latestAssessment();
    setUser(profile);
    setResult(assessment);
    setView(assessment ? "dashboard" : "assessment");
  };

  /* ───────── Saat halaman dibuka: lanjutkan sesi (cookie) yang masih berlaku ───────── */
  useEffect(() => {
    removeLegacyLocalData();
    // Sesi ditolak server di tengah pemakaian (kedaluwarsa/akun dinonaktifkan) → kembali ke login
    setUnauthorizedHandler(() => {
      setNotice(translations[language].errorSessionExpired);
      goToLogin();
    });

    (async () => {
      // Tanyakan ke server siapa yang sedang login (cookie dikirim otomatis oleh browser)
      const [student, admin] = await Promise.allSettled([api.me(), api.adminMe()]);
      try {
        if (student.status === "fulfilled") {
          await enterAsStudent(student.value.user);
          return;
        }
        if (admin.status === "fulfilled") {
          setView("admin");
          return;
        }
        const networkDown = [student, admin].some(
          (r) => r.status === "rejected" && r.reason instanceof ApiError && r.reason.code === "NETWORK"
        );
        if (networkDown) setNotice(translations[language].errorNetwork);
        setView("auth");
      } catch (err) {
        if (err instanceof ApiError && err.code === "NETWORK") {
          setNotice(translations[language].errorNetwork);
        }
        setView("auth");
      }
    })();

    return () => setUnauthorizedHandler(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ───────── Login / daftar (error dilempar ke form untuk ditampilkan) ───────── */

  const handleLogin = async (identifier: string, password: string, remember: boolean) => {
    const { user: profile } = await api.login(identifier, password, remember);
    setNotice("");
    await enterAsStudent(profile);
  };

  const handleRegister = async (data: RegisterData) => {
    const { user: profile } = await api.register(data);
    setNotice("");
    setUser(profile);
    setResult(null);
    setView("assessment");
  };

  const handleAdminLogin = async (username: string, password: string) => {
    await api.adminLogin(username, password);
    setNotice("");
    setView("admin");
  };

  /** Keluar: minta server menghapus cookie sesi, lalu kembali ke halaman login. */
  const handleLogout = async () => {
    const wasAdmin = view === "admin";
    try {
      await (wasAdmin ? api.adminLogout() : api.logout());
    } catch {
      // Server tidak terjangkau: tetap kembali ke halaman login. Cookie akan kedaluwarsa sendiri.
    }
    setNotice("");
    goToLogin(wasAdmin ? "admin" : "login");
  };

  /* ───────── Asesmen selesai: hitung skor, tampilkan, simpan ke server ───────── */

  const handleAssessmentComplete = async (answers: AssessmentAnswer[]) => {
    const dimensionScores = calculateDimensionScores(answers);
    const { persona } = determinePersona(dimensionScores);
    const dominantWeakness = identifyWeakestDimension(dimensionScores);

    // Tampilkan hasil langsung, tanpa menunggu server
    const localResult: AssessmentResult = {
      id: createId(),
      timestamp: new Date().toISOString(),
      dimensionScores,
      persona,
      dominantWeakness,
    };
    setResult(localResult);
    setView("dashboard");

    try {
      const { assessment } = await api.saveAssessment({
        answers,
        dimensionScores,
        persona,
        dominantWeakness,
      });
      setResult(assessment);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setNotice(translations[language].saveAssessmentFailed);
      }
    }
  };

  /* ───────── Render ───────── */

  const noticeBanner = notice ? (
    <div
      role="status"
      className="fixed inset-x-0 top-3 z-50 mx-auto flex w-[min(92vw,560px)] items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-lg"
    >
      <span>{notice}</span>
      <button
        type="button"
        onClick={() => setNotice("")}
        className="shrink-0 font-semibold text-amber-800 hover:text-amber-950"
      >
        {copy.dismiss}
      </button>
    </div>
  ) : null;

  if (view === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        {copy.loadingSession}
      </div>
    );
  }

  if (view === "admin") {
    return (
      <>
        {noticeBanner}
        <AdminDashboardView
          onLogout={handleLogout}
          language={language}
          onLanguageChange={setLanguage}
        />
      </>
    );
  }

  if (view === "auth" || !user) {
    return (
      <>
        {noticeBanner}
        <AuthLayout language={language} onLanguageChange={setLanguage}>
          {authMode === "login" && (
            <LoginForm
              onLoginSuccess={handleLogin}
              onSwitchToRegister={() => setAuthMode("register")}
              onAdminLogin={() => setAuthMode("admin")}
              language={language}
            />
          )}
          {authMode === "register" && (
            <RegisterForm
              onRegisterSuccess={handleRegister}
              onSwitchToLogin={() => setAuthMode("login")}
              language={language}
            />
          )}
          {authMode === "admin" && (
            <AdminLoginForm
              onLoginSuccess={handleAdminLogin}
              onBack={() => setAuthMode("login")}
              language={language}
            />
          )}
        </AuthLayout>
      </>
    );
  }

  if (view === "dashboard" && result) {
    return (
      <>
        {noticeBanner}
        <Dashboard
          user={user}
          result={result}
          onNewAssessment={() => setView("assessment")}
          onLogout={handleLogout}
          language={language}
          onLanguageChange={setLanguage}
        />
      </>
    );
  }

  return (
    <>
      {noticeBanner}
      <AssessmentWizard
        onComplete={handleAssessmentComplete}
        // Batal hanya tersedia jika sudah ada hasil sebelumnya untuk dikembalikan
        onCancel={result ? () => setView("dashboard") : undefined}
        language={language}
        onLanguageChange={setLanguage}
      />
    </>
  );
}
