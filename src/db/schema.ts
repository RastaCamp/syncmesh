import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

// ─── identity ─────────────────────────────────────────────────────────────────

export const identity = sqliteTable('identity', {
  id: text('id').primaryKey().$default(() => 'local'),
  nodeId: text('node_id').notNull(),
  nodeName: text('node_name').notNull(),
  ownerKeyHash: text('owner_key_hash').notNull(),
  publicKey: text('public_key').notNull(),
  createdAt: integer('created_at').notNull(),
});

// ─── nodes ────────────────────────────────────────────────────────────────────

export const nodes = sqliteTable('nodes', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  ownerKeyHash: text('owner_key_hash').notNull(),
  publicKey: text('public_key').notNull(),
  lastSeen: integer('last_seen'),
  lastIp: text('last_ip'),
  port: integer('port').notNull().default(7702),
  trusted: integer('trusted', { mode: 'boolean' }).notNull().default(false),
  relayKnown: integer('relay_known', { mode: 'boolean' }).notNull().default(false),
  relayUrl: text('relay_url'),
});

// ─── shares ───────────────────────────────────────────────────────────────────

export const shares = sqliteTable('shares', {
  id: text('id').primaryKey(),
  localPath: text('local_path').notNull(),
  name: text('name').notNull(),
  type: text('type', { enum: ['file', 'folder'] }).notNull(),
  isPublic: integer('is_public', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at').notNull(),
});

// ─── share_targets ────────────────────────────────────────────────────────────

export const shareTargets = sqliteTable('share_targets', {
  id: text('id').primaryKey(),
  shareId: text('share_id')
    .notNull()
    .references(() => shares.id, { onDelete: 'cascade' }),
  nodeId: text('node_id').notNull(),
});

// ─── collab_spaces ────────────────────────────────────────────────────────────

export const collabSpaces = sqliteTable('collab_spaces', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  localPath: text('local_path').notNull(),
  createdAt: integer('created_at').notNull(),
  createdBy: text('created_by').notNull(),
});

// ─── space_members ────────────────────────────────────────────────────────────

export const spaceMembers = sqliteTable('space_members', {
  id: text('id').primaryKey(),
  spaceId: text('space_id')
    .notNull()
    .references(() => collabSpaces.id, { onDelete: 'cascade' }),
  nodeId: text('node_id').notNull(),
  permission: text('permission', { enum: ['read', 'write', 'admin'] }).notNull().default('write'),
  invitedAt: integer('invited_at').notNull(),
  joinedAt: integer('joined_at'),
});

// ─── sync_state ───────────────────────────────────────────────────────────────

export const syncState = sqliteTable('sync_state', {
  id: text('id').primaryKey(),
  resourceId: text('resource_id').notNull(),
  resourceType: text('resource_type', { enum: ['share', 'space'] }).notNull(),
  nodeId: text('node_id').notNull(),
  lastSyncAt: integer('last_sync_at'),
  status: text('status', { enum: ['idle', 'syncing', 'error', 'pending', 'conflict'] })
    .notNull()
    .default('pending'),
  direction: text('direction', { enum: ['push', 'pull', 'bidirectional'] }).notNull(),
  bytesTransferred: integer('bytes_transferred').notNull().default(0),
  error: text('error'),
});

// ─── file_manifest ────────────────────────────────────────────────────────────

export const fileManifest = sqliteTable('file_manifest', {
  id: text('id').primaryKey(),
  resourceId: text('resource_id').notNull(),
  relativePath: text('relative_path').notNull(),
  size: integer('size').notNull(),
  modifiedAt: integer('modified_at').notNull(),
  hash: text('hash').notNull(),
  lastEditedBy: text('last_edited_by'),
  syncedAt: integer('synced_at').notNull(),
});

// ─── config ───────────────────────────────────────────────────────────────────

export const config = sqliteTable('config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

// ─── relay_config ─────────────────────────────────────────────────────────────

export const relayConfig = sqliteTable('relay_config', {
  id: text('id').primaryKey(),
  url: text('url').notNull(),
  label: text('label').notNull(),
  isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(false),
  inviteCode: text('invite_code'),
  joinedAt: integer('joined_at').notNull(),
});

// ─── Schema export ────────────────────────────────────────────────────────────

export type Schema = {
  identity: typeof identity;
  nodes: typeof nodes;
  shares: typeof shares;
  shareTargets: typeof shareTargets;
  collabSpaces: typeof collabSpaces;
  spaceMembers: typeof spaceMembers;
  syncState: typeof syncState;
  fileManifest: typeof fileManifest;
  config: typeof config;
  relayConfig: typeof relayConfig;
};
