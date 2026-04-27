import * as p from '@clack/prompts';
import QRCode from 'qrcode';
import { ipc } from '../ipc-client.ts';

interface CodeResponse {
  shortCode: string;
  uri: string;
  nodeId: string;
  nodeName: string;
  publicKey: string;
}

export async function codeCommand(opts: {
  short?: boolean;
  uri?: boolean;
  qr?: boolean;
}): Promise<void> {
  try {
    const data = await ipc<CodeResponse>('GET', '/code');

    if (opts.short) { console.log(data.shortCode); return; }
    if (opts.uri) { console.log(data.uri); return; }

    // Default: show everything
    console.log(`\nShare Code: \x1b[1;35m${data.shortCode}\x1b[0m`);
    console.log(`URI:        ${data.uri}`);
    console.log(`Node:       ${data.nodeName}`);
    console.log(`Node ID:    ${data.nodeId}\n`);

    if (opts.qr !== false) {
      const qrString = await QRCode.toString(data.uri, { type: 'terminal', small: true });
      console.log(qrString);
    }
  } catch (err) {
    p.log.error(`${err}`);
  }
}
