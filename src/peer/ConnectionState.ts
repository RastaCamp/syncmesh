export type ConnectionStateValue =
  | 'CONNECTING'
  | 'HANDSHAKING'
  | 'AUTHENTICATED'
  | 'SYNCING'
  | 'IDLE'
  | 'CLOSED';

const VALID_TRANSITIONS: Record<ConnectionStateValue, ConnectionStateValue[]> = {
  CONNECTING:    ['HANDSHAKING', 'CLOSED'],
  HANDSHAKING:   ['AUTHENTICATED', 'CLOSED'],
  AUTHENTICATED: ['SYNCING', 'IDLE', 'CLOSED'],
  SYNCING:       ['IDLE', 'CLOSED'],
  IDLE:          ['SYNCING', 'CLOSED'],
  CLOSED:        [],
};

export class ConnectionState {
  private current: ConnectionStateValue = 'CONNECTING';

  get value(): ConnectionStateValue {
    return this.current;
  }

  transition(next: ConnectionStateValue): void {
    const allowed = VALID_TRANSITIONS[this.current];
    if (!allowed?.includes(next)) {
      throw new Error(`Invalid transition: ${this.current} → ${next}`);
    }
    this.current = next;
  }

  is(state: ConnectionStateValue): boolean {
    return this.current === state;
  }

  isAuthenticated(): boolean {
    return this.current === 'AUTHENTICATED' || this.current === 'SYNCING' || this.current === 'IDLE';
  }
}
