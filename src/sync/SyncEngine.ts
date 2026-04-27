import { EventEmitter } from 'events';
import {
  mkdirSync,
  writeFileSync,
  existsSync,
  readFileSync,
  createWriteStream,
} from 'fs';
import { join, dirname } from 'path';
import { eq, and } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { ManifestBuilder } from './ManifestBuilder.ts';
import { diffManifests } from './ISyncResource.ts';
import { MessageFactory } from '../peer/MessageFactory.ts';
import { hashFile } from '../crypto/identity.ts';
import type { PeerManager } from '../peer/PeerManager.ts';
import type { DB } from '../db/index.ts';
import { syncState, fileManifest } from '../db/schema.ts';
import type {
  PeerMessage,
  Manifest,
  ManifestFile,
  NodeInfo,
  ShareInfo,
  SpaceInfo,
  ResourceType,
} from '../shared/types.ts';
import { log } from '../daemon/logger.ts';

const CHUNK_SIZE = 65536; // 64KB

interface PendingTransfer {
  resourceId: string;
  relativePath: string;
  expectedHash: string;
  expectedSize: number;
  chunks: Buffer[];
  totalReceived: number;
  destinationPath: string;
}

export class SyncEngine extends EventEmitter {
  private manifestBuilder = new ManifestBuilder();
  private pendingTransfers = new Map<string, PendingTransfer>();
  private shares: ShareInfo[] = [];
  private spaces: SpaceInfo[] = [];
  private localNodeId = '';
  private syncsDir = '';

  constructor(
    private db: DB,
    private peerManager: PeerManager,
  ) {
    super();
  }

  configure(localNodeId: string, syncsDir: string): void {
    this.localNodeId = localNodeId;
    this.syncsDir = syncsDir;
  }

  setShares(shares: ShareInfo[]): void {
    this.shares = shares;
  }

  setSpaces(spaces: SpaceInfo[]): void {
    this.spaces = spaces;
  }

  // Called when a peer connects — initiate pull sync for all relevant resources
  onPeerConnected(nodeId: string): void {
    log.info(`SyncEngine: peer connected: ${nodeId}, initiating sync`);
    void this.syncPeerShares(nodeId);
    void this.syncPeerSpaces(nodeId);
  }

  private async syncPeerShares(nodeId: string): Promise<void> {
    for (const share of this.shares) {
      const isTarget = share.targets.some(t => t.nodeId === nodeId || t.nodeId === '*');
      if (!isTarget) continue;
      await this.requestManifest(nodeId, share.id, 'share');
    }
  }

  private async syncPeerSpaces(nodeId: string): Promise<void> {
    for (const space of this.spaces) {
      const isMember = space.members.some(m => m.nodeId === nodeId);
      if (!isMember) continue;
      await this.requestManifest(nodeId, space.id, 'space');
    }
  }

  private async requestManifest(
    nodeId: string,
    resourceId: string,
    resourceType: ResourceType,
  ): Promise<void> {
    await this.updateSyncState(resourceId, resourceType, nodeId, 'syncing');
    this.peerManager.send(nodeId, MessageFactory.manifestRequest(resourceId, resourceType));
  }

  handleMessage(fromNodeId: string, msg: PeerMessage): void {
    switch (msg.type) {
      case 'MANIFEST_REQUEST':
        void this.handleManifestRequest(fromNodeId, msg.resourceId, msg.resourceType);
        break;
      case 'MANIFEST':
        void this.handleManifestReceived(fromNodeId, msg.manifest);
        break;
      case 'FILE_REQUEST':
        void this.handleFileRequest(fromNodeId, msg.resourceId, msg.relativePath, msg.offset);
        break;
      case 'FILE_CHUNK':
        void this.handleFileChunk(fromNodeId, msg);
        break;
      case 'SYNC_COMPLETE':
        void this.handleSyncComplete(fromNodeId, msg.resourceId);
        break;
    }
  }

  // Serving side: build and send manifest
  private async handleManifestRequest(
    fromNodeId: string,
    resourceId: string,
    resourceType: ResourceType,
  ): Promise<void> {
    const localPath = this.resolveLocalPath(resourceId, resourceType);
    if (!localPath) {
      this.peerManager.send(fromNodeId, MessageFactory.error(`Resource not found: ${resourceId}`));
      return;
    }
    const name = this.resolveResourceName(resourceId, resourceType);
    const manifest = this.manifestBuilder.build(resourceId, name, resourceType, localPath);
    this.peerManager.send(fromNodeId, MessageFactory.manifest(manifest));
  }

  // Receiving side: diff and request needed files
  private async handleManifestReceived(
    fromNodeId: string,
    manifest: Manifest,
  ): Promise<void> {
    const { resourceId, resourceType } = manifest;
    const localManifestFiles = await this.getLocalManifest(resourceId);
    const needed = diffManifests(manifest.files, localManifestFiles);

    if (needed.length === 0) {
      await this.updateSyncState(resourceId, resourceType, fromNodeId, 'idle');
      this.peerManager.send(fromNodeId, MessageFactory.syncComplete(resourceId));
      log.info(`SyncEngine: already up-to-date for ${resourceId}`);
      return;
    }

    log.info(`SyncEngine: need ${needed.length} files from ${fromNodeId} for ${resourceId}`);
    for (const file of needed) {
      this.peerManager.send(fromNodeId, MessageFactory.fileRequest(resourceId, file.relativePath, 0));
    }
  }

  // Serving side: send file in chunks
  private async handleFileRequest(
    fromNodeId: string,
    resourceId: string,
    relativePath: string,
    offset: number,
  ): Promise<void> {
    const localPath = this.resolveLocalPath(resourceId, 'share') ??
                      this.resolveLocalPath(resourceId, 'space');
    if (!localPath) {
      this.peerManager.send(fromNodeId, MessageFactory.error(`Resource not found: ${resourceId}`));
      return;
    }

    // Check authorization
    if (!this.isNodeAuthorized(fromNodeId, resourceId)) {
      log.warn(`SyncEngine: unauthorized file request from ${fromNodeId} for ${resourceId}`);
      return;
    }

    const fullPath = join(localPath, relativePath);
    if (!existsSync(fullPath)) {
      this.peerManager.send(fromNodeId, MessageFactory.error(`File not found: ${relativePath}`));
      return;
    }

    const data = readFileSync(fullPath);
    let currentOffset = offset;

    while (currentOffset < data.length) {
      const end = Math.min(currentOffset + CHUNK_SIZE, data.length);
      const chunk = data.slice(currentOffset, end);
      const done = end >= data.length;
      this.peerManager.send(
        fromNodeId,
        MessageFactory.fileChunk(resourceId, relativePath, currentOffset, chunk.toString('base64'), done),
      );
      currentOffset = end;
    }

    if (data.length === 0) {
      this.peerManager.send(
        fromNodeId,
        MessageFactory.fileChunk(resourceId, relativePath, 0, '', true),
      );
    }
  }

  // Receiving side: assemble chunks and write file
  private async handleFileChunk(
    fromNodeId: string,
    msg: Extract<PeerMessage, { type: 'FILE_CHUNK' }>,
  ): Promise<void> {
    const key = `${msg.resourceId}:${msg.relativePath}`;
    let transfer = this.pendingTransfers.get(key);

    if (!transfer) {
      const destDir = this.resolveDestPath(fromNodeId, msg.resourceId);
      if (!destDir) return;
      transfer = {
        resourceId: msg.resourceId,
        relativePath: msg.relativePath,
        expectedHash: '',
        expectedSize: 0,
        chunks: [],
        totalReceived: 0,
        destinationPath: join(destDir, msg.relativePath),
      };
      this.pendingTransfers.set(key, transfer);
    }

    const chunk = Buffer.from(msg.data, 'base64');
    transfer.chunks.push(chunk);
    transfer.totalReceived += chunk.length;

    if (msg.done) {
      this.pendingTransfers.delete(key);
      const fullData = Buffer.concat(transfer.chunks);
      const hash = hashFile(fullData);

      // Write file
      const destPath = transfer.destinationPath;
      mkdirSync(dirname(destPath), { recursive: true });
      writeFileSync(destPath, fullData);

      // Update file_manifest
      await this.updateFileManifest(msg.resourceId, msg.relativePath, fullData.length, hash);

      this.emit('file-received', {
        resourceId: msg.resourceId,
        relativePath: msg.relativePath,
        fromNodeId,
        bytes: fullData.length,
      });
      log.debug(`SyncEngine: wrote ${msg.relativePath} (${fullData.length} bytes)`);
    }
  }

  private async handleSyncComplete(fromNodeId: string, resourceId: string): Promise<void> {
    const resource = this.findResource(resourceId);
    if (!resource) return;
    await this.updateSyncState(resourceId, resource.type as ResourceType, fromNodeId, 'idle');
    this.emit('sync-complete', { resourceId, fromNodeId });
    log.info(`SyncEngine: sync complete for ${resourceId} from ${fromNodeId}`);
  }

  // ─── Helpers ────────────────────────────────────────────────────────────────

  private resolveLocalPath(resourceId: string, type: ResourceType): string | null {
    if (type === 'share') {
      return this.shares.find(s => s.id === resourceId)?.localPath ?? null;
    }
    return this.spaces.find(s => s.id === resourceId)?.localPath ?? null;
  }

  private resolveResourceName(resourceId: string, type: ResourceType): string {
    if (type === 'share') {
      return this.shares.find(s => s.id === resourceId)?.name ?? resourceId;
    }
    return this.spaces.find(s => s.id === resourceId)?.name ?? resourceId;
  }

  private resolveDestPath(fromNodeId: string, resourceId: string): string | null {
    // Check if it's a share
    const share = this.shares.find(s => s.id === resourceId);
    if (share) {
      // Write to ~/syncs/<node-name>/<share-name>/
      return join(this.syncsDir, fromNodeId, share.name);
    }
    // Check if it's a space
    const space = this.spaces.find(s => s.id === resourceId);
    if (space) {
      return space.localPath;
    }
    return null;
  }

  private isNodeAuthorized(nodeId: string, resourceId: string): boolean {
    const share = this.shares.find(s => s.id === resourceId);
    if (share) {
      if (share.isPublic) return true;
      return share.targets.some(t => t.nodeId === nodeId || t.nodeId === '*');
    }
    const space = this.spaces.find(s => s.id === resourceId);
    if (space) {
      const member = space.members.find(m => m.nodeId === nodeId);
      return !!member && (member.permission === 'read' || member.permission === 'write' || member.permission === 'admin');
    }
    return false;
  }

  private findResource(resourceId: string): { type: string } | null {
    if (this.shares.find(s => s.id === resourceId)) return { type: 'share' };
    if (this.spaces.find(s => s.id === resourceId)) return { type: 'space' };
    return null;
  }

  private async getLocalManifest(resourceId: string): Promise<ManifestFile[]> {
    const rows = await this.db
      .select()
      .from(fileManifest)
      .where(eq(fileManifest.resourceId, resourceId));
    return rows.map(r => ({
      relativePath: r.relativePath,
      size: r.size,
      modifiedAt: r.modifiedAt,
      hash: r.hash,
    }));
  }

  private async updateFileManifest(
    resourceId: string,
    relativePath: string,
    size: number,
    hash: string,
  ): Promise<void> {
    const existing = await this.db
      .select()
      .from(fileManifest)
      .where(
        and(
          eq(fileManifest.resourceId, resourceId),
          eq(fileManifest.relativePath, relativePath),
        ),
      )
      .limit(1);

    const now = Date.now();
    if (existing.length > 0) {
      await this.db
        .update(fileManifest)
        .set({ size, hash, modifiedAt: now, syncedAt: now })
        .where(
          and(
            eq(fileManifest.resourceId, resourceId),
            eq(fileManifest.relativePath, relativePath),
          ),
        );
    } else {
      await this.db.insert(fileManifest).values({
        id: randomUUID(),
        resourceId,
        relativePath,
        size,
        modifiedAt: now,
        hash,
        syncedAt: now,
      });
    }
  }

  private async updateSyncState(
    resourceId: string,
    resourceType: ResourceType,
    nodeId: string,
    status: 'idle' | 'syncing' | 'error' | 'pending',
  ): Promise<void> {
    const existing = await this.db
      .select()
      .from(syncState)
      .where(
        and(
          eq(syncState.resourceId, resourceId),
          eq(syncState.nodeId, nodeId),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      await this.db
        .update(syncState)
        .set({ status, lastSyncAt: status === 'idle' ? Date.now() : existing[0]?.lastSyncAt })
        .where(
          and(
            eq(syncState.resourceId, resourceId),
            eq(syncState.nodeId, nodeId),
          ),
        );
    } else {
      const direction = resourceType === 'space' ? 'bidirectional' : 'pull';
      await this.db.insert(syncState).values({
        id: randomUUID(),
        resourceId,
        resourceType,
        nodeId,
        lastSyncAt: null,
        status,
        direction,
        bytesTransferred: 0,
        error: null,
      });
    }
  }

  // Called by watcher on file change
  async triggerSync(resourceId: string, resourceType: ResourceType): Promise<void> {
    const resource = resourceType === 'share'
      ? this.shares.find(s => s.id === resourceId)
      : this.spaces.find(s => s.id === resourceId);
    if (!resource) return;

    const targetNodeIds = resourceType === 'share'
      ? (resource as ShareInfo).targets.map(t => t.nodeId)
      : (resource as SpaceInfo).members.map(m => m.nodeId).filter(id => id !== this.localNodeId);

    const connected = this.peerManager.getConnectedNodeIds();
    for (const nodeId of targetNodeIds) {
      if (connected.includes(nodeId) || nodeId === '*') {
        await this.requestManifest(nodeId, resourceId, resourceType);
      }
    }
  }
}
