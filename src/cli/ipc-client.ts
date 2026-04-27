const IPC_URL = `http://127.0.0.1:${process.env['SYNCMESH_IPC_PORT'] ?? '7700'}`;

export async function ipc<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${IPC_URL}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok && res.status !== 200) {
    throw new Error(`IPC ${method} ${path} → HTTP ${res.status}`);
  }
  const json = await res.json() as { ok: boolean; data?: T; error?: string };
  if (!json.ok) {
    throw new Error(json.error ?? 'Unknown IPC error');
  }
  return json.data as T;
}

export function ipcUrl(): string {
  return IPC_URL;
}
