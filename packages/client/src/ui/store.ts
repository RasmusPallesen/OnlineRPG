import { useSyncExternalStore } from "react";

export type ConnectionStatus = "idle" | "connecting" | "connected" | "error";

export interface GameUiState {
  status: ConnectionStatus;
  error: string | null;
  playerName: string | null;
  zoneId: string | null;
  playerCount: number;
  fps: number;
  drawCalls: number;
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
