import type { DB } from '../db/index.ts';
import type { NodeIdentity, IpcResponse, DaemonStatus, IpcPushEvent, NodeInfo } from '../shared/types.ts';
import { NodeRepository } from '../db/repositories/NodeRepository.ts';
import { ShareRepository } from '../db/repositories/ShareRepository.ts';
import { SpaceRepository } from '../db/repositories/SpaceRepository.ts';
import { ConfigRepository } from '../db/repositories/ConfigRepository.ts';
import type { PeerManager } from '../peer/PeerManager.ts';
import type { SyncEngine } from '../sync/SyncEngine.ts';
import type { RelayClient } from './relay-client.ts';
import { shortNodeId, nodeUri } from '../crypto/identity.ts';
import { randomUUID } from 'crypto';
import { log } from './logger.ts';

const VERSION = '0.2.0';

function ok<T>(data: T): IpcResponse<T> {
  return { ok: true, data };
}
function err(msg: string): IpcResponse<never> {
  return { ok: false, error: msg };
}

export class IpcServer {
  private server: ReturnType<typeof Bun.serve> | null = null;
  private pushClients = new Set<ServerWebSocket<unknown>>();
  private startedAt = Date.now();
  private relayClient: RelayClient | null = null;

  private nodeRepo: NodeRepository;
  private shareRepo: ShareRepository;
  private spaceRepo: SpaceRepository;
  private configRepo: ConfigRepository;

  constructor(
    private db: DB,
    private identity: NodeIdentity,
    private peerManager: PeerManager,
    private syncEngine: SyncEngine,
    private port: number = 7700,
  ) {
    this.nodeRepo = new NodeRepository(db);
    this.shareRepo = new ShareRepository(db);
    this.spaceRepo = new SpaceRepository(db);
    this.configRepo = new ConfigRepository(db);
  }

  setRelayClient(rc: RelayClient): void {
    this.relayClient = rc;
  }

  start(): void {
    const self = this;

    this.server = Bun.serve({
      port: this.port,
      hostname: '127.0.0.1',
      fetch: async (req, server) => {
        // WebSocket upgrade for /events
        const url = new URL(req.url);
        if (url.pathname === '/events' && req.headers.get('upgrade') === 'websocket') {
          if (server.upgrade(req, { data: undefined })) return undefined;
        }
        return self.handleRequest(req);
      },
      websocket: {
        open(ws) {
          self.pushClients.add(ws);
          log.debug('IPC: push client connected');
        },
        close(ws) {
          self.pushClients.delete(ws);
        },
        message() {},
      },
    });

    log.info(`IPC: listening on 127.0.0.1:${this.port}`);
  }

  push(event: IpcPushEvent): void {
    const data = JSON.stringify(event);
    for (const ws of this.pushClients) {
      ws.send(data);
    }
  }

  private async handleRequest(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const method = req.method.toUpperCase();
    const path = url.pathname;

    const headers = {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    };

    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers });

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    try {
      // ─── Status ─────────────────────────────────────────────────────────
      if (method === 'GET' && path === '/status') {
        const status = await this.getStatus();
        return json(ok(status));
      }

      // ─── Shutdown ────────────────────────────────────────────────────────
      if (method === 'POST' && path === '/shutdown') {
        setTimeout(() => process.exit(0), 100);
        return json(ok({ shutdown: true }));
      }

      // ─── Nodes ───────────────────────────────────────────────────────────
      if (method === 'GET' && path === '/nodes') {
        const filter = url.searchParams.get('filter');
        let rows = await this.nodeRepo.findAll();
        if (filter === 'lan') {
          rows = rows.filter(n => !n.relayKnown);
        } else if (filter === 'internet') {
          rows = rows.filter(n => n.relayKnown);
        } else if (filter === 'owner') {
          rows = rows.filter(n => n.ownerKeyHash === this.identity.ownerKeyHash);
        }
        const connectedIds = new Set(this.peerManager.getConnectedNodeIds());
        const nodes: NodeInfo[] = rows.map(n => ({
          ...n,
          online: connectedIds.has(n.id),
          isOwner: n.ownerKeyHash === this.identity.ownerKeyHash,
        }));
        return json(ok(nodes));
      }

      if (method === 'POST' && path === '/trust') {
        const body = await req.json() as { nodeId: string };
        await this.nodeRepo.setTrusted(body.nodeId, true);
        return json(ok({ trusted: body.nodeId }));
      }

      if (method === 'POST' && path === '/forget') {
        const body = await req.json() as { nodeId: string };
        this.peerManager.disconnect(body.nodeId);
        await this.nodeRepo.remove(body.nodeId);
        return json(ok({ removed: body.nodeId }));
      }

      if (method === 'POST' && path === '/sync') {
        const body = await req.json() as { nodeId?: string };
        const nodeIds = body.nodeId
          ? [body.nodeId]
          : this.peerManager.getConnectedNodeIds();
        for (const nodeId of nodeIds) {
          this.syncEngine.onPeerConnected(nodeId);
        }
        return json(ok({ triggered: nodeIds.length }));
      }

      if (method === 'GET' && path === '/code') {
        const relayUrl = await this.configRepo.get('relay');
        return json(ok({
          short: shortNodeId(this.identity.nodeId),
          uri: nodeUri(this.identity.nodeId, relayUrl),
          nodeId: this.identity.nodeId,
        }));
      }

      if (method === 'POST' && path === '/lookup') {
        if (!this.relayClient) return json(err('Relay not configured'));
        const body = await req.json() as { code: string };
        const code = body.code.trim();
        // Support short code (SM-XXXX-XXXX) or full URI (syncmesh://nodeId@relay)
        let nodeId = code;
        if (code.startsWith('syncmesh://')) {
          nodeId = code.replace('syncmesh://', '').split('@')[0] ?? code;
        } else if (code.startsWith('SM-')) {
          // Short code — require relay to expand; not reversible without relay
          return json(err('Short codes require relay lookup — full URI or node ID needed'));
        }
        const entry = await this.relayClient.lookupNode(nodeId);
        if (!entry) return json(err('Node not found on relay'));
        return json(ok({ nodeId: entry.nodeId, name: entry.name, ip: entry.ip }));
      }

      if (method === 'POST' && path === '/connect') {
        const body = await req.json() as { code: string };
        // Relay lookup — handled by relay-client in Phase 2
        return json(err('Relay lookup not yet implemented'));
      }

      // ─── Shares ──────────────────────────────────────────────────────────
      if (method === 'GET' && path === '/shares') {
        const shares = await this.shareRepo.findAll();
        return json(ok(shares));
      }

      if (method === 'POST' && path === '/share') {
        const body = await req.json() as {
          localPath: string;
          name?: string;
          targets?: string[];
        };
        const { statSync } = await import('fs');
        let type: 'file' | 'folder' = 'folder';
        try {
          type = statSync(body.localPath).isFile() ? 'file' : 'folder';
        } catch {}
        const name = body.name ?? body.localPath.split('/').pop() ?? 'share';
        const share = await this.shareRepo.create({ localPath: body.localPath, name, type });
        if (body.targets) {
          for (const nodeId of body.targets) {
            await this.shareRepo.addTarget(share.id, nodeId);
          }
        }
        return json(ok({ id: share.id, name: share.name }));
      }

      if (method === 'POST' && path === '/unshare') {
        const body = await req.json() as { shareId: string };
        await this.shareRepo.remove(body.shareId);
        return json(ok({ removed: body.shareId }));
      }

      if (method === 'POST' && path === '/share/target') {
        const body = await req.json() as { shareId: string; nodeId: string };
        await this.shareRepo.addTarget(body.shareId, body.nodeId);
        return json(ok({ added: body.nodeId }));
      }

      if (method === 'POST' && path === '/share/untarget') {
        const body = await req.json() as { shareId: string; nodeId: string };
        await this.shareRepo.removeTarget(body.shareId, body.nodeId);
        return json(ok({ removed: body.nodeId }));
      }

      if (method === 'POST' && path === '/pull') {
        const body = await req.json() as { nodeId: string; shareId: string };
        this.syncEngine.onPeerConnected(body.nodeId);
        return json(ok({ triggered: body.nodeId }));
      }

      // ─── Collab Spaces ───────────────────────────────────────────────────
      if (method === 'GET' && path === '/spaces') {
        const spaces = await this.spaceRepo.findAll();
        return json(ok(spaces));
      }

      if (method === 'POST' && path === '/spaces') {
        const body = await req.json() as {
          name: string;
          members: Array<{ nodeId: string; permission: 'read' | 'write' | 'admin' }>;
        };
        const syncsDir = process.env['SYNCMESH_SYNCS_DIR'] ??
          `${process.env['HOME'] ?? '~'}/syncs`;
        const localPath = `${syncsDir}/ext/${body.name}`;
        const { mkdirSync } = await import('fs');
        mkdirSync(localPath, { recursive: true });
        const space = await this.spaceRepo.create({
          name: body.name,
          localPath,
          createdBy: this.identity.nodeId,
        });
        for (const member of body.members) {
          await this.spaceRepo.addMember(space.id, member.nodeId, member.permission);
        }
        return json(ok({ id: space.id, name: space.name, localPath: space.localPath }));
      }

      // DELETE /spaces/:id
      const spaceDeleteMatch = path.match(/^\/spaces\/([^/]+)$/);
      if (method === 'DELETE' && spaceDeleteMatch) {
        const spaceId = spaceDeleteMatch[1]!;
        await this.spaceRepo.remove(spaceId);
        return json(ok({ deleted: spaceId }));
      }

      // POST /spaces/:id/members
      const spaceMembersMatch = path.match(/^\/spaces\/([^/]+)\/members$/);
      if (method === 'POST' && spaceMembersMatch) {
        const spaceId = spaceMembersMatch[1]!;
        const body = await req.json() as { nodeId: string; permission: 'read' | 'write' | 'admin' };
        await this.spaceRepo.addMember(spaceId, body.nodeId, body.permission);
        return json(ok({ added: body.nodeId }));
      }

      // DELETE /spaces/:id/members/:nodeId
      const spaceMemberDeleteMatch = path.match(/^\/spaces\/([^/]+)\/members\/([^/]+)$/);
      if (method === 'DELETE' && spaceMemberDeleteMatch) {
        const spaceId = spaceMemberDeleteMatch[1]!;
        const nodeId = spaceMemberDeleteMatch[2]!;
        await this.spaceRepo.removeMember(spaceId, nodeId);
        return json(ok({ removed: nodeId }));
      }

      // PATCH /spaces/:id/members/:nodeId
      if (method === 'PATCH' && spaceMemberDeleteMatch) {
        const spaceId = spaceMemberDeleteMatch[1]!;
        const nodeId = spaceMemberDeleteMatch[2]!;
        const body = await req.json() as { permission: 'read' | 'write' | 'admin' };
        await this.spaceRepo.updateMemberPermission(spaceId, nodeId, body.permission);
        return json(ok({ updated: nodeId }));
      }

      // POST /spaces/:id/leave
      const spaceLeaveMatch = path.match(/^\/spaces\/([^/]+)\/leave$/);
      if (method === 'POST' && spaceLeaveMatch) {
        const spaceId = spaceLeaveMatch[1]!;
        await this.spaceRepo.removeMember(spaceId, this.identity.nodeId);
        return json(ok({ left: spaceId }));
      }

      // ─── Config ──────────────────────────────────────────────────────────
      if (method === 'GET' && path === '/config') {
        const all = await this.configRepo.getAll();
        return json(ok(all));
      }

      if (method === 'POST' && path === '/config/set') {
        const body = await req.json() as { key: string; value: string };
        await this.configRepo.set(body.key, body.value);
        return json(ok({ key: body.key, value: body.value }));
      }

      // Dynamic POST /config/:key  (Settings page sends body { value })
      const configKeyMatch = path.match(/^\/config\/([^/]+)$/);
      if (method === 'POST' && configKeyMatch) {
        const key = configKeyMatch[1]!;
        const body = await req.json() as { value: string };
        await this.configRepo.set(key, body.value);
        return json(ok({ key, value: body.value }));
      }

      // ─── Relay ───────────────────────────────────────────────────────────
      if (method === 'GET' && path === '/relay') {
        const configs = await this.configRepo.getRelayConfigs();
        return json(ok(configs));
      }

      if (method === 'POST' && path === '/relay/join') {
        const body = await req.json() as { code: string };
        // Phase 2 — relay invite resolution
        return json(err('Relay join not yet implemented'));
      }

      if (method === 'POST' && path === '/relay/leave') {
        const body = await req.json() as { relayId: string };
        await this.configRepo.removeRelay(body.relayId);
        return json(ok({ left: body.relayId }));
      }

      return json(err('Not found'), 404);
    } catch (e) {
      log.error(`IPC: handler error: ${e}`);
      return json(err(String(e)), 500);
    }
  }

  private async getStatus(): Promise<DaemonStatus> {
    const relayConfig = await this.configRepo.getPrimaryRelay();
    return {
      running: true,
      nodeId: this.identity.nodeId,
      nodeName: this.identity.nodeName,
      publicKey: this.identity.publicKey,
      version: VERSION,
      peersOnline: this.peerManager.getConnectionCount(),
      activeShares: (await this.shareRepo.findAll()).length,
      bytesTransferred: 0,
      uptime: Date.now() - this.startedAt,
      relayConnected: false,
      relayUrl: relayConfig?.url ?? null,
    };
  }

  stop(): void {
    this.server?.stop();
    log.info('IPC: stopped');
  }
}

// Type helper for Bun WS
type ServerWebSocket<T> = import('bun').ServerWebSocket<T>;
