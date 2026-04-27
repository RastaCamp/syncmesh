const BASE = import.meta.env.DEV ? '/api' : 'http://127.0.0.1:7700';
const WS_BASE = import.meta.env.DEV ? '/events' : 'ws://127.0.0.1:7700/events';

export async function ipc<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json() as { ok: boolean; data?: T; error?: string };
  if (!json.ok) throw new Error(json.error ?? 'IPC error');
  return json.data as T;
}

export type PushEvent =
  | { type: 'SYNC_PROGRESS'; resourceId: string; nodeId: string; progress: number }
  | { type: 'SYNC_COMPLETE'; resourceId: string; nodeId: string }
  | { type: 'NODE_DISCOVERED'; nodeId: string; name: string; ip: string }
  | { type: 'TRUST_REQUEST'; nodeId: string; name: string; publicKey: string; relayUrl: string | null }
  | { type: 'ACTIVITY'; message: string; ts: number; kind: string }
  | { type: 'STATUS_UPDATE'; status: Record<string, unknown> };

type Listener = (e: PushEvent) => void;
const listeners = new Set<Listener>();
let ws: WebSocket | null = null;
let backoff = 1000;

function connect() {
  const url = typeof window !== 'undefined' ? `ws://${window.location.host}/events` : WS_BASE;
  ws = new WebSocket(url);

  ws.onmessage = (e) => {
    try {
      const data = JSON.parse(e.data) as PushEvent;
      listeners.forEach(fn => fn(data));
    } catch { /* ignore parse errors */ }
  };

  ws.onopen = () => { backoff = 1000; };

  ws.onclose = () => {
    ws = null;
    setTimeout(connect, backoff);
    backoff = Math.min(backoff * 2, 30_000);
  };

  ws.onerror = () => ws?.close();
}

export function subscribeEvents(fn: Listener): () => void {
  listeners.add(fn);
  if (!ws) connect();
  return () => listeners.delete(fn);
}
