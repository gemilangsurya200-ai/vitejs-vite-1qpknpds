import { useEffect, useState } from "react";
import AuthLayout from "./components/auth/AuthLayout";
import LoginForm from "./components/auth/LoginForm";
import RegisterForm, { type RegisterData } from "./components/auth/RegisterForm";
import AssessmentWizard from "./components/assessment/AssessmentWizard";
import Dashboard from "./pages/Dashboard";
import AdminDashboardView from "./pages/AdminDashboardView";
import { translations, type Language } from "./data/translations";
import {
  clearUser,
  getLatestAssessment,
  getUser,
} from "./utils/storage";
import { login, register } from "./services/authService";
import { submitAssessment } from "./services/assessmentService";
import type { AssessmentAnswer, AssessmentResult, UserProfile } from "./types";

type View = "auth" | "assessment" | "dashboard" | "admin";
type AuthMode = "login" | "register";

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const [view, setView] = useState<View>("auth");
  const [isInitializing, setIsInitializing] = useState(true);
  const [appError, setAppError] = useState("");
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [language, setLanguage] = useState<Language>("id");

  useEffect(() => {
    let active = true;
    let hasAuthenticatedUser = false;

    const restoreSession = async () => {
      try {
        const profile = await getUser();
        if (!active) return;
        if (!profile) {
          setUser(null);
          setView("auth");
          return;
        }

        hasAuthenticatedUser = true;
        setUser(profile);
        const latest = await getLatestAssessment();
        if (!active) return;
        setResult(latest);
        setView(latest ? "dashboard" : "assessment");
      } catch (error) {
        if (active) {
          setAppError(
            error instanceof Error ? error.message : "Gagal memuat sesi."
          );
          setView(hasAuthenticatedUser ? "assessment" : "auth");
        }
      } finally {
        if (active) setIsInitializing(false);
      }
    };

    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const startSession = async (profile: UserProfile) => {
    setAppError("");
    try {
      const latest = await getLatestAssessment();
      setUser(profile);
      setResult(latest);
      setView(latest ? "dashboard" : "assessment");
    } catch (error) {
      setUser(profile);
      setResult(null);
      setView("assessment");
      setAppError(
        error instanceof Error ? error.message : "Gagal memuat riwayat asesmen."
      );
    }
  };

  const handleLogin = async (identifier: string, password: string) => {
    const profile = await login(identifier, password);
    await startSession(profile);
  };

  const handleAdminLogin = () => setView("admin");

  const handleRegister = async (data: RegisterData) => {
    const profile = await register(data);
    await startSession(profile);
  };

  const handleLogout = async () => {
    setAppError("");
    try {
      await clearUser();
    } catch (error) {
      setAppError(error instanceof Error ? error.message : "Gagal keluar.");
      return;
    }
    setUser(null);
    setResult(null);
    setAuthMode("login");
    setView("auth");
  };

  const handleAssessmentComplete = async (answers: AssessmentAnswer[]) => {
    const newResult = await submitAssessment(answers, language);
    setAppError("");
    setResult(newResult);
    setView("dashboard");
  };

  /* ───────── Render ───────── */

  if (isInitializing) {
    return (
      <AuthLayout language={language} onLanguageChange={setLanguage}>
        <p role="status" className="text-center text-sm text-slate-500">
          {translations[language].loadingSession}
        </p>
      </AuthLayout>
    );
  }

  if (view === "admin") {
    return (
      <AdminDashboardView
        onLogout={() => {
          setAuthMode("login");
          setView("auth");
        }}
        language={language}
        onLanguageChange={setLanguage}
      />
    );
  }

  if (view === "auth" || !user) {
    return (
      <AuthLayout language={language} onLanguageChange={setLanguage}>
        {appError && (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
            {appError}
          </p>
        )}
        {authMode === "login" ? (
          <LoginForm
            onLoginSuccess={handleLogin}
            onSwitchToRegister={() => setAuthMode("register")}
            onAdminLogin={handleAdminLogin}
            language={language}
          />
        ) : (
          <RegisterForm
            onRegisterSuccess={handleRegister}
            onSwitchToLogin={() => setAuthMode("login")}
            language={language}
          />
        )}
      </AuthLayout>
    );
  }

  if (view === "dashboard" && result) {
    return (
      <>
        {appError && (
          <p role="alert" className="fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600 shadow">
            {appError}
          </p>
        )}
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
      {appError && (
        <p role="alert" className="fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600 shadow">
          {appError}
        </p>
      )}
      <AssessmentWizard
        onComplete={handleAssessmentComplete}
        onCancel={result ? () => setView("dashboard") : undefined}
        language={language}
        onLanguageChange={setLanguage}
      />
    </>
  );
}