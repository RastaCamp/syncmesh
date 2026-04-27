import type {
  PeerMessage,
  HelloMessage,
  ChallengeMessage,
  ResponseMessage,
  AcceptedMessage,
  RejectedMessage,
  ManifestRequestMessage,
  ManifestMessage,
  FileRequestMessage,
  FileChunkMessage,
  SyncCompleteMessage,
  TrustRequestMessage,
  TrustResponseMessage,
  SpaceInviteMessage,
  PingMessage,
  PongMessage,
  ErrorMessage,
  Manifest,
  ResourceType,
  Permission,
} from '../shared/types.ts';

export class MessageFactory {
  static hello(
    nodeId: string,
    publicKey: string,
    signature: string,
  ): HelloMessage {
    return { type: 'HELLO', nodeId, publicKey, timestamp: Date.now(), signature };
  }

  static challenge(nonce: string): ChallengeMessage {
    return { type: 'CHALLENGE', nonce };
  }

  static response(signature: string): ResponseMessage {
    return { type: 'RESPONSE', signature };
  }

  static accepted(): AcceptedMessage {
    return { type: 'ACCEPTED' };
  }

  static rejected(reason: string): RejectedMessage {
    return { type: 'REJECTED', reason };
  }

  static manifestRequest(resourceId: string, resourceType: ResourceType): ManifestRequestMessage {
    return { type: 'MANIFEST_REQUEST', resourceId, resourceType };
  }

  static manifest(manifest: Manifest): ManifestMessage {
    return { type: 'MANIFEST', manifest };
  }

  static fileRequest(resourceId: string, relativePath: string, offset = 0): FileRequestMessage {
    return { type: 'FILE_REQUEST', resourceId, relativePath, offset };
  }

  static fileChunk(
    resourceId: string,
    relativePath: string,
    offset: number,
    data: string,
    done: boolean,
  ): FileChunkMessage {
    return { type: 'FILE_CHUNK', resourceId, relativePath, offset, data, done };
  }

  static syncComplete(resourceId: string): SyncCompleteMessage {
    return { type: 'SYNC_COMPLETE', resourceId };
  }

  static trustRequest(
    nodeId: string,
    nodeName: string,
    publicKey: string,
    relayUrl: string | null,
  ): TrustRequestMessage {
    return { type: 'TRUST_REQUEST', nodeId, nodeName, publicKey, relayUrl };
  }

  static trustResponse(accepted: boolean): TrustResponseMessage {
    return { type: 'TRUST_RESPONSE', accepted };
  }

  static spaceInvite(
    spaceId: string,
    spaceName: string,
    localPath: string,
    permission: Permission,
    inviterNodeId: string,
  ): SpaceInviteMessage {
    return { type: 'SPACE_INVITE', spaceId, spaceName, localPath, permission, inviterNodeId };
  }

  static ping(): PingMessage {
    return { type: 'PING' };
  }

  static pong(): PongMessage {
    return { type: 'PONG' };
  }

  static error(message: string): ErrorMessage {
    return { type: 'ERROR', message };
  }

  static serialize(msg: PeerMessage): string {
    return JSON.stringify(msg);
  }

  static deserialize(raw: string): PeerMessage {
    return JSON.parse(raw) as PeerMessage;
  }
}
