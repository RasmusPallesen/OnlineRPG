import type { ApiErrorBody, Appearance, AuthResponse, CharacterModel, CharacterSummary, ClientContent, MeResponse, ServersResponse } from "@onlinerpg/shared";

const TOKEN_KEY = "onlinerpg.token";

/**
 * API'et ligger på samme adresse som spilserveren. Normalt er det samme
 * domæne som siden (i udvikling sender Vite /api videre til serveren).
 */
function apiBase(): string {
  const server = import.meta.env.VITE_SERVER_URL;
  return server ? server.replace(/^ws/, "http").replace(/\/$/, "") : "";
}

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${apiBase()}/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError(0, "Kunne ikke kontakte serveren. Kører den?");
  }
  // 502–504 kommer fra en proxy foran spilserveren, når den er nede.
  if (res.status >= 502 && res.status <= 504) {
    throw new ApiRequestError(res.status, "Kunne ikke kontakte serveren. Prøv igen om lidt.");
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as T | ApiErrorBody | null;
  if (!res.ok) {
    const message = (data as ApiErrorBody | null)?.error ?? `Serverfejl (${res.status}).`;
    throw new ApiRequestError(res.status, message);
  }
  return data as T;
}

export const api = {
  async register(username: string, password: string) {
    const res = await request<AuthResponse>("POST", "/auth/register", { username, password });
    setToken(res.token);
    return res;
  },
  async login(username: string, password: string) {
    const res = await request<AuthResponse>("POST", "/auth/login", { username, password });
    setToken(res.token);
    return res;
  },
  async logout() {
    await request<void>("POST", "/auth/logout").catch(() => {});
    setToken(null);
  },
  me: () => request<MeResponse>("GET", "/me"),
  servers: () => request<ServersResponse>("GET", "/servers"),
  /** NPC'er og quests, som de er i databasen lige nu. */
  content: () => request<ClientContent>("GET", "/content"),
  createCharacter: (name: string, model: CharacterModel, appearance: Appearance) =>
    request<CharacterSummary>("POST", "/characters", { name, model, appearance }),
  deleteCharacter: (id: number) => request<void>("DELETE", `/characters/${id}`),
};
