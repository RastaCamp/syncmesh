import { HandshakeHandler } from '../peer/HandshakeHandler.ts';
import { ConnectionState } from '../peer/ConnectionState.ts';
import { MessageFactory } from '../peer/MessageFactory.ts';
import type { NodeIdentity, PeerMessage } from '../shared/types.ts';
import type { NodeRepository } from '../db/repositories/NodeRepository.ts';
import type { PeerManager } from '../peer/PeerManager.ts';
import type { SyncEngine } from '../sync/SyncEngine.ts';
import { log } from './logger.ts';

export class PeerServer {
  private server: ReturnType<typeof Bun.serve> | null = null;

  constructor(
    private identity: NodeIdentity,
    private peerManager: PeerManager,
    private nodeRepo: NodeRepository,
    private syncEngine: SyncEngine,
    private port: number = 7702,
  ) {}

  start(): void {
    const self = this;

    this.server = Bun.serve({
      port: this.port,
      hostname: '0.0.0.0',
      fetch(req, server) {
        if (server.upgrade(req, { data: undefined })) return undefined;
        return new Response('SyncMesh Peer Server', { status: 200 });
      },
      websocket: {
        open(ws) {
          log.debug(`PeerServer: new inbound WS connection`);
          const state = new ConnectionState();
          const handler = new HandshakeHandler(self.identity, data => ws.send(data));
          (ws as unknown as Record<string, unknown>)['_handshake'] = handler;
          (ws as unknown as Record<string, unknown>)['_state'] = state;
        },
        message(ws, raw) {
          try {
            const msg = MessageFactory.deserialize(String(raw)) as PeerMessage;
            const handler = (ws as unknown as Record<string, unknown>)['_handshake'] as HandshakeHandler;
            const state = handler.getState();

            if (!state.isAuthenticated()) {
              self.handleHandshakeMessage(ws, msg, handler);
            } else {
              const nodeId = (ws as unknown as Record<string, unknown>)['_nodeId'] as string;
              if (!nodeId) return;
              if (msg.type === 'PONG') {
                self.peerManager.onPong(nodeId);
                return;
              }
              self.peerManager.emit('message', nodeId, msg);
              self.syncEngine.handleMessage(nodeId, msg);
            }
          } catch (err) {
            log.error(`PeerServer: message parse error: ${err}`);
          }
        },
        close(ws) {
          const nodeId = (ws as unknown as Record<string, unknown>)['_nodeId'] as string | undefined;
          if (nodeId) {
            log.info(`PeerServer: peer disconnected: ${nodeId}`);
            self.peerManager.emit('disconnected', nodeId);
          }
        },
      },
    });

    log.info(`PeerServer: listening on 0.0.0.0:${this.port}`);
  }

  private async handleHandshakeMessage(
    ws: Parameters<NonNullable<ReturnType<typeof Bun.serve>['upgrade']>>[0] extends never ? never : any,
    msg: PeerMessage,
    handler: HandshakeHandler,
  ): Promise<void> {
    if (msg.type === 'HELLO') {
      const result = handler.handleHelloAsReceiver(
        msg.nodeId,
        msg.publicKey,
        msg.timestamp,
        msg.signature,
      );
      if (result === 'reject') {
        ws.close();
      }
    } else if (msg.type === 'RESPONSE') {
      const result = handler.handleResponseAsReceiver(msg.signature);
      if (!result.success) {
        ws.close();
        return;
      }
      const { remoteNodeId, remotePublicKey } = result;
      // Check if node is in our DB
      const node = await this.nodeRepo.findById(remoteNodeId);
      if (!node) {
        // Register as unknown node
        await this.nodeRepo.upsert({
          id: remoteNodeId,
          name: remoteNodeId.slice(0, 8),
          ownerKeyHash: '',
          publicKey: remotePublicKey,
          trusted: false,
        });
      }
      (ws as unknown as Record<string, unknown>)['_nodeId'] = remoteNodeId;
      const state = handler.getState();
      this.peerManager.registerConnection(remoteNodeId, ws as unknown as WebSocket, state);
      this.peerManager.emit('authenticated', remoteNodeId, remotePublicKey);
      log.info(`PeerServer: authenticated peer ${remoteNodeId}`);
    }
  }

  stop(): void {
    this.server?.stop();
    log.info('PeerServer: stopped');
  }
}
