import { parseRecord } from '../domain/records';
import type { Repository } from '../domain/repository';
import {
  generatePairCode,
  generateSyncKey,
  KEY_PATTERN,
  openSyncKey,
  pairingId,
  sealSyncKey,
} from './pairing';
import { PUSH_LIMIT } from './protocol';

export type SyncPhase = 'off' | 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncState {
  phase: SyncPhase;
  message: string | null;
}

export class SyncError extends Error {
  constructor(
    message: string,
    /** HTTP status, or 0 when the server could not be reached. */
    readonly status: number,
  ) {
    super(message);
  }
}

export interface ServerInfo {
  sync: boolean;
  setupCode: boolean;
}

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;
type Lock = (task: () => Promise<void>) => Promise<void>;

export class SyncEngine {
  private state: SyncState;
  private listeners = new Set<() => void>();
  private running: Promise<void> | null = null;
  private again = false;

  constructor(
    private readonly repository: Repository,
    private readonly fetcher: Fetch = (path, init) => fetch(path, init),
    private readonly lock: Lock = (task) => task(),
  ) {
    this.state = { phase: 'off', message: null };
  }

  getState = (): SyncState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Uploads local changes and downloads remote ones. Safe to call at any time. */
  run(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          await this.lock(() => this.exchange());
        } while (this.again && this.state.phase === 'idle');
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  async serverInfo(): Promise<ServerInfo> {
    const body = await this.request('/api/health');
    return { sync: body.sync === true, setupCode: body.setupCode === true };
  }

  /** Starts syncing this device's data under a new private key. */
  async enable(setupCode = ''): Promise<void> {
    const key = generateSyncKey();
    await this.request('/api/vault', {
      method: 'POST',
      key,
      headers: setupCode ? { 'X-Setup-Code': setupCode } : {},
    });
    this.repository.connect(key);
    await this.run();
  }

  /** Joins existing data using the full sync key. */
  async joinWithKey(input: string): Promise<void> {
    const key = input.trim().toLowerCase();
    if (!KEY_PATTERN.test(key)) throw new SyncError('That is not a sync key.', 400);
    // Fails with 404 before anything local is touched when the key is unknown.
    await this.request('/api/sync', { method: 'POST', key, body: { since: 0, changes: [] } });
    this.repository.connect(key);
    await this.run();
  }

  async joinWithCode(code: string): Promise<void> {
    const id = await pairingId(code);
    const body = await this.request('/api/pair', { method: 'POST', body: { id } });
    await this.joinWithKey(await openSyncKey(code, String(body.payload)));
  }

  /** A one time code that lets another device join. */
  async createPairCode(): Promise<{ code: string; expiresAt: number }> {
    const key = this.requireKey();
    await this.run();
    const code = generatePairCode();
    const body = await this.request('/api/pair', {
      method: 'PUT',
      key,
      body: await sealSyncKey(code, key),
    });
    return { code, expiresAt: Number(body.expiresAt) * 1000 };
  }

  disconnect(): void {
    this.repository.disconnect();
    this.setState({ phase: 'off', message: null });
  }

  async deleteCloudData(): Promise<void> {
    await this.request('/api/vault', { method: 'DELETE', key: this.requireKey() });
    this.disconnect();
  }

  private requireKey(): string {
    const key = this.repository.getSnapshot().meta.vaultKey;
    if (!key) throw new SyncError('Sync is off on this device.', 400);
    return key;
  }

  private async exchange(): Promise<void> {
    const key = this.repository.getSnapshot().meta.vaultKey;
    if (!key) {
      this.setState({ phase: 'off', message: null });
      return;
    }
    this.setState({ phase: 'syncing', message: null });
    try {
      let more = true;
      while (more) {
        const sent = this.repository.pendingRecords(PUSH_LIMIT);
        const since = this.repository.getSnapshot().meta.cursor;
        const body = await this.request('/api/sync', {
          method: 'POST',
          key,
          body: { since, changes: sent },
        });
        // The person may have disconnected while the request was running.
        if (this.repository.getSnapshot().meta.vaultKey !== key) return;
        if (!Array.isArray(body.records) || typeof body.cursor !== 'number') {
          throw new SyncError('The server sent an unexpected reply.', 502);
        }
        this.repository.applySync(sent, body.records.map(parseRecord), body.cursor);
        await this.repository.flushed();
        more = body.hasMore === true || this.repository.pendingRecords(1).length > 0;
      }
      this.setState({ phase: 'idle', message: null });
    } catch (error) {
      const status = error instanceof SyncError ? error.status : -1;
      if (status === 0) {
        this.setState({ phase: 'offline', message: 'Offline. Changes are saved on this device.' });
      } else if (status === 404) {
        this.setState({
          phase: 'error',
          message: 'The cloud copy is gone. Disconnect, then turn sync on again.',
        });
      } else {
        this.setState({
          phase: 'error',
          message: error instanceof Error ? error.message : 'Sync failed.',
        });
      }
    }
  }

  private async request(
    path: string,
    options: {
      method?: string;
      key?: string;
      body?: unknown;
      headers?: Record<string, string>;
    } = {},
  ): Promise<Record<string, unknown>> {
    const headers: Record<string, string> = { ...options.headers };
    if (options.key) headers.Authorization = `Bearer ${options.key}`;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';

    let response: Response;
    try {
      response = await this.fetcher(path, {
        method: options.method ?? 'GET',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        cache: 'no-store',
      });
    } catch {
      throw new SyncError('Could not reach the server.', 0);
    }

    let body: Record<string, unknown>;
    try {
      body = (await response.json()) as Record<string, unknown>;
    } catch {
      // A static only deployment answers /api with a web page.
      throw new SyncError('Sync is not available on this server.', 503);
    }
    if (!response.ok) {
      throw new SyncError(
        typeof body.error === 'string' ? body.error : 'Sync failed.',
        response.status,
      );
    }
    return body;
  }

  private setState(state: SyncState): void {
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }
}
