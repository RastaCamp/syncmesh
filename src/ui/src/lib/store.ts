import { writable, derived } from 'svelte/store';
import { ipc, subscribeEvents, type PushEvent } from './ipc.js';
import type { DaemonStatus, NodeInfo, ShareInfo } from '../../../shared/types.js';

// ─── Page routing ──────────────────────────────────────────────────────────
export type Page = 'dashboard' | 'nodes' | 'shares' | 'browse' | 'settings' | 'mycode' | 'addnode';
export const currentPage = writable<Page>('dashboard');

// ─── Data stores ────────────────────────────────────────────────────────────
export const status = writable<DaemonStatus | null>(null);
export const nodes = writable<NodeInfo[]>([]);
export const shares = writable<ShareInfo[]>([]);
export const syncing = writable(false);

// ─── Activity feed ──────────────────────────────────────────────────────────
export interface ActivityEntry {
  kind: 'sync' | 'connect' | 'discover' | 'warn' | 'error';
  message: string;
  detail: string;
  ts: number;
}
export const activity = writable<ActivityEntry[]>([]);

function addActivity(entry: ActivityEntry) {
  activity.update(a => [entry, ...a].slice(0, 30));
}

// ─── Toasts ─────────────────────────────────────────────────────────────────
export interface Toast {
  id: number;
  message: string;
  kind?: 'info' | 'success' | 'error';
}
let toastId = 0;
export const toasts = writable<Toast[]>([]);

export function showToast(message: string, kind: Toast['kind'] = 'info') {
  const id = ++toastId;
  toasts.update(t => [...t, { id, message, kind }]);
  setTimeout(() => toasts.update(t => t.filter(x => x.id !== id)), 2800);
}

// ─── Trust Request overlay ───────────────────────────────────────────────────
export interface PendingTrustReq {
  nodeId: string;
  name: string;
  publicKey: string;
}
export const pendingTrustRequests = writable<PendingTrustReq[]>([]);

// ─── Live event bridge ──────────────────────────────────────────────────────
export function initEventBus() {
  return subscribeEvents((e: PushEvent) => {
    if (e.type === 'SYNC_COMPLETE') {
      addActivity({ kind: 'sync', message: `Sync complete — ${e.resourceId}`, detail: `from ${e.nodeId}`, ts: Date.now() });
      showToast(`Sync complete — ${e.resourceId}`);
      void refreshAll();
    }
    if (e.type === 'NODE_DISCOVERED') {
      addActivity({ kind: 'discover', message: `Discovered ${e.name}`, detail: e.ip, ts: Date.now() });
      void refreshNodes();
    }
    if (e.type === 'TRUST_REQUEST') {
      addActivity({ kind: 'connect', message: `Trust request from ${e.name}`, detail: e.nodeId, ts: Date.now() });
      showToast(`Trust request from ${e.name}`);
      pendingTrustRequests.update(r => [...r, { nodeId: e.nodeId, name: e.name, publicKey: e.publicKey }]);
      void refreshNodes();
    }
    if (e.type === 'ACTIVITY') {
      addActivity({ kind: e.kind as ActivityEntry['kind'], message: e.message, detail: '', ts: e.ts });
    }
    if (e.type === 'STATUS_UPDATE') {
      void refreshStatus();
    }
  });
}

// ─── Data fetchers ──────────────────────────────────────────────────────────
export async function refreshStatus() {
  try { status.set(await ipc<DaemonStatus>('GET', '/status')); } catch { /* daemon offline */ }
}

export async function refreshNodes() {
  try { nodes.set(await ipc<NodeInfo[]>('GET', '/nodes')); } catch { /* ignore */ }
}

export async function refreshShares() {
  try { shares.set(await ipc<ShareInfo[]>('GET', '/shares')); } catch { /* ignore */ }
}

export async function refreshAll() {
  await Promise.all([refreshStatus(), refreshNodes(), refreshShares()]);
}

export async function triggerSyncAll() {
  syncing.set(true);
  try {
    await ipc('POST', '/sync', {});
    showToast('Sync triggered — all peers');
  } catch (err) {
    showToast(`Sync failed: ${err}`, 'error');
  } finally {
    setTimeout(() => syncing.set(false), 2800);
  }
}
