import { createHash, randomBytes, generateKeyPairSync, sign, verify } from 'crypto';
import { writeFileSync, readFileSync, chmodSync, existsSync } from 'fs';
import { randomUUID } from 'crypto';
import type { NodeIdentity } from '../shared/types.ts';

const KEY_ALGORITHM = 'ed25519';
const KEY_FORMAT = 'der';
const KEY_TYPE_PRIVATE = 'pkcs8';
const KEY_TYPE_PUBLIC = 'spki';

export function generateIdentity(nodeName: string, ownerPassphrase: string): NodeIdentity {
  const { privateKey, publicKey } = generateKeyPairSync(KEY_ALGORITHM, {
    privateKeyEncoding: { type: KEY_TYPE_PRIVATE, format: KEY_FORMAT },
    publicKeyEncoding: { type: KEY_TYPE_PUBLIC, format: KEY_FORMAT },
  });

  return {
    nodeId: randomUUID(),
    nodeName,
    ownerKeyHash: hashPassphrase(ownerPassphrase),
    publicKey: (publicKey as Buffer).toString('base64'),
    privateKey: (privateKey as Buffer).toString('base64'),
    createdAt: Date.now(),
  };
}

export function signData(privateKeyBase64: string, data: string): string {
  const keyBuffer = Buffer.from(privateKeyBase64, 'base64');
  const privateKey = {
    key: keyBuffer,
    format: KEY_FORMAT as 'der',
    type: KEY_TYPE_PRIVATE as 'pkcs8',
  };
  const signature = sign(null, Buffer.from(data), privateKey);
  return signature.toString('base64');
}

export function verifyData(publicKeyBase64: string, data: string, signatureBase64: string): boolean {
  try {
    const keyBuffer = Buffer.from(publicKeyBase64, 'base64');
    const publicKey = {
      key: keyBuffer,
      format: KEY_FORMAT as 'der',
      type: KEY_TYPE_PUBLIC as 'spki',
    };
    const signature = Buffer.from(signatureBase64, 'base64');
    return verify(null, Buffer.from(data), publicKey, signature);
  } catch {
    return false;
  }
}

export function hashPassphrase(passphrase: string): string {
  return createHash('sha256').update(passphrase).digest('hex');
}

export function hashFile(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

export function generateNonce(): string {
  return randomBytes(32).toString('hex');
}

export function saveIdentity(identity: NodeIdentity, filePath: string): void {
  const { privateKey: _, ...publicFields } = identity;
  // Save private key in the full object — file is chmod 0600
  writeFileSync(filePath, JSON.stringify(identity, null, 2), { encoding: 'utf-8' });
  chmodSync(filePath, 0o600);
}

export function loadIdentity(filePath: string): NodeIdentity {
  if (!existsSync(filePath)) {
    throw new Error(`Identity file not found: ${filePath}. Run 'syncmesh init' first.`);
  }
  const raw = readFileSync(filePath, 'utf-8');
  return JSON.parse(raw) as NodeIdentity;
}

export function shortNodeId(nodeId: string): string {
  // Remove hyphens, take first 8 chars, uppercase
  const clean = nodeId.replace(/-/g, '').slice(0, 8).toUpperCase();
  return `SM-${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
}

export function nodeUri(nodeId: string, relayUrl: string): string {
  const short = nodeId.replace(/-/g, '').slice(0, 8).toLowerCase();
  const relayHost = relayUrl.replace(/^https?:\/\//, '');
  return `sm://${short}@${relayHost}`;
}
