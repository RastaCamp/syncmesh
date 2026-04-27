#!/usr/bin/env bun
/**
 * SyncMesh Public Relay Server
 *
 * Provides internet-level node discovery without a central database.
 * Nodes register with their public IP/port and are discoverable by
 * ownerKeyHash (same owner → automatic sibling discovery).
 *
 * Routes:
 *   POST /register          - register / heartbeat a node
 *   GET  /nodes             - list nodes by owner key hash (sibling discovery)
 *   GET  /node/:id          - look up a single node by nodeId (share code resolution)
 *   GET  /health            - liveness probe
 *
 * Admin routes (require RELAY_ADMIN_KEY env var):
 *   GET  /admin/stats       - registry stats
 *   GET  /admin/nodes       - all registered nodes
 *   DELETE /admin/node/:id  - remove a node
 *
 * Invite-only mode: set RELAY_REQUIRE_INVITE=1. Nodes must supply a valid
 * invite code from RELAY_INVITE_CODES (comma-separated) to register.
 */

interface NodeEntry {
  nodeId: string;
  name: string;
  ownerKeyHash: string;
  publicKey: string;
  ip: string;
  port: number;
  lastHeartbeat: number;
  registeredAt: number;
  inviteCode: string | null;
}

const TTL_MS = 5 * 60 * 1_000;      // 5 min — node assumed offline
const PURGE_INTERVAL_MS = 10 * 60 * 1_000; // 10 min — GC interval
const PORT = Number(process.env['PORT'] ?? 7703);
const ADMIN_KEY = process.env['RELAY_ADMIN_KEY'] ?? null;
const REQUIRE_INVITE = process.env['RELAY_REQUIRE_INVITE'] === '1';
const INVITE_CODES = new Set(
  (process.env['RELAY_INVITE_CODES'] ?? '').split(',').map(s => s.trim()).filter(Boolean),
);

// Rate limiting: per-IP request bucket
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 60;
const rateBuckets = new Map<string, { count: number; windowStart: number }>();

function checkRate(ip: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now - bucket.windowStart > RATE_LIMIT_WINDOW_MS) {
    rateBuckets.set(ip, { count: 1, windowStart: now });
    return true;
  }
  bucket.count++;
  return bucket.count <= RATE_LIMIT_MAX;
}

// In-memory registry
const registry = new Map<string, NodeEntry>();

function purgeExpired(): void {
  const cutoff = Date.now() - TTL_MS;
  let removed = 0;
  for (const [id, entry] of registry) {
    if (entry.lastHeartbeat < cutoff) {
      registry.delete(id);
      removed++;
    }
  }
  if (removed > 0) {
    console.log(`[relay] purged ${removed} expired node(s), registry size: ${registry.size}`);
  }
}

setInterval(purgeExpired, PURGE_INTERVAL_MS);

// ─── Response helpers ─────────────────────────────────────────────────────────

const HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function ok<T>(data: T, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, ...data as object }), { status, headers: HEADERS });
}

function err(message: string, status = 400): Response {
  return new Response(JSON.stringify({ ok: false, error: message }), { status, headers: HEADERS });
}

function toPublic(entry: NodeEntry) {
  return {
    nodeId: entry.nodeId,
    name: entry.name,
    ip: entry.ip,
    port: entry.port,
    publicKey: entry.publicKey,
    lastHeartbeat: entry.lastHeartbeat,
  };
}

// ─── Admin auth ───────────────────────────────────────────────────────────────

function checkAdmin(req: Request): boolean {
  if (!ADMIN_KEY) return false;
  const auth = req.headers.get('Authorization') ?? '';
  return auth === `Bearer ${ADMIN_KEY}`;
}

// ─── Request handler ──────────────────────────────────────────────────────────

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const method = req.method.toUpperCase();
  const path = url.pathname;

  // Get real IP (behind proxy)
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    '0.0.0.0';

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: HEADERS });
  }

  if (!checkRate(ip)) {
    return err('Rate limit exceeded', 429);
  }

  // ─── Health ────────────────────────────────────────────────────────────────
  if (method === 'GET' && path === '/health') {
    return ok({ status: 'ok', nodes: registry.size, ts: Date.now() });
  }

  // ─── Register / Heartbeat ─────────────────────────────────────────────────
  if (method === 'POST' && path === '/register') {
    let body: {
      nodeId: string;
      name: string;
      ownerKeyHash: string;
      publicKey: string;
      port: number;
      inviteCode?: string;
    };
    try {
      body = await req.json() as typeof body;
    } catch {
      return err('Invalid JSON');
    }

    if (!body.nodeId || !body.ownerKeyHash || !body.publicKey || !body.port) {
      return err('Missing required fields: nodeId, ownerKeyHash, publicKey, port');
    }

    if (REQUIRE_INVITE) {
      if (!body.inviteCode || !INVITE_CODES.has(body.inviteCode)) {
        return err('Invalid or missing invite code', 403);
      }
    }

    const existing = registry.get(body.nodeId);
    const now = Date.now();

    registry.set(body.nodeId, {
      nodeId: body.nodeId,
      name: body.name ?? body.nodeId.slice(0, 8),
      ownerKeyHash: body.ownerKeyHash,
      publicKey: body.publicKey,
      ip,
      port: body.port,
      lastHeartbeat: now,
      registeredAt: existing?.registeredAt ?? now,
      inviteCode: body.inviteCode ?? null,
    });

    console.log(`[relay] registered ${body.name ?? body.nodeId} from ${ip}:${body.port}`);
    return ok({ ip, nodeId: body.nodeId, registered: !existing });
  }

  // ─── List nodes by ownerKeyHash ────────────────────────────────────────────
  if (method === 'GET' && path === '/nodes') {
    const owner = url.searchParams.get('owner');
    const exclude = url.searchParams.get('exclude');
    if (!owner) return err('?owner= required');

    const cutoff = Date.now() - TTL_MS;
    const results = [...registry.values()]
      .filter(n => n.ownerKeyHash === owner && n.nodeId !== exclude && n.lastHeartbeat >= cutoff)
      .map(toPublic);

    return ok({ nodes: results });
  }

  // ─── Look up single node ───────────────────────────────────────────────────
  const nodeMatch = path.match(/^\/node\/([^/]+)$/);
  if (method === 'GET' && nodeMatch) {
    const nodeId = nodeMatch[1]!;
    const entry = registry.get(nodeId);
    if (!entry) return err('Node not found', 404);
    const cutoff = Date.now() - TTL_MS;
    if (entry.lastHeartbeat < cutoff) return err('Node offline', 404);
    return ok(toPublic(entry));
  }

  // ─── Admin routes ──────────────────────────────────────────────────────────
  if (path.startsWith('/admin/')) {
    if (!checkAdmin(req)) return err('Unauthorized', 401);

    if (method === 'GET' && path === '/admin/stats') {
      const cutoff = Date.now() - TTL_MS;
      const online = [...registry.values()].filter(n => n.lastHeartbeat >= cutoff).length;
      return ok({ total: registry.size, online, rateTracked: rateBuckets.size });
    }

    if (method === 'GET' && path === '/admin/nodes') {
      return ok({ nodes: [...registry.values()] });
    }

    const adminNodeMatch = path.match(/^\/admin\/node\/([^/]+)$/);
    if (method === 'DELETE' && adminNodeMatch) {
      const nodeId = adminNodeMatch[1]!;
      const existed = registry.delete(nodeId);
      return ok({ deleted: existed });
    }
  }

  return err('Not found', 404);
}

// ─── Server ───────────────────────────────────────────────────────────────────

Bun.serve({
  port: PORT,
  hostname: '0.0.0.0',
  fetch: handle,
});

console.log(`[relay] SyncMesh relay server listening on :${PORT}`);
console.log(`[relay] invite-only: ${REQUIRE_INVITE}, admin key: ${ADMIN_KEY ? 'set' : 'none'}`);
