/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set to "true" in the standalone single-file build (vite.single.config.ts). */
  readonly VITE_SINGLE_FILE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
