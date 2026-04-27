import type { LogLevel } from '../shared/types.ts';

const LEVELS: Record<LogLevel, number> = { error: 0, warn: 1, info: 2, debug: 3 };

let currentLevel: LogLevel = (process.env['SYNCMESH_LOG'] as LogLevel) ?? 'info';

const COLORS: Record<LogLevel, string> = {
  error: '\x1b[31m',
  warn:  '\x1b[33m',
  info:  '\x1b[36m',
  debug: '\x1b[90m',
};
const RESET = '\x1b[0m';

function write(level: LogLevel, msg: string): void {
  if (LEVELS[level] > LEVELS[currentLevel]) return;
  const ts = new Date().toISOString().slice(11, 23);
  const color = COLORS[level] ?? '';
  const prefix = `${color}[${ts}] ${level.toUpperCase().padEnd(5)}${RESET}`;
  if (level === 'error') {
    process.stderr.write(`${prefix} ${msg}\n`);
  } else {
    process.stdout.write(`${prefix} ${msg}\n`);
  }
}

export const log = {
  error: (msg: string) => write('error', msg),
  warn:  (msg: string) => write('warn',  msg),
  info:  (msg: string) => write('info',  msg),
  debug: (msg: string) => write('debug', msg),
  setLevel: (level: LogLevel) => { currentLevel = level; },
};
