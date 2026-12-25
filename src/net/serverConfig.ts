// Where the game looks for its StrongBow game server. Priority:
//   1. what the player typed on the title screen (saved in localStorage)
//   2. VITE_GAME_SERVER_URL from .env (build-time default)
//   3. ws://localhost:8080  (dev only — static production builds stay offline)
// This lets you ship ONE client build and have each friend point it at the host.

const env = import.meta.env;

const DEFAULT_SERVER_URL: string = (env.VITE_GAME_SERVER_URL as string | undefined) || 'ws://localhost:8080';
const LS_KEY = 'sb_server_url';

export const MULTIPLAYER_ENABLED: boolean = env.VITE_MULTIPLAYER !== '0';

function savedServerUrl(): string | null {
  try {
    const v = localStorage.getItem(LS_KEY);
    return v && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

/** The server URL the client should connect to (player override wins). */
export function getServerUrl(): string {
  return savedServerUrl() || DEFAULT_SERVER_URL;
}

/**
 * True when the client should open sockets or health-check the game server.
 * Static kiosk / production builds stay silent unless the player saved a URL
 * or the build was given an explicit VITE_GAME_SERVER_URL. Dev still probes
 * localhost so local multiplayer keeps working.
 */
export function shouldReachGameServer(): boolean {
  if (!MULTIPLAYER_ENABLED) return false;
  if (savedServerUrl()) return true;
  if (env.VITE_GAME_SERVER_URL) return true;
  return !!env.DEV;
}

/** Persist the player's chosen server address (empty clears the override). */
export function setServerUrl(url: string): void {
  try {
    const v = (url || '').trim();
    if (v) localStorage.setItem(LS_KEY, v);
    else localStorage.removeItem(LS_KEY);
  } catch {
    /* localStorage unavailable — fall back to the default */
  }
}
