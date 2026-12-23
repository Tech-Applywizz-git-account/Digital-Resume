/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Render API origin in production, e.g. https://digital-resume-api.onrender.com */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
