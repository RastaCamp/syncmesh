import { EventEmitter } from 'events';
import { ConnectionState } from './ConnectionState.ts';
import { HandshakeHandler } from './HandshakeHandler.ts';
import { MessageFactory } from './MessageFactory.ts';
import type { NodeInfo, NodeIdentity, PeerMessage } from '../shared/types.ts';

export interface PeerConnection {
  nodeId: string;
  ws: WebSocket;
  state: ConnectionState;
  missedPings: number;
  lastPingSent: number;
}

export interface PeerManagerEvents {
  authenticated: (nodeId: string, remotePublicKey: string) => void;
  disconnected: (nodeId: string) => void;
  message: (nodeId: string, message: PeerMessage) => void;
}

export class PeerManager extends EventEmitter {
  private connections = new Map<string, PeerConnection>();
  private reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private identity: NodeIdentity | null = null;
  private pingIntervalMs = 30_000;
  private reconnectBaseMs = 5_000;
  private maxReconnectMs = 300_000;
  private reconnectAttempts = new Map<string, number>();

  configure(identity: NodeIdentity, pingIntervalMs: number, reconnectBaseMs: number): void {
    this.identity = identity;
    this.pingIntervalMs = pingIntervalMs;
    this.reconnectBaseMs = reconnectBaseMs;
  }

  startPingLoop(): void {
    if (this.pingTimer) return;
    this.pingTimer = setInterval(() => this.pingAll(), this.pingIntervalMs);
  }

  stopPingLoop(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private pingAll(): void {
    for (const [nodeId, conn] of this.connections) {
      if (!conn.state.isAuthenticated()) continue;
      if (conn.missedPings >= 3) {
        this.handleDeadConnection(nodeId);
        continue;
      }
      conn.missedPings++;
      conn.lastPingSent = Date.now();
      this.send(nodeId, MessageFactory.ping());
    }
  }

  private handleDeadConnection(nodeId: string): void {
    const conn = this.connections.get(nodeId);
    if (conn) {
      conn.ws.close();
      this.connections.delete(nodeId);
      this.emit('disconnected', nodeId);
      this.scheduleReconnect(nodeId, conn.ws.url);
    }
  }

  registerConnection(nodeId: string, ws: WebSocket, state: ConnectionState): void {
    this.connections.set(nodeId, { nodeId, ws, state, missedPings: 0, lastPingSent: 0 });
    this.reconnectAttempts.delete(nodeId);
  }

  onPong(nodeId: string): void {
    const conn = this.connections.get(nodeId);
    if (conn) conn.missedPings = 0;
  }

  send(nodeId: string, message: PeerMessage): boolean {
    const conn = this.connections.get(nodeId);
    if (!conn || conn.ws.readyState !== WebSocket.OPEN) return false;
    conn.ws.send(MessageFactory.serialize(message));
    return true;
  }

  broadcast(message: PeerMessage, exceptNodeId?: string): void {
    for (const [nodeId, conn] of this.connections) {
      if (nodeId === exceptNodeId) continue;
      if (!conn.state.isAuthenticated()) continue;
      if (conn.ws.readyState === WebSocket.OPEN) {
        conn.ws.send(MessageFactory.serialize(message));
      }
    }
  }

  broadcastToNodes(nodeIds: string[], message: PeerMessage): void {
    for (const nodeId of nodeIds) {
      this.send(nodeId, message);
    }
  }

  getConnectedNodeIds(): string[] {
    return [...this.connections.entries()]
      .filter(([, conn]) => conn.state.isAuthenticated())
      .map(([id]) => id);
  }

  isConnected(nodeId: string): boolean {
    const conn = this.connections.get(nodeId);
    return !!conn && conn.state.isAuthenticated() && conn.ws.readyState === WebSocket.OPEN;
  }

  disconnect(nodeId: string): void {
    const conn = this.connections.get(nodeId);
    if (conn) {
      conn.state.transition('CLOSED');
      conn.ws.close();
      this.connections.delete(nodeId);
    }
    this.cancelReconnect(nodeId);
  }

  disconnectAll(): void {
    for (const nodeId of [...this.connections.keys()]) {
      this.disconnect(nodeId);
    }
  }

  private scheduleReconnect(nodeId: string, url: string): void {
    const attempts = this.reconnectAttempts.get(nodeId) ?? 0;
    const delay = Math.min(
      this.reconnectBaseMs * Math.pow(2, attempts),
      this.maxReconnectMs,
    );
    this.reconnectAttempts.set(nodeId, attempts + 1);
    const timer = setTimeout(() => {
      this.emit('reconnect', nodeId, url);
    }, delay);
    this.reconnectTimers.set(nodeId, timer);
  }

  private cancelReconnect(nodeId: string): void {
    const timer = this.reconnectTimers.get(nodeId);
    if (timer) {
      clearTimeout(timer);
      this.reconnectTimers.delete(nodeId);
    }
  }

  getConnectionCount(): number {
    return this.connections.size;
  }
}
