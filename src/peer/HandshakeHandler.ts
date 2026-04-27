import { generateNonce, signData, verifyData } from '../crypto/identity.ts';
import { MessageFactory } from './MessageFactory.ts';
import { ConnectionState } from './ConnectionState.ts';
import type { NodeIdentity } from '../shared/types.ts';

const TIMESTAMP_WINDOW_MS = 30_000;

export type HandshakeSendFn = (data: string) => void;

export type HandshakeResult =
  | { success: true; remoteNodeId: string; remotePublicKey: string }
  | { success: false; reason: string };

export class HandshakeHandler {
  private state = new ConnectionState();
  private pendingNonce: string | null = null;
  private remoteNodeId: string | null = null;
  private remotePublicKey: string | null = null;

  constructor(
    private identity: NodeIdentity,
    private send: HandshakeSendFn,
  ) {}

  // ─── Initiating side (peer client) ────────────────────────────────────────

  initiateHandshake(): void {
    this.state.transition('HANDSHAKING');
    const sig = signData(this.identity.privateKey, String(Date.now()));
    const hello = MessageFactory.hello(
      this.identity.nodeId,
      this.identity.publicKey,
      sig,
    );
    // Re-sign with the actual timestamp in the message
    const correctedSig = signData(this.identity.privateKey, String(hello.timestamp));
    hello.signature = correctedSig;
    this.send(MessageFactory.serialize(hello));
  }

  handleChallengeAsInitiator(nonce: string): void {
    const sig = signData(this.identity.privateKey, nonce);
    this.send(MessageFactory.serialize(MessageFactory.response(sig)));
  }

  // ─── Receiving side (peer server) ─────────────────────────────────────────

  handleHelloAsReceiver(
    remoteNodeId: string,
    remotePublicKey: string,
    timestamp: number,
    signature: string,
  ): 'ok' | 'reject' {
    this.state.transition('HANDSHAKING');
    const age = Math.abs(Date.now() - timestamp);
    if (age > TIMESTAMP_WINDOW_MS) {
      this.send(MessageFactory.serialize(MessageFactory.rejected('Timestamp too old')));
      return 'reject';
    }
    const valid = verifyData(remotePublicKey, String(timestamp), signature);
    if (!valid) {
      this.send(MessageFactory.serialize(MessageFactory.rejected('Invalid HELLO signature')));
      return 'reject';
    }
    this.remoteNodeId = remoteNodeId;
    this.remotePublicKey = remotePublicKey;
    this.pendingNonce = generateNonce();
    this.send(MessageFactory.serialize(MessageFactory.challenge(this.pendingNonce)));
    return 'ok';
  }

  handleResponseAsReceiver(signature: string): HandshakeResult {
    if (!this.pendingNonce || !this.remotePublicKey || !this.remoteNodeId) {
      return { success: false, reason: 'No pending challenge' };
    }
    const valid = verifyData(this.remotePublicKey, this.pendingNonce, signature);
    if (!valid) {
      this.send(MessageFactory.serialize(MessageFactory.rejected('Invalid challenge response')));
      return { success: false, reason: 'Invalid challenge response' };
    }
    this.state.transition('AUTHENTICATED');
    this.send(MessageFactory.serialize(MessageFactory.accepted()));
    return {
      success: true,
      remoteNodeId: this.remoteNodeId,
      remotePublicKey: this.remotePublicKey,
    };
  }

  // Called by initiator on receiving ACCEPTED
  onAccepted(): void {
    this.state.transition('AUTHENTICATED');
  }

  getState(): ConnectionState {
    return this.state;
  }
}
