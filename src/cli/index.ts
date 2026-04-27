#!/usr/bin/env bun
import { defineCommand, runMain } from 'citty';
import { initCommand } from './commands/init.ts';
import { startCommand } from './commands/start.ts';
import { stopCommand, statusCommand } from './commands/stop.ts';
import { nodesCommand, trustCommand, forgetCommand } from './commands/nodes.ts';
import { sharesCommand, shareCommand, unshareCommand } from './commands/shares.ts';
import { codeCommand } from './commands/code.ts';
import { configGetCommand, configSetCommand, configListCommand } from './commands/config.ts';

const main = defineCommand({
  meta: {
    name: 'syncmesh',
    version: '0.2.0',
    description: 'Cross-platform P2P file sync daemon',
  },
  subCommands: {
    init: defineCommand({
      meta: { description: 'Initialize SyncMesh on this machine' },
      args: {
        force: { type: 'boolean', description: 'Re-initialize (creates new identity)', default: false },
      },
      run({ args }) { return initCommand(!!args.force); },
    }),

    start: defineCommand({
      meta: { description: 'Start the daemon' },
      args: {
        detach: { type: 'boolean', alias: 'd', description: 'Run in background', default: false },
      },
      run({ args }) { return startCommand(!!args.detach); },
    }),

    stop: defineCommand({
      meta: { description: 'Stop the daemon' },
      run() { return stopCommand(); },
    }),

    status: defineCommand({
      meta: { description: 'Show daemon status' },
      run() { return statusCommand(); },
    }),

    nodes: defineCommand({
      meta: { description: 'List/manage nodes' },
      args: {
        filter: { type: 'string', description: 'Filter by name or trust level' },
        trust: { type: 'string', description: 'Trust a node by name or ID' },
        forget: { type: 'string', description: 'Remove a node by name or ID' },
      },
      async run({ args }) {
        if (args.trust) return trustCommand(args.trust as string);
        if (args.forget) return forgetCommand(args.forget as string);
        return nodesCommand(args.filter as string | undefined);
      },
    }),

    share: defineCommand({
      meta: { description: 'Add/list/remove shares' },
      args: {
        list: { type: 'boolean', description: 'List active shares', default: false },
        path: { type: 'string', description: 'Local path to share' },
        name: { type: 'string', description: 'Share name (optional)' },
        target: { type: 'string', description: 'Target node ID or name' },
        remove: { type: 'string', description: 'Remove share by name or ID' },
      },
      async run({ args }) {
        if (args.remove) return unshareCommand(args.remove as string);
        if (args.path) return shareCommand(args.path as string, args.name as string | undefined, args.target as string | undefined);
        return sharesCommand();
      },
    }),

    code: defineCommand({
      meta: { description: 'Show your node\'s share code' },
      args: {
        short: { type: 'boolean', description: 'Print short code only' },
        uri: { type: 'boolean', description: 'Print full URI only' },
        qr: { type: 'boolean', description: 'Print QR code (default: true)', default: true },
      },
      run({ args }) { return codeCommand(args as { short?: boolean; uri?: boolean; qr?: boolean }); },
    }),

    config: defineCommand({
      meta: { description: 'Get/set daemon config' },
      args: {
        get: { type: 'string', description: 'Key to get' },
        set: { type: 'string', description: 'Key=value to set (e.g. logLevel=debug)' },
        list: { type: 'boolean', description: 'List all config', default: false },
      },
      async run({ args }) {
        if (args.get) return configGetCommand(args.get as string);
        if (args.set) {
          const [key, ...rest] = (args.set as string).split('=');
          if (!key || rest.length === 0) {
            process.stderr.write('Usage: syncmesh config --set key=value\n');
            return;
          }
          return configSetCommand(key, rest.join('='));
        }
        return configListCommand();
      },
    }),

    ui: defineCommand({
      meta: { description: 'Open the web UI' },
      async run() {
        const port = process.env['SYNCMESH_UI_PORT'] ?? '7701';
        const url = `http://127.0.0.1:${port}`;
        console.log(`Opening ${url}`);
        Bun.spawn(['open', url]);
      },
    }),
  },
});

runMain(main);
