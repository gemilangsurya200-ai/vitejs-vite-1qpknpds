import { useId, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { translations, type Language } from "../../data/translations";
import { ApiError, errorText } from "../../utils/api";

interface AdminLoginFormProps {
  /** Melempar error jika login gagal; pesannya ditampilkan di form. */
  onLoginSuccess: (username: string, password: string) => Promise<void>;
  onBack: () => void;
  language: Language;
}

const inputBase =
  "w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20";
const iconBase =
  "pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400";

export default function AdminLoginForm({ onLoginSuccess, onBack, language }: AdminLoginFormProps) {
  const copy = translations[language];
  const userId = useId();
  const pwId = useId();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    if (!username.trim() || !password) {
      setError(copy.adminSignInError);
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      await onLoginSuccess(username.trim(), password);
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === "INVALID_CREDENTIALS"
          ? copy.errorAdminInvalidCredentials
          : errorText(err, copy)
      );
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="mb-8">
        <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </span>
        <h2 className="font-display text-2xl font-bold text-slate-900">{copy.adminLoginTitle}</h2>
        <p className="mt-1 text-sm text-slate-500">{copy.adminLoginSubtitle}</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label htmlFor={userId} className="mb-1.5 block text-sm font-medium text-slate-700">
            {copy.adminUsername}
          </label>
          <div className="relative">
            <ShieldCheck className={iconBase} />
            <input
              id={userId}
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              className={`${inputBase} pr-3`}
            />
          </div>
        </div>

        <div>
          <label htmlFor={pwId} className="mb-1.5 block text-sm font-medium text-slate-700">
            {copy.password}
          </label>
          <div className="relative">
            <Lock className={iconBase} />
            <input
              id={pwId}
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={`${inputBase} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? copy.hidePassword : copy.showPassword}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="group flex w-full items-center justify-center gap-2 rounded-lg bg-brand-gradient px-4 py-3 text-sm font-semibold text-white shadow-md shadow-primary-600/25 transition hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
        >
          {submitting ? copy.pleaseWait : copy.signIn}
          {!submitting && (
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          )}
        </button>
      </form>

      <button
        type="button"
        onClick={onBack}
        className="mt-6 inline-flex w-full items-center justify-center gap-2 text-sm font-semibold text-primary-600 hover:text-primary-700"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {copy.backToStudentLogin}
      </button>
    </div>
  );
}
