# SyncMesh — Unified Specification

> Version 0.2.0 — Full product spec including core sync, Collab Spaces, share codes, and Private Relay
> Public relay: https://syncmesh.rastacamp.com
> Relay product: https://syncmesh.rastacamp.com/relay

---

## Table of Contents

1. [Overview](#1-overview)
2. [Stack](#2-stack)
3. [Project Structure](#3-project-structure)
4. [Filesystem Layout](#4-filesystem-layout)
5. [Ports](#5-ports)
6. [Identity and Cryptography](#6-identity-and-cryptography)
7. [Trust Model](#7-trust-model)
8. [Node Discovery](#8-node-discovery)
9. [Share Codes](#9-share-codes)
10. [Database Schema](#10-database-schema)
11. [Daemon Architecture](#11-daemon-architecture)
12. [Sync Engine](#12-sync-engine)
13. [WebSocket Protocol](#13-websocket-protocol)
14. [Collab Spaces](#14-collab-spaces)
15. [Web UI](#15-web-ui)
16. [IPC API](#16-ipc-api)
17. [CLI Reference](#17-cli-reference)
18. [Config Keys](#18-config-keys)
19. [Environment Variables](#19-environment-variables)
20. [Relay System](#20-relay-system)
21. [Private Relay Product](#21-private-relay-product)
22. [Security Notes](#22-security-notes)
23. [Implementation Phases](#23-implementation-phases)

---

## 1. Overview

SyncMesh is a cross-platform, peer-to-peer file synchronization system. Each machine running SyncMesh is simultaneously a server — accepting authenticated connections from peers — and a client — connecting outward to trusted peers. Files never pass through any central server. The relay is a pure directory service used only for discovery.

**Core concepts:**

- **Node** — any machine running the SyncMesh daemon. Has a permanent identity (UUID + Ed25519 keypair). Every node is both client and server.
- **Owner nodes** — all of a user's own machines, tied together by a shared owner passphrase hash. Auto-trust each other, share everything by default.
- **Collab nodes** — nodes belonging to other people. Manually trusted, access limited to explicitly targeted shares or Collab Spaces.
- **Share** — a file or folder on this machine being made available to specific nodes. One-directional: the sharer serves, the receiver pulls.
- **Collab Space** — a bidirectional shared folder between two or more nodes. Both sides can read and write. Lives at `~/syncs/ext/<space-name>/` on each participating machine.
- **Relay** — a lightweight HTTP registry that stores node IDs, IPs, and public keys. Used only for discovery across the internet. File data never passes through it.
- **Private Relay** — a paid or self-hosted relay instance that a user controls. They manage who can register on it and issue invite codes to clients.

---

## 2. Stack

| Layer | Choice | Notes |
|-------|--------|-------|
| Runtime | Bun | Native WS, fast FS, built-in SQLite |
| Language | TypeScript strict | Consistent across all modules |
| Database | SQLite via Drizzle ORM | Zero-dependency, local, single file |
| Peer transport | WebSocket | Bun native, JSON-framed messages |
| IPC transport | HTTP/JSON | Loopback only, CLI and web UI |
| Relay transport | HTTP/JSON | Lightweight, stateless |
| Crypto | Node `crypto` — Ed25519 | Keypair auth, signing, verification |
| File watch | chokidar | Cross-platform, battle-tested |
| CLI | citty + @clack/prompts | Clean DX, interactive prompts |
| Web UI | Svelte 5 | Served statically by daemon |

---

## 3. Project Structure

```
syncmesh/
├── src/
│   ├── cli/
│   │   ├── index.ts                    — CLI entrypoint, command router
│   │   └── commands/
│   │       ├── init.ts                 — first-run: keygen, DB, ~/syncs/
│   │       ├── start.ts                — launch daemon (foreground or -d detached)
│   │       ├── stop.ts                 — graceful daemon shutdown
│   │       ├── status.ts               — print daemon status via IPC
│   │       ├── nodes.ts                — list / trust / forget nodes
│   │       ├── shares.ts               — list / add / remove one-way shares
│   │       ├── spaces.ts               — list / create / leave Collab Spaces
│   │       ├── sync.ts                 — manual sync trigger
│   │       ├── relay.ts                — relay join / leave / status
│   │       └── config.ts               — get / set config values
│   ├── daemon/
│   │   ├── index.ts                    — daemon entrypoint, wires all subsystems
│   │   ├── peer-server.ts              — inbound WS server (port 7702)
│   │   ├── peer-client.ts              — outbound connections to known peers
│   │   ├── ipc-server.ts               — local REST API for CLI + web UI (port 7700)
│   │   ├── ui-server.ts                — serves built Svelte 5 UI (port 7701)
│   │   ├── discovery.ts                — UDP broadcast LAN discovery
│   │   ├── relay-client.ts             — registration, heartbeat, peer lookup
│   │   ├── sync-engine.ts              — manifest build, diff, transfer coordination
│   │   └── watcher.ts                  — chokidar watcher, triggers incremental sync
│   ├── db/
│   │   ├── schema.ts                   — Drizzle table definitions
│   │   └── index.ts                    — db instance, migrate() bootstrap
│   ├── crypto/
│   │   └── identity.ts                 — keygen, sign, verify, hash utilities
│   ├── ui/
│   │   ├── src/                        — Svelte 5 source
│   │   │   ├── pages/
│   │   │   │   ├── Dashboard.svelte
│   │   │   │   ├── Nodes.svelte
│   │   │   │   ├── Shares.svelte
│   │   │   │   ├── Spaces.svelte       — Collab Spaces page (new)
│   │   │   │   ├── Browse.svelte
│   │   │   │   └── Settings.svelte
│   │   │   └── components/
│   │   └── dist/                       — built output, served by ui-server.ts
│   └── shared/
│       └── types.ts                    — shared types across cli, daemon, ui
├── relay/
│   └── index.ts                        — standalone relay server (public or private)
├── package.json
├── drizzle.config.ts
└── README.md
```

---

## 4. Filesystem Layout

```
~/.syncmesh/
├── data.db              — SQLite database (all node state, shares, spaces, config)
└── identity.key         — Ed25519 keypair JSON (chmod 0600, never transmitted)

~/syncs/
├── <node-name>/         — files received from that owner node
│   └── <share-name>/
│       └── ...
└── ext/                 — Collab Spaces (bidirectional, external nodes)
    └── <space-name>/    — shared folder, open in any app
        └── ...
```

**Key rules:**
- `~/syncs/<node-name>/` is organized by source node name, then share name. The node name matches `nodes.name` in the database.
- `~/syncs/ext/<space-name>/` is the Collab Space folder for that space, shared with one or more collab nodes. Both (or all) participants see the same contents.
- Files in `~/syncs/` are never deleted by SyncMesh when trust is revoked. The user manages deletion manually.
- Both directories are configurable via environment variable.

---

## 5. Ports

| Port | Protocol | Binds To | Purpose |
|------|----------|----------|---------|
| 7699 | UDP | `0.0.0.0` | LAN discovery broadcast |
| 7700 | HTTP | `127.0.0.1` | IPC server — CLI and web UI commands |
| 7701 | HTTP | `127.0.0.1` | Web UI static file server |
| 7702 | WebSocket | `0.0.0.0` | Peer-to-peer sync connections |

Ports 7700 and 7701 bind loopback only and are inaccessible from the network. Port 7702 must be reachable from remote peers; firewall rules may be required for internet sync. All four ports are configurable via `syncmesh config set`.

---

## 6. Identity and Cryptography

### Node Identity

On first `syncmesh init`, the daemon generates:
- A stable **nodeId** — UUID v4, never changes unless re-initialized
- An **Ed25519 keypair** — private key stored at `~/.syncmesh/identity.key` with permissions `0600`

The public key is shared freely in LAN announcements, relay registrations, and peer handshakes. The private key never leaves the local machine — it is not sent to the relay, not logged, and not included in any IPC or API response.

### Owner Passphrase

During `syncmesh init`, the user sets an owner passphrase. It is immediately hashed with SHA-256 (Argon2 in a future hardening pass) and the plaintext is discarded. Only the `ownerKeyHash` is stored in the database and sent to the relay. This hash is the mechanism by which a user's own machines recognize each other: if two nodes share the same `ownerKeyHash`, they auto-trust.

The relay stores the hash for lookup but never exposes it in API responses. A collab node cannot discover another user's owner group by querying the relay.

### Authentication Handshake

Every inbound peer WebSocket connection must complete a signed challenge-response before any data is exchanged:

```
Initiating →  HELLO     { nodeId, publicKey, timestamp, sig(timestamp) }
Receiving  ←  CHALLENGE { nonce }                         // 32-byte random
Initiating →  RESPONSE  { sig(nonce) }
Receiving  ←  ACCEPTED  | REJECTED { reason }
```

- The `timestamp` in HELLO must be within 30 seconds of the receiver's clock (replay protection).
- The challenge nonce is cryptographically random and single-use.
- If RESPONSE signature fails verification against the public key in HELLO, the connection closes immediately.
- After ACCEPTED, the receiver looks up `nodeId` in its local DB to determine trust level and accessible shares.

---

## 7. Trust Model

Three trust levels determine what any connected node can see and receive.

### Owner

Established automatically when two nodes share the same `ownerKeyHash`. These are the user's own machines. They auto-connect on discovery, have full access to all shares, and no manual approval is required.

### Trusted (Collab Node)

A node belonging to someone else — a collaborator, client, or friend. They run SyncMesh with their own passphrase and have a different owner hash. Established by `syncmesh trust <node>`. Trusting a collab node is **one-directional**: they must also trust you on their end to share files back. A trusted node can only access shares or Collab Spaces that explicitly list their nodeId as a target.

### Unknown

Any discovered node that hasn't been approved. The authentication handshake may succeed (proving they hold a valid keypair), but every share request returns an empty response. They appear in the Nodes list so the user can decide to trust or ignore them.

### Permission Matrix

| Capability | Owner | Trusted | Unknown |
|------------|-------|---------|---------|
| Authenticate via handshake | ✓ | ✓ | ✓ |
| Auto-connect without approval | ✓ | ✗ | ✗ |
| Access all shares | ✓ | ✗ | ✗ |
| Access explicitly targeted shares | ✓ | ✓ | ✗ |
| Participate in Collab Spaces | ✓ | ✓ (if invited) | ✗ |
| Receive file chunks | ✓ | ✓ (targeted only) | ✗ |
| Visible in Nodes list | ✓ | ✓ | ✓ |
| Auto-sync via watch mode | ✓ | targeted shares only | ✗ |

---

## 8. Node Discovery

Two parallel mechanisms operate simultaneously. A node may appear via either or both.

### LAN — UDP Broadcast

On daemon startup and every 15 seconds, the daemon broadcasts a UDP packet to `255.255.255.255:7699`. Every SyncMesh daemon on the same subnet receives it. No configuration, no mDNS setup.

Announcement packet fields:

```
{
  type:         "SYNCMESH_ANNOUNCE"
  nodeId:       string     — stable UUID
  name:         string     — human-readable node name
  ownerKeyHash: string     — SHA-256 hex, never the plaintext
  publicKey:    string     — base64 Ed25519 public key
  port:         integer    — peer WS port (default 7702)
  ts:           integer    — unix ms (replay protection: ignore if >30s old)
}
```

On receipt, the daemon:
1. Ignores its own announcements (matched by nodeId).
2. Upserts the node into the `nodes` table.
3. If `ownerKeyHash` matches local — sets `trusted: true`, initiates peer connection immediately.
4. If cross-owner — sets `trusted: false`, waits for manual approval.

### Internet — Relay Lookup

On daemon startup, after registering with the relay, the daemon queries `GET /nodes?owner=<ownerKeyHash>&exclude=<nodeId>` to find sibling nodes across the internet. The same query runs every heartbeat interval (2 minutes). Newly discovered nodes are upserted into the `nodes` table and connections are initiated if trusted.

A collab node is found by querying `GET /node/:nodeId` with their specific ID, typically obtained via a share code (see Section 9).

---

## 9. Share Codes

A share code is the mechanism for establishing a connection with a collab node. It encodes this node's identity in a portable string that can be sent over Discord, iMessage, Slack, or any channel.

### Format

Three equivalent representations of the same underlying data:

| Format | Example | Use |
|--------|---------|-----|
| Short code | `SM-A4F2-C9D1` | Easiest to share verbally or in chat |
| Full URI | `sm://a4f2c9d1@syncmesh.rastacamp.com` | Relay-aware, includes relay address |
| QR code | rendered from the full URI | Mobile or in-person pairing |

The short code is a truncated, uppercase representation of the first 8 characters of the nodeId. The relay address in the URI is this node's configured relay (public or private).

### Connection Flow

```
1. User A runs: syncmesh code
   → prints their share code (all formats)

2. User A sends the code to User B over any channel

3. User B pastes the code into their SyncMesh UI
   → UI detects format, resolves relay address
   → relay GET /node/:id returns User A's current IP and public key
   → WS connection initiated to User A's node

4. User A sees a trust request notification in their web UI
   → shows: node name, node ID, public key fingerprint, "via relay: ..."
   → User A clicks Approve or Decline

5. On Approve:
   → User A's daemon sets trusted: true for User B's nodeId
   → Ed25519 handshake completes
   → Both nodes are now connected

6. Either side can now create a Collab Space or target a one-way share
   at the other node (see Section 14)
```

Trust is one-directional. User A approving User B does not mean User B has approved User A. Both sides configure access independently.

### CLI

```
syncmesh code                   — print this node's share code (all formats)
syncmesh code --short           — print short code only
syncmesh code --uri             — print full sm:// URI
syncmesh relay join <code>      — join a private relay using an invite code
```

---

## 10. Database Schema

All state is stored in a single SQLite file at `~/.syncmesh/data.db`.

```
identity                       — singleton row (id = 'local')
  id              text PK      — always 'local'
  nodeId          text         — stable UUID
  nodeName        text         — human-readable, e.g. "leerie-mbp"
  ownerKeyHash    text         — SHA-256 hex of owner passphrase
  publicKey       text         — base64 Ed25519 public key
  createdAt       timestamp

nodes                          — all known remote nodes
  id              text PK      — remote nodeId
  name            text
  ownerKeyHash    text         — used to detect owner vs collab
  publicKey       text
  lastSeen        timestamp
  lastIp          text
  port            integer      — peer WS port, default 7702
  trusted         boolean      — manually approved (collab nodes)
  relayKnown      boolean      — seen via relay at least once
  relayUrl        text         — which relay this node was found on

shares                         — one-way outbound shares
  id              text PK
  localPath       text         — absolute path on this machine
  name            text         — friendly name, used as subfolder in ~/syncs/
  type            text         — 'file' | 'folder'
  isPublic        boolean      — accessible to all trusted nodes
  createdAt       timestamp

share_targets                  — which nodes receive which one-way shares
  id              text PK
  shareId         text → shares.id (cascade delete)
  nodeId          text         — specific nodeId, or '*' for all-owner nodes

collab_spaces                  — bidirectional shared folders
  id              text PK
  name            text         — folder name, e.g. "collab-work"
  localPath       text         — absolute path: ~/syncs/ext/<name>/
  createdAt       timestamp
  createdBy       text         — nodeId of creator

space_members                  — participants in a Collab Space
  id              text PK
  spaceId         text → collab_spaces.id (cascade delete)
  nodeId          text         — member nodeId
  permission      text         — 'read' | 'write' | 'admin'
  invitedAt       timestamp
  joinedAt        timestamp?

sync_state                     — per (share or space, node) sync tracking
  id              text PK
  resourceId      text         — shareId or spaceId
  resourceType    text         — 'share' | 'space'
  nodeId          text
  lastSyncAt      timestamp
  status          text         — 'idle' | 'syncing' | 'error' | 'pending'
  direction       text         — 'push' | 'pull' | 'bidirectional'
  bytesTransferred integer
  error           text?

file_manifest                  — known file state per resource for change detection
  id              text PK
  resourceId      text         — shareId or spaceId
  relativePath    text
  size            integer
  modifiedAt      integer      — mtime in ms
  hash            text         — SHA-256 hex
  lastEditedBy    text?        — nodeId of last known editor (spaces only)
  syncedAt        timestamp

config                         — key/value user settings
  key             text PK
  value           text

relay_config                   — configured relay servers (supports multiple)
  id              text PK
  url             text         — relay base URL
  label           text         — human name, e.g. "My Private Relay"
  isPrimary       boolean      — which relay this node registers on
  inviteCode      text?        — invite code used to join (private relays)
  joinedAt        timestamp
```

---

## 11. Daemon Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         SYNCMESH DAEMON                             │
│                                                                     │
│   :7700 IPC Server (loopback)      :7701 UI Server (loopback)      │
│           │                                │                        │
│           └──────────────┬─────────────────┘                        │
│                          │                                          │
│                  ┌───────▼────────┐                                 │
│                  │  IPC Handler   │ ← CLI commands & web UI         │
│                  └───────┬────────┘                                 │
│                          │                                          │
│        ┌─────────────────┼──────────────────────┬──────────┐       │
│        ▼                 ▼                      ▼          ▼       │
│  ┌──────────┐  ┌──────────────┐  ┌───────────────┐  ┌──────────┐  │
│  │Discovery │  │ Relay Client │  │  Sync Engine  │  │ Watcher  │  │
│  │ UDP:7699 │  │ (heartbeat)  │  │ manifest+diff │  │chokidar  │  │
│  └────┬─────┘  └──────┬───────┘  └───────┬───────┘  └────┬─────┘  │
│       │               │                  │               │         │
│       └───────────────┴──────────────────┴───────────────┘         │
│                                   │                                 │
│                       ┌───────────▼───────────┐                    │
│                       │     Peer Manager       │                    │
│                       │  (connection pool)     │                    │
│                       └───────────┬───────────┘                    │
│                                   │                                 │
│               ┌───────────────────┴───────────────────┐            │
│               ▼                                       ▼            │
│   ┌──────────────────────┐              ┌──────────────────────┐   │
│   │  Peer Server :7702   │              │   Peer Client        │   │
│   │  (inbound WS)        │              │   (outbound WS)      │   │
│   └──────────────────────┘              └──────────────────────┘   │
│                                   │                                 │
│                       ┌───────────▼───────────┐                    │
│                       │      DB Layer          │                    │
│                       │  SQLite / Drizzle ORM  │                    │
│                       └───────────────────────┘                    │
└─────────────────────────────────────────────────────────────────────┘
```

### Subsystem Responsibilities

**IPC Handler** — routes commands from CLI and web UI. All mutation operations go through here. Returns `{ ok, data }` or `{ ok, error }`.

**Discovery** — UDP broadcast on startup and every `discoveryInterval` ms. Inserts/upserts discovered nodes. Triggers peer connection for owner nodes.

**Relay Client** — registers this node on the configured relay(s) on startup. Heartbeats every `heartbeatInterval` ms. Queries for owner siblings and reconnects as needed. Handles private relay invite codes via `POST /relay/join`.

**Sync Engine** — builds manifests, performs diffs, coordinates file request/chunk transfer for both one-way shares and Collab Spaces.

**Watcher** — watches `localPath` of every active share and `~/syncs/ext/` for Collab Spaces. Debounces changes by `watchDebounce` ms. Triggers incremental sync on the affected resource to all relevant connected peers.

**Peer Manager** — maintains the live WebSocket connection pool. Handles reconnection with exponential backoff. Tracks authentication state per connection.

**Peer Server** — inbound WS on port 7702. Handles the handshake, enforces trust, dispatches manifest/file requests to the sync engine.

**Peer Client** — outbound WS connections to known peers. Initiates handshake as the calling side.

---

## 12. Sync Engine

### Manifest

A manifest is a snapshot of a share or Collab Space's current file tree. Generated from disk on request.

```
Manifest {
  resourceId:    string           — shareId or spaceId
  resourceName:  string           — friendly name
  resourceType:  'share' | 'space'
  generatedAt:   integer          — unix ms
  files: [
    {
      relativePath: string
      size:         integer
      modifiedAt:   integer        — mtime in ms
      hash:         string         — SHA-256 hex
    }
  ]
}
```

For `file`-type shares, the manifest contains exactly one entry. For folders and Collab Spaces, it walks the directory recursively and skips hidden files (names starting with `.`).

### Sync Flow

All syncs are **pull-based**. The receiver decides what it needs and requests it. The sender serves only what it's authorized to serve.

```
Receiver                              Sender
   │                                      │
   │── MANIFEST_REQUEST { resourceId } ──→│
   │                                      │  build manifest from disk
   │←── MANIFEST { manifest } ────────────│
   │                                      │
   │  diff remote manifest                │
   │  against local file_manifest         │
   │                                      │
   │── FILE_REQUEST { id, path, offset } →│  (one per changed file)
   │                                      │
   │←── FILE_CHUNK { ...data..., done } ──│  (64KB chunks, base64)
   │←── FILE_CHUNK { done: true } ────────│
   │                                      │
   │  write to disk                       │
   │  SHA-256 verify                      │
   │  update file_manifest                │
   │  update sync_state → idle            │
   │                                      │
   │── SYNC_COMPLETE { resourceId } ─────→│
```

For Collab Spaces, both sides run this flow against each other on connect and on file change events. The `direction` field in `sync_state` is `'bidirectional'` for spaces and `'pull'` for one-way shares.

### Conflict Detection (Collab Spaces)

When both sides have modified the same file within the same sync window:
1. The file is flagged with `status: 'conflict'` in `sync_state`.
2. Both versions are preserved: `filename.md` and `filename.conflict-<nodeId>.md`.
3. The conflict is surfaced in the web UI with a resolver action.
4. Resolution options: keep mine, keep theirs, open both in system diff tool.

Phase 1 uses last-write-wins for simplicity. Conflict detection is Phase 3.

### Watch Mode

`watcher.ts` uses chokidar to watch:
- `localPath` of every active one-way share
- `~/syncs/ext/` recursively for all Collab Spaces

On `add`, `change`, or `unlink` events, after `watchDebounce` ms, the sync engine triggers an incremental sync of only the affected resource to all connected target nodes. Watch mode is enabled by default and togglable via config.

---

## 13. WebSocket Protocol

All peer messages are JSON strings sent over WebSocket. File chunks are base64-encoded within JSON to keep the protocol uniform and debuggable. Binary frame optimization is a Phase 4 item.

### Message Reference

**Handshake:**
```
HELLO      { type, nodeId, publicKey, timestamp, signature }
CHALLENGE  { type, nonce }
RESPONSE   { type, signature }
ACCEPTED   { type }
REJECTED   { type, reason }
```

**Sync:**
```
MANIFEST_REQUEST  { type, resourceId, resourceType }
MANIFEST          { type, manifest }
FILE_REQUEST      { type, resourceId, relativePath, offset }
FILE_CHUNK        { type, resourceId, relativePath, offset, data, done }
SYNC_COMPLETE     { type, resourceId }
```

**Trust:**
```
TRUST_REQUEST     { type, nodeId, nodeName, publicKey, relayUrl }
TRUST_RESPONSE    { type, accepted: boolean }
```

**Keepalive:**
```
PING  { type }
PONG  { type }
```

**Error:**
```
ERROR  { type, message }
```

Ping/pong runs every 30 seconds. A connection that misses 3 consecutive pings is considered dead and closed. The peer manager handles reconnection with exponential backoff starting at 5 seconds.

---

## 14. Collab Spaces

A Collab Space is a first-class bidirectional shared folder. It is distinct from a one-way Share. Both (or all) participants can read and write. Changes propagate automatically via watch mode.

### How It Differs from a Share

| Aspect | One-Way Share | Collab Space |
|--------|--------------|--------------|
| Direction | Sender pushes, receiver pulls | Both sides read and write |
| Location on sender | Original `localPath` (any location) | `~/syncs/ext/<name>/` |
| Location on receiver | `~/syncs/<node-name>/<share-name>/` | `~/syncs/ext/<name>/` |
| Path symmetry | Different on each side | Same path on every participant |
| Permissions | Implicit (sender owns) | Explicit per-member (`read`, `write`, `admin`) |
| Conflict handling | Last-write-wins | Conflict detection + resolver |
| Max participants | One-to-many (one sender) | Many-to-many |

### Permissions

| Level | Can read | Can write | Can invite | Can remove members | Can delete space |
|-------|---------|---------|-----------|-------------------|-----------------|
| `read` | ✓ | ✗ | ✗ | ✗ | ✗ |
| `write` | ✓ | ✓ | ✗ | ✗ | ✗ |
| `admin` | ✓ | ✓ | ✓ | ✓ | ✓ (creator only) |

The creator of a space is assigned `admin` automatically. Owner nodes of the creator also receive `admin` by default.

### Creation Flow

```
1. User creates a space:
   syncmesh space create collab-work --invite jordan-mbp

2. Daemon creates ~/syncs/ext/collab-work/ on local machine
   Inserts row in collab_spaces
   Inserts self as 'admin' in space_members
   Inserts invited nodes as 'write' in space_members (pending join)

3. Sync engine sends space invitation to jordan-mbp over WS:
   TRUST_REQUEST + space invite payload

4. jordan-mbp approves → daemon creates ~/syncs/ext/collab-work/ on their machine
   Both daemons begin bidirectional sync of that folder

5. Any file saved to ~/syncs/ext/collab-work/ on either machine
   propagates to all other participants within watchDebounce ms
```

### Folder Accessibility

The Collab Space folder at `~/syncs/ext/<name>/` is a standard filesystem directory. Users can open it in Finder, Explorer, VS Code, or any other application. Files saved there are picked up by chokidar and synced automatically. No special file format, no metadata files, no locking.

### Leave and Remove

- **Leave** (`syncmesh space leave <name>`) — removes this node from space_members. The folder at `~/syncs/ext/<name>/` remains on disk. Other members are notified.
- **Remove member** (admin only) — removes a specific node from space_members. Their local folder is unaffected; future changes are no longer propagated.
- **Delete space** (creator only) — removes the space from collab_spaces. All members are notified. Local folders are not deleted automatically.

---

## 15. Web UI

The Svelte 5 web UI is built to `src/ui/dist/` and served statically by `ui-server.ts` at `http://localhost:7701`. It communicates exclusively with the IPC server on port 7700 via REST. A WebSocket channel from the IPC server provides live push updates (activity feed, sync progress, trust request notifications).

Design aesthetic: dark FUI, deep purple base (`#0b0713`), neon pink accent (`#ff0080`), violet secondary (`#b060ff`), white text, monospace + condensed typography, grid overlay, animated sparklines.

### Pages

**Dashboard** — stat cards (peers online, active shares, bytes transferred, sync status), live peer list with sparklines, share progress bars, live activity feed. Sync All button triggers all-peer sync and animates status.

**Nodes** — SVG network map showing live mesh topology. Full node table with trust badge, IP, last seen, joined-via (relay or LAN). Actions: Trust, Sync, Forget. Incoming trust requests appear as notification overlays.

**Shares** — one-way share management. Add share form (local path, name, target nodes). Active shares table with type badge, targets, last sync per target, status. Remove action.

**Collab Spaces** — space cards showing members, status, path. Create new space form (name, invite nodes, default permission). Space detail: file table with last-edited-by attribution, per-member permission dropdowns, sync status bars, Open in Finder / VS Code shortcuts. Conflict resolver.

**Browse** — file tree of all of `~/syncs/`, organized by node name then share name. Collab Spaces appear under `ext/`. File detail panel: size, SHA-256, source node, sync state, Copy Path, Open in Finder.

**Settings** — node identity (name, node ID, public key), relay configuration (URL, registration toggle, LAN discovery toggle), port settings, sync behavior (watch mode, debounce, chunk size, log level).

**My Code** — displays this node's share code in all formats (short, full URI, QR). Copy buttons for each. Share via Discord / iMessage / Slack / generic link.

**Add Node** — paste a share code or relay invite code. Shows relay lookup result (node name, online status, key fingerprint). Send trust request button. Animated step flow. Shows simulated "what they see" trust request on their side.

---

## 16. IPC API

The IPC server listens on `http://localhost:7700`, loopback only. All endpoints return `{ ok: true, data }` or `{ ok: false, error }`. POST endpoints accept `application/json`.

### Node & Discovery

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/status` | — | `DaemonStatus` |
| GET | `/nodes` | — | `Node[]` |
| GET | `/nodes?filter=lan\|internet\|owner` | — | `Node[]` (filtered) |
| POST | `/trust` | `{ nodeId }` | `{ trusted: nodeId }` |
| POST | `/forget` | `{ nodeId }` | `{ removed: nodeId }` |
| POST | `/sync` | `{ nodeId? }` | `{ triggered: number }` |
| GET | `/code` | — | `{ short, uri, nodeId }` |
| POST | `/connect` | `{ code }` | `{ node: NodeInfo }` |

### One-Way Shares

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/shares` | — | `Share[]` with targets and sync states |
| POST | `/share` | `{ localPath, name?, targets? }` | `{ id, name }` |
| POST | `/unshare` | `{ shareId }` | `{ removed: shareId }` |
| POST | `/share/target` | `{ shareId, nodeId }` | `{ added }` |
| POST | `/share/untarget` | `{ shareId, nodeId }` | `{ removed }` |
| POST | `/pull` | `{ nodeId, shareId }` | `{ triggered }` |

### Collab Spaces

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/spaces` | — | `Space[]` with members and sync states |
| POST | `/spaces` | `{ name, members: [{ nodeId, permission }] }` | `{ id, name, localPath }` |
| DELETE | `/spaces/:id` | — | `{ deleted }` |
| POST | `/spaces/:id/members` | `{ nodeId, permission }` | `{ added }` |
| DELETE | `/spaces/:id/members/:nodeId` | — | `{ removed }` |
| PATCH | `/spaces/:id/members/:nodeId` | `{ permission }` | `{ updated }` |
| POST | `/spaces/:id/leave` | — | `{ left }` |

### Config & Relay

| Method | Path | Body | Returns |
|--------|------|------|---------|
| GET | `/config` | — | `Record<string, string>` |
| POST | `/config/set` | `{ key, value }` | `{ key, value }` |
| GET | `/relay` | — | `RelayConfig[]` |
| POST | `/relay/join` | `{ code }` | `{ relayUrl, label }` |
| POST | `/relay/leave` | `{ relayId }` | `{ left }` |

### WebSocket Push (IPC)

The IPC server also exposes a WebSocket at `ws://localhost:7700/events`. The web UI subscribes to receive live push messages:

```
{ type: 'SYNC_PROGRESS',    resourceId, nodeId, pct, bytes }
{ type: 'SYNC_COMPLETE',    resourceId, nodeId }
{ type: 'NODE_DISCOVERED',  node }
{ type: 'TRUST_REQUEST',    node, relayUrl }
{ type: 'ACTIVITY',         message, ts }
{ type: 'STATUS_UPDATE',    status }
```

---

## 17. CLI Reference

### Setup

```
syncmesh init                          First-run: keygen, DB, ~/syncs/, ~/syncs/ext/
syncmesh start [-d]                    Start daemon; -d runs in background
syncmesh stop                          Graceful daemon shutdown
syncmesh status                        Print daemon status via IPC
syncmesh ui                            Open web UI in default browser (localhost:7701)
```

### Node Management

```
syncmesh nodes                         List all known nodes
syncmesh nodes --lan                   LAN-discovered only
syncmesh nodes --internet              Relay-known only
syncmesh nodes --owner                 Owner nodes only

syncmesh trust <name|id>               Manually trust a collab node
syncmesh forget <name|id>              Remove node from DB entirely
```

### Share Code

```
syncmesh code                          Print this node's share code (all formats)
syncmesh code --short                  Short code only (e.g. SM-A4F2-C9D1)
syncmesh code --uri                    Full sm:// URI
```

### One-Way Shares

```
syncmesh shares                        List active shares with targets and status
syncmesh share <path> [--name <n>]     Register a share (defaults to all-owner nodes)
syncmesh share <path> --target <node>  Share targeted at a specific node
syncmesh unshare <name|id>             Remove a share

syncmesh sync                          Sync all trusted peers (all resources)
syncmesh sync <name|id>                Sync one specific peer
syncmesh pull <node> <share>           Pull a specific share from a trusted node
```

### Collab Spaces

```
syncmesh spaces                        List all Collab Spaces with members and status
syncmesh space create <name>           Create a new space at ~/syncs/ext/<name>/
syncmesh space create <name> \         Create and invite a node immediately
  --invite <node> [--permission write]
syncmesh space invite <name> <node>    Invite a node to an existing space
syncmesh space permission \            Change a member's permission level
  <name> <node> <read|write|admin>
syncmesh space leave <name>            Leave a Collab Space
syncmesh space remove <name>           Delete the space (creator/admin only)
```

### Relay

```
syncmesh relay status                  Show registered relay(s) and node counts
syncmesh relay join <invite-code>      Join a private relay using an invite code
syncmesh relay leave                   Deregister from relay, revert to public
```

### Config

```
syncmesh config get                    Print all config key/value pairs
syncmesh config set <key> <value>      Set a config value
```

---

## 18. Config Keys

| Key | Default | Description |
|-----|---------|-------------|
| `relay` | `https://syncmesh.rastacamp.com` | Primary relay URL |
| `name` | system hostname | This node's display name |
| `peerPort` | `7702` | Inbound WebSocket port |
| `ipcPort` | `7700` | IPC server port |
| `uiPort` | `7701` | Web UI port |
| `chunkSize` | `65536` | File transfer chunk size in bytes (64KB) |
| `watchDebounce` | `2000` | Watcher debounce before triggering sync (ms) |
| `heartbeatInterval` | `120000` | Relay heartbeat interval (ms) |
| `discoveryInterval` | `15000` | LAN broadcast interval (ms) |
| `watchMode` | `true` | Enable automatic sync on file change |
| `logLevel` | `info` | Daemon log verbosity: error / warn / info / debug |
| `pingInterval` | `30000` | WebSocket keepalive ping interval (ms) |
| `reconnectBase` | `5000` | Base delay for peer reconnection backoff (ms) |

---

## 19. Environment Variables

```
SYNCMESH_CONFIG_DIR   — override ~/.syncmesh/ (useful for multi-node testing)
SYNCMESH_SYNCS_DIR    — override ~/syncs/
SYNCMESH_LOG          — log level: error | warn | info | debug (default: info)
SYNCMESH_NO_RELAY     — set to '1' to disable relay registration entirely
SYNCMESH_NO_WATCH     — set to '1' to disable chokidar watcher on startup
```

---

## 20. Relay System

### Purpose

The relay is a lightweight HTTP directory service. Its only job is to let nodes find each other's current IP address across the internet. File data never passes through it. Owner keys are pre-hashed so the relay operator cannot correlate which nodes belong to the same person.

### Data Model

```
NodeEntry {
  nodeId          string    — UUID from syncmesh init
  name            string    — human-readable node name
  ownerKeyHash    string    — SHA-256 hex (never plaintext)
  publicKey       string    — base64 Ed25519 public key
  ip              string    — resolved from incoming request headers
  port            integer   — peer WS port (default 7702)
  registeredAt    integer   — unix ms, first registration
  lastHeartbeat   integer   — unix ms, last POST /register
  inviteCode      string?   — for private relays: which invite was used
  approved        boolean   — for private relays with approval mode
}
```

Entries become invisible after 5 minutes of no heartbeat. They are purged from memory after 10 minutes. Nodes re-register automatically on daemon startup so relay restarts are transparent.

### Public Relay API

Hosted at `https://syncmesh.rastacamp.com`. No authentication required.

```
POST /register
  Body: { nodeId, name, ownerKeyHash, publicKey, port? }
  Response: { ok: true, ip }
  — registers or heartbeats this node

GET /nodes?owner=<hash>&exclude=<nodeId>
  Response: [ { nodeId, name, ip, port, publicKey, lastHeartbeat } ]
  — returns active nodes matching ownerKeyHash, excluding self
  — ownerKeyHash is never returned in any response

GET /node/:nodeId
  Response: { nodeId, name, ip, port, publicKey, lastHeartbeat }
  — returns a single node by ID (for share code lookup)
  — returns 404 if not found or expired

GET /health
  Response: { ok, service, nodes, uptime, ts }
```

### IP Resolution

The relay determines IP from request headers in this priority:
1. `X-Forwarded-For` — first value (set by reverse proxies)
2. `CF-Connecting-IP` — Cloudflare
3. `X-Real-IP` — nginx
4. Direct socket address

### Rate Limiting

| Endpoint | Limit |
|----------|-------|
| `POST /register` | 10 req / minute per IP |
| `GET /nodes` | 30 req / minute per IP |
| `GET /node/:id` | 60 req / minute per IP |
| `GET /health` | unlimited |

### Stack

- Runtime: Bun
- Language: TypeScript strict
- Storage: in-memory Map (no DB, no filesystem writes)
- Deployment: single `relay/index.ts` file, any Bun-capable host

### Environment Variables (relay)

```
PORT          — HTTP listen port (default: 3000)
RELAY_HOST    — shown in /health response
NODE_TTL_MS   — expiry window (default: 300000 — 5 minutes)
REQUIRE_INVITE — set to '1' to enable private relay mode
```

---

## 21. Private Relay Product

Users can purchase or self-host a private relay instance. A private relay works identically to the public relay but is controlled by a single owner who manages who can register on it.

### Why a Private Relay

- **Isolation** — only nodes you invite appear in your mesh. No other users' nodes appear in discovery results.
- **Custom URL** — `relay.yourname.syncmesh.app` or your own domain (Studio plan).
- **Invite control** — generate time-limited, use-limited invite codes to share with clients, teammates, or collaborators.
- **Approval mode** — optionally require manual approval for each new node before it appears to others.
- **Analytics** — see which nodes are online, when they joined, connection history.

### Pricing Tiers

| Tier | Price | Nodes | Custom Domain | Invites | Analytics |
|------|-------|-------|--------------|---------|-----------|
| Public | Free | 5 per owner | ✗ | ✗ | ✗ |
| Personal | $20/mo | 50 | ✗ | ✓ | Basic |
| Studio | $49/mo | 200 | ✓ | Multi-pool | Full |
| Self-Host | $0 + server | Unlimited | ✓ | ✓ | ✗ (DIY) |

Prices increase automatically as relay capacity exceeds 80% utilization. Existing subscribers lock in their rate.

### Invite Codes

Invite codes allow a relay owner to bring clients and collaborators onto their private relay without giving them relay admin access.

```
Format:    SM-RELAY-<8-char-hex>
Example:   SM-RELAY-F9C2-A871
```

An invite has configurable:
- `maxUses` — how many nodes can join with this code (default: 1)
- `ttl` — hours until the code expires (default: 48)
- `label` — human-readable label (e.g. "for jordan")

When a client receives an invite code they run:
```
syncmesh relay join SM-RELAY-F9C2-A871
```

This configures their node to use the private relay URL encoded in the invite, registers them, and marks their entry with the invite code that was used. The relay owner sees the new node in their dashboard with `joined-via: SM-RELAY-F9C2-A871`.

### Private Relay Additional API Endpoints

These endpoints exist only on private relay instances and require a relay admin token in the `Authorization` header.

```
POST /relay/invites
  Body: { label?, maxUses?, ttlHours? }
  Response: { code, url, expiresAt }
  — generate a new invite code

GET /relay/invites
  Response: [ { code, label, uses, maxUses, expiresAt, joinedNodeIds } ]

DELETE /relay/invites/:code
  — revoke an invite code

GET /relay/admin/nodes
  Response: [ NodeEntry[] ]
  — all registered nodes including ownerKeyHash (admin only)

DELETE /relay/admin/nodes/:nodeId
  — remove a node from the relay registry

GET /relay/admin/stats
  Response: { totalNodes, onlineNodes, registrationsToday, capacity }
```

### Self-Hosting

The `relay/index.ts` file is MIT-licensed and ships in the SyncMesh repository. To self-host:

```bash
# Clone and run
git clone https://github.com/rastacamp/syncmesh
cd syncmesh
bun run relay/index.ts

# Or deploy to Fly.io
fly launch --name my-syncmesh-relay
fly deploy
```

Point nodes at it:
```
syncmesh config set relay https://my-relay.fly.dev
```

### Dashboard

Private relay subscribers get a web dashboard at `https://relay.yourname.syncmesh.app/dashboard` with:

- **Overview** — node count, online/offline split, registrations today, plan capacity bar
- **Nodes** — full table of all registered nodes with type (Owner / Client / Team), last seen, IP, joined-via invite
- **Invites** — active invite codes with usage counts, expiry, labels. Generate new, revoke existing
- **Settings** — relay name, node TTL, heartbeat expectation, invite-only mode toggle, default invite config, webhook URL (Studio)
- **CLI Setup** — copyable commands for: pointing your own machines at the relay, what clients run after receiving an invite, approving new nodes and creating Collab Spaces

---

## 22. Security Notes

- The private key never leaves `~/.syncmesh/identity.key`. Not transmitted to relay, not logged, not in any IPC response.
- The IPC server (7700) and UI server (7701) bind to `127.0.0.1` only. They are not accessible from the network.
- The peer server (7702) must be network-accessible. Every connection requires the full Ed25519 handshake before any data is served. Unknown nodes receive empty responses, not errors, to avoid confirming share existence.
- The owner passphrase is never stored in plaintext. The SHA-256 hash is stored locally and sent to the relay. The relay never returns the hash in lookup responses.
- The relay is a discovery-only service. It has no power to authenticate or authorize file transfers. All authorization happens node-to-node.
- Trust is one-directional. Approving a collab node does not grant them the ability to push files to you — only to pull from shares you've targeted at them.
- Collab Space writes from a member node are accepted only if that node's `permission` is `write` or `admin` in `space_members`.
- Share codes expose only a node ID and relay URL. They do not expose the owner passphrase, the private key, or any file metadata.
- **TLS for peer connections (port 7702) is a Phase 3 item.** Phase 1 and 2 use unencrypted WebSocket transport with Ed25519 authentication. This is acceptable for LAN use. Internet sync without TLS should be considered for trusted networks only; full TLS is required before production internet use.
- Private relay admin tokens should be rotated periodically and never committed to version control.

---

## 23. Implementation Phases

### Phase 1 — LAN Core

- `syncmesh init` — keygen, DB bootstrap, `~/syncs/` and `~/syncs/ext/` creation
- Daemon startup: peer server, IPC server, UI server
- UDP broadcast discovery
- Ed25519 handshake and trust enforcement
- One-way share registration and targeting
- Manifest build and pull-based file transfer
- Watch mode via chokidar
- CLI: init, start, stop, status, nodes, trust, shares, share, unshare, sync, code
- Web UI: Dashboard, Nodes, Shares, Browse, Settings, My Code pages

### Phase 2 — Collab Spaces + Internet Sync

- Collab Space creation, invite, join, bidirectional sync
- `~/syncs/ext/` filesystem namespace
- `relay-client.ts` — registration, heartbeat, peer lookup
- Share code format — short, URI, QR
- Add Node flow — paste code, relay lookup, trust request, approval
- Web UI: Collab Spaces page, Add Node flow, incoming trust request notifications
- WebSocket push channel from IPC server to web UI (live activity, progress)
- `syncmesh space` commands, `syncmesh code`, `syncmesh relay join`
- Private relay invite code support on the node side

### Phase 3 — Private Relay Product + TLS

- TLS for peer WebSocket connections (port 7702)
- Private relay server — invite API, admin API, approval mode
- Private relay dashboard (web UI)
- `syncmesh relay join <invite-code>` — full flow
- Relay config table — multiple configured relays, primary selection
- Pricing and billing integration (Stripe)
- Custom domain support (Studio tier)
- Relay analytics endpoints
- Conflict detection and file flagging (Collab Spaces)

### Phase 4 — Polish and Scale

- Conflict resolver UI in web UI
- Argon2 for owner key hashing (replacing SHA-256)
- Binary frame protocol for file transfer (replacing base64 JSON)
- Bandwidth throttling config
- Sync scheduling (cron-style, not just watch mode)
- `syncmesh space remove`, `syncmesh space permission` commands
- Multi-relay support (register on multiple relays simultaneously)
- Webhook support for relay events (Studio tier)
- Sync history and audit log in web UI
- Mobile companion app (read-only browse + trust request approval)

---

## Summary

| Property | Value |
|----------|-------|
| Name | syncmesh |
| Version | 0.2.0 |
| Runtime | Bun |
| Language | TypeScript strict |
| Database | SQLite via Drizzle ORM |
| Crypto | Ed25519 (Node `crypto`) |
| Peer transport | WebSocket, JSON-framed |
| Config dir | `~/.syncmesh/` |
| Syncs dir | `~/syncs/` |
| Collab Spaces dir | `~/syncs/ext/` |
| LAN discovery | UDP broadcast, port 7699 |
| Internet discovery | Relay HTTPS registry |
| Public relay | https://syncmesh.rastacamp.com |
| Private relay | relay.\<name\>.syncmesh.app |
| Trust model | Owner passphrase hash (auto) + manual approval |
| Share model | One-way (push/pull) + bidirectional (Collab Space) |
| Connection handoff | Share code → relay lookup → WS → Ed25519 → trust request |
| UI | Svelte 5, served locally by daemon at localhost:7701 |
| Open source | Yes (MIT) — relay binary included |
