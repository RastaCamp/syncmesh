import { HandshakeHandler } from '../peer/HandshakeHandler.ts';
import { ConnectionState } from '../peer/ConnectionState.ts';
import { MessageFactory } from '../peer/MessageFactory.ts';
import type { NodeIdentity, NodeInfo, PeerMessage } from '../shared/types.ts';
import type { PeerManager } from '../peer/PeerManager.ts';
import type { SyncEngine } from '../sync/SyncEngine.ts';
import { log } from './logger.ts';

export class PeerClient {
  constructor(
    private identity: NodeIdentity,
    private peerManager: PeerManager,
    private syncEngine: SyncEngine,
  ) {
    // Listen for reconnect events from PeerManager
    this.peerManager.on('reconnect', (nodeId: string, url: string) => {
      void this.connect({ id: nodeId, lastIp: url } as NodeInfo);
    });
  }

  async connect(node: NodeInfo): Promise<void> {
    if (this.peerManager.isConnected(node.id)) return;

    const ip = node.lastIp;
    const port = node.port ?? 7702;
    if (!ip) {
      log.warn(`PeerClient: no IP for node ${node.id}, skipping connect`);
      return;
    }

    const url = `ws://${ip}:${port}`;
    log.info(`PeerClient: connecting to ${node.name} (${url})`);

    try {
      const ws = new WebSocket(url);
      const state = new ConnectionState();
      const handler = new HandshakeHandler(this.identity, data => ws.send(data));

      ws.addEventListener('open', () => {
        log.debug(`PeerClient: WS open → ${url}`);
        handler.initiateHandshake();
      });

      ws.addEventListener('message', async (event) => {
        try {
          const msg = MessageFactory.deserialize(String(event.data)) as PeerMessage;
          if (!state.isAuthenticated()) {
            await this.handleHandshakeMessage(node.id, msg, handler, ws, state);
          } else {
            if (msg.type === 'PONG') {
              this.peerManager.onPong(node.id);
              return;
            }
            this.peerManager.emit('message', node.id, msg);
            this.syncEngine.handleMessage(node.id, msg);
          }
        } catch (err) {
          log.error(`PeerClient: message error for ${node.id}: ${err}`);
        }
      });

      ws.addEventListener('close', () => {
        log.info(`PeerClient: connection closed to ${node.id}`);
        this.peerManager.emit('disconnected', node.id);
      });

      ws.addEventListener('error', (err) => {
        log.warn(`PeerClient: WS error for ${node.id}: ${JSON.stringify(err)}`);
      });

    } catch (err) {
      log.error(`PeerClient: failed to connect to ${node.id}: ${err}`);
    }
  }

  private async handleHandshakeMessage(
    nodeId: string,
    msg: PeerMessage,
    handler: HandshakeHandler,
    ws: WebSocket,
    state: ConnectionState,
  ): Promise<void> {
    if (msg.type === 'CHALLENGE') {
      handler.handleChallengeAsInitiator(msg.nonce);
    } else if (msg.type === 'ACCEPTED') {
      handler.onAccepted();
      this.peerManager.registerConnection(nodeId, ws, handler.getState());
      this.peerManager.emit('authenticated', nodeId, '');
      log.info(`PeerClient: handshake complete with ${nodeId}`);
      // Trigger initial sync
      this.syncEngine.onPeerConnected(nodeId);
    } else if (msg.type === 'REJECTED') {
      log.warn(`PeerClient: handshake rejected by ${nodeId}: ${msg.reason}`);
      ws.close();
    }
  }
}
