import { useSyncExternalStore } from "react";

export interface ChatLine {
  id: number;
  from: string | null;
  text: string;
}

export type ConnectionStatus = "idle" | "connecting" | "connected" | "error";

export interface GameUiState {
  status: ConnectionStatus;
  error: string | null;
  playerName: string | null;
  zoneId: string | null;
  playerCount: number;
  fps: number;
  drawCalls: number;
  /** Rundturstid til serveren i ms (null før første måling). */
  ping: number | null;
  /** Seneste korrektion af egen figur fra serveren (meter). */
  correction: number;
  chat: ChatLine[];
}

/**
 * Minimal store der bygger bro mellem spil-/netværkskoden og React.
 * Spilkoden kalder `setUiState`; React-komponenter læser med `useUiState`.
 */
let state: GameUiState = {
  status: "idle",
  error: null,
  playerName: null,
  zoneId: null,
  playerCount: 0,
  fps: 0,
  drawCalls: 0,
  ping: null,
  correction: 0,
  chat: [],
};
const listeners = new Set<() => void>();

export function setUiState(patch: Partial<GameUiState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function getUiState(): GameUiState {
  return state;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUiState<T>(selector: (s: GameUiState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

const MAX_CHAT_LINES = 60;
let chatId = 0;

export function addChatLine(from: string | null, text: string) {
  const chat = [...state.chat, { id: ++chatId, from, text }];
  setUiState({ chat: chat.slice(-MAX_CHAT_LINES) });
}
