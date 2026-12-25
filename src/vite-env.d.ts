/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_AI_USE_PROXY?: string;
  readonly VITE_AI_PROVIDER?: string;
  readonly VITE_OPENAI_API_KEY?: string;
  readonly VITE_ANTHROPIC_API_KEY?: string;
  readonly VITE_XAI_API_KEY?: string;
  readonly VITE_GAME_SERVER_URL?: string;
  readonly VITE_MULTIPLAYER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
