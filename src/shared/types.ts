// ─── Enums ────────────────────────────────────────────────────────────────────

export type TrustLevel = 'owner' | 'trusted' | 'unknown';

export type SyncDirection = 'push' | 'pull' | 'bidirectional';

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'pending' | 'conflict';

export type Permission = 'read' | 'write' | 'admin';

export type ResourceType = 'share' | 'space';

export type ShareType = 'file' | 'folder';

export type LogLevel = 'error' | 'warn' | 'info' | 'debug';

// ─── Identity ─────────────────────────────────────────────────────────────────

export interface NodeIdentity {
  nodeId: string;
  nodeName: string;
  ownerKeyHash: string;
  publicKey: string;
  privateKey: string;
  createdAt: number;
}

// ─── Node Info ────────────────────────────────────────────────────────────────

export interface NodeInfo {
  id: string;
  name: string;
  ownerKeyHash: string;
  publicKey: string;
  lastSeen: number | null;
  lastIp: string | null;
  port: number;
  trusted: boolean;
  relayKnown: boolean;
  relayUrl: string | null;
  trustLevel: TrustLevel;
  online: boolean;
  isOwner: boolean;
}

// ─── Share Info ───────────────────────────────────────────────────────────────

export interface ShareTarget {
  id: string;
  shareId: string;
  nodeId: string;
}

export interface ShareInfo {
  id: string;
  localPath: string;
  name: string;
  type: ShareType;
  isPublic: boolean;
  createdAt: number;
  targets: ShareTarget[];
  syncStates: SyncStateInfo[];
}

// ─── Collab Space ─────────────────────────────────────────────────────────────

export interface SpaceMember {
  id: string;
  spaceId: string;
  nodeId: string;
  permission: Permission;
  invitedAt: number;
  joinedAt: number | null;
}

export interface SpaceInfo {
  id: string;
  name: string;
  localPath: string;
  createdAt: number;
  createdBy: string;
  members: SpaceMember[];
  syncStates: SyncStateInfo[];
}

// ─── Sync State ───────────────────────────────────────────────────────────────

export interface SyncStateInfo {
  id: string;
  resourceId: string;
  resourceType: ResourceType;
  nodeId: string;
  lastSyncAt: number | null;
  status: SyncStatus;
  direction: SyncDirection;
  bytesTransferred: number;
  error: string | null;
}

// ─── Manifest ─────────────────────────────────────────────────────────────────

export interface ManifestFile {
  relativePath: string;
  size: number;
  modifiedAt: number;
  hash: string;
}

export interface Manifest {
  resourceId: string;
  resourceName: string;
  resourceType: ResourceType;
  generatedAt: number;
  files: ManifestFile[];
}

// ─── Daemon Status ────────────────────────────────────────────────────────────

export interface DaemonStatus {
  running: boolean;
  nodeId: string;
  nodeName: string;
  publicKey: string;
  version: string;
  peersOnline: number;
  activeShares: number;
  bytesTransferred: number;
  uptime: number;
  relayConnected: boolean;
  relayUrl: string | null;
}

// ─── IPC Response Wrapper ─────────────────────────────────────────────────────

export type IpcOk<T> = { ok: true; data: T };
export type IpcErr = { ok: false; error: string };
export type IpcResponse<T> = IpcOk<T> | IpcErr;

// ─── WebSocket Message Types ──────────────────────────────────────────────────

// Handshake
export interface HelloMessage {
  type: 'HELLO';
  nodeId: string;
  publicKey: string;
  timestamp: number;
  signature: string;
}

export interface ChallengeMessage {
  type: 'CHALLENGE';
  nonce: string;
}

export interface ResponseMessage {
  type: 'RESPONSE';
  signature: string;
}

export interface AcceptedMessage {
  type: 'ACCEPTED';
}

export interface RejectedMessage {
  type: 'REJECTED';
  reason: string;
}

// Sync
export interface ManifestRequestMessage {
  type: 'MANIFEST_REQUEST';
  resourceId: string;
  resourceType: ResourceType;
}

export interface ManifestMessage {
  type: 'MANIFEST';
  manifest: Manifest;
}

export interface FileRequestMessage {
  type: 'FILE_REQUEST';
  resourceId: string;
  relativePath: string;
  offset: number;
}

export interface FileChunkMessage {
  type: 'FILE_CHUNK';
  resourceId: string;
  relativePath: string;
  offset: number;
  data: string; // base64
  done: boolean;
}

export interface SyncCompleteMessage {
  type: 'SYNC_COMPLETE';
  resourceId: string;
}

// Trust
export interface TrustRequestMessage {
  type: 'TRUST_REQUEST';
  nodeId: string;
  nodeName: string;
  publicKey: string;
  relayUrl: string | null;
  spaceInvite?: SpaceInvitePayload;
}

export interface TrustResponseMessage {
  type: 'TRUST_RESPONSE';
  accepted: boolean;
}

// Space invite (extended TRUST_REQUEST payload)
export interface SpaceInvitePayload {
  spaceId: string;
  spaceName: string;
  localPath: string;
  permission: Permission;
}

export interface SpaceInviteMessage {
  type: 'SPACE_INVITE';
  spaceId: string;
  spaceName: string;
  localPath: string;
  permission: Permission;
  inviterNodeId: string;
}

// Keepalive
export interface PingMessage {
  type: 'PING';
}

export interface PongMessage {
  type: 'PONG';
}

// Error
export interface ErrorMessage {
  type: 'ERROR';
  message: string;
}

export type PeerMessage =
  | HelloMessage
  | ChallengeMessage
  | ResponseMessage
  | AcceptedMessage
  | RejectedMessage
  | ManifestRequestMessage
  | ManifestMessage
  | FileRequestMessage
  | FileChunkMessage
  | SyncCompleteMessage
  | TrustRequestMessage
  | TrustResponseMessage
  | SpaceInviteMessage
  | PingMessage
  | PongMessage
  | ErrorMessage;

// ─── IPC Push Events (UI WebSocket /events) ───────────────────────────────────

export interface SyncProgressEvent {
  type: 'SYNC_PROGRESS';
  resourceId: string;
  nodeId: string;
  pct: number;
  bytes: number;
}

export interface SyncCompleteEvent {
  type: 'SYNC_COMPLETE';
  resourceId: string;
  nodeId: string;
}

export interface NodeDiscoveredEvent {
  type: 'NODE_DISCOVERED';
  nodeId: string;
  name: string;
  ip: string;
}

export interface TrustRequestEvent {
  type: 'TRUST_REQUEST';
  nodeId: string;
  name: string;
  publicKey: string;
  relayUrl: string | null;
  spaceInvite?: SpaceInvitePayload;
}

export interface ActivityEvent {
  type: 'ACTIVITY';
  message: string;
  ts: number;
  kind: 'sync' | 'connect' | 'discover' | 'warn' | 'error';
}

export interface StatusUpdateEvent {
  type: 'STATUS_UPDATE';
  status: DaemonStatus;
}

export type IpcPushEvent =
  | SyncProgressEvent
  | SyncCompleteEvent
  | NodeDiscoveredEvent
  | TrustRequestEvent
  | ActivityEvent
  | StatusUpdateEvent;

// ─── Relay ────────────────────────────────────────────────────────────────────

export interface RelayNodeEntry {
  nodeId: string;
  name: string;
  ip: string;
  port: number;
  publicKey: string;
  lastHeartbeat: number;
}

export interface RelayConfig {
  id: string;
  url: string;
  label: string;
  isPrimary: boolean;
  inviteCode: string | null;
  joinedAt: number;
}

// ─── Share Code ───────────────────────────────────────────────────────────────

export interface ShareCodeInfo {
  short: string;
  uri: string;
  nodeId: string;
}
