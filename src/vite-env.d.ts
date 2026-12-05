/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Alamat backend saat deploy, mis. https://ai-ethic-api.onrender.com (kosongkan saat development). */
  readonly VITE_API_URL?: string;
}
