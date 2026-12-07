import { Client } from "pg";
import { getPool } from "./index.js";

export const ROBRUN_REALTIME_CHANNEL = "robrun_realtime";

export type RealtimeTopic =
  | "operations"
  | "raid"
  | "applications"
  | "treasury"
  | "shipments"
  | "roster"
  | "maps"
  | "season";

export interface RealtimeEvent {
  topic: RealtimeTopic;
  id?: number;
  ts: number;
}

type Listener = (event: RealtimeEvent) => void;

interface RealtimeState {
  listeners: Set<Listener>;
  listenerClient: Client | null;
  connectingPromise: Promise<void> | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
}

const globalKey = "__robrunRealtimeState" as const;
const g = globalThis as unknown as Record<string, RealtimeState | undefined>;
const state: RealtimeState = g[globalKey] ?? {
  listeners: new Set<Listener>(),
  listenerClient: null,
  connectingPromise: null,
  reconnectTimer: null,
};
g[globalKey] = state;

/**
 * Emits a lightweight PostgreSQL NOTIFY event so connected web SSE clients refresh immediately.
 */
export async function emitRealtimeEvent(
  event: Omit<RealtimeEvent, "ts"> & { ts?: number }
): Promise<void> {
  try {
    const payload: RealtimeEvent = {
      topic: event.topic,
      id: event.id,
      ts: event.ts ?? Date.now(),
    };
    await getPool().query("SELECT pg_notify($1, $2)", [
      ROBRUN_REALTIME_CHANNEL,
      JSON.stringify(payload),
    ]);
  } catch {
    // Non-fatal: primary DB mutation already succeeded; UI also refreshes on focus.
  }
}

async function ensureListenerConnected(): Promise<void> {
  if (state.listenerClient || state.connectingPromise) {
    return state.connectingPromise ?? undefined;
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return;

  state.connectingPromise = (async () => {
    const client = new Client({ connectionString });
    client.on("notification", (msg) => {
      if (msg.channel !== ROBRUN_REALTIME_CHANNEL || !msg.payload) return;
      try {
        const parsed = JSON.parse(msg.payload) as RealtimeEvent;
        for (const fn of state.listeners) {
          try {
            fn(parsed);
          } catch {
            // Ignore subscriber errors
          }
        }
      } catch {
        // Ignore malformed payloads
      }
    });

    const scheduleReconnect = () => {
      if (state.listenerClient === client) {
        state.listenerClient = null;
      }
      client.end().catch(() => {});
      if (state.listeners.size > 0 && !state.reconnectTimer) {
        state.reconnectTimer = setTimeout(() => {
          state.reconnectTimer = null;
          void ensureListenerConnected();
        }, 3000);
      }
    };

    client.on("error", scheduleReconnect);
    client.on("end", scheduleReconnect);

    try {
      await client.connect();
      await client.query(`LISTEN ${ROBRUN_REALTIME_CHANNEL}`);
      state.listenerClient = client;
    } catch {
      scheduleReconnect();
    } finally {
      state.connectingPromise = null;
    }
  })();

  return state.connectingPromise;
}

/**
 * Subscribes to PostgreSQL LISTEN/NOTIFY realtime events using a single shared client per process.
 */
export function subscribeRealtimeEvents(listener: Listener): () => void {
  state.listeners.add(listener);
  void ensureListenerConnected();

  return () => {
    state.listeners.delete(listener);
    if (state.listeners.size === 0) {
      if (state.reconnectTimer) {
        clearTimeout(state.reconnectTimer);
        state.reconnectTimer = null;
      }
      if (state.listenerClient) {
        const client = state.listenerClient;
        state.listenerClient = null;
        client.end().catch(() => {});
      }
    }
  };
}
