/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_RENDER_BRIDGE_URL?: string;
  readonly VITE_APP_VERSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
