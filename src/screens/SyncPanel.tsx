import { useEffect, useState, type FormEvent } from 'react';
import { engine, useRepository, useSyncState } from '../app/services';
import type { ServerInfo, SyncPhase } from '../sync/engine';
import type { Router } from '../app/router';
import { DotText } from '../dots/Dots';
import { useConfirm } from '../ui/Confirm';
import { Icon } from '../ui/Icon';
import { ActionRow } from '../ui/Rows';
import { Sheet } from '../ui/Sheet';

const ago = (time: number | null, now: number): string => {
  if (time === null) return 'Not synced yet';
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return 'Synced just now';
  if (minutes < 60) return `Synced ${minutes} min ago`;
  return `Synced ${new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`;
};

function useNow(interval: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), interval);
    return () => window.clearInterval(timer);
  }, [interval]);
  return now;
}

/** Runs one action at a time and keeps its error message. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (task: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

/** One line for the Settings row. */
export function useSyncSummary(): { phase: SyncPhase; text: string } {
  const { meta } = useRepository();
  const { phase } = useSyncState();
  const now = useNow(15_000);
  if (!meta.vaultKey) return { phase: 'off', text: 'Off' };
  const text =
    phase === 'syncing'
      ? 'Syncing'
      : phase === 'offline'
        ? 'Offline'
        : phase === 'error'
          ? 'Needs attention'
          : ago(meta.lastSyncedAt, now);
  return { phase, text };
}

export function SyncSheet({ active, router }: { active: boolean; router: Router }) {
  const { meta } = useRepository();
  return (
    <Sheet
      label="Sync"
      active={active}
      onClose={router.close}
      header={
        <>
          <button
            type="button"
            className="icon-button"
            aria-label="Close"
            onClick={() => router.close()}
          >
            <Icon name="close" />
          </button>
          <h2>Sync</h2>
          <span className="icon-button" />
        </>
      }
    >
      <div className="stack">
        {meta.vaultKey ? <Connected vaultKey={meta.vaultKey} /> : <Setup />}
      </div>
    </Sheet>
  );
}

function Setup() {
  const [info, setInfo] = useState<ServerInfo | 'unreachable' | null>(null);
  const [setupCode, setSetupCode] = useState('');
  const [link, setLink] = useState('');
  const { busy, error, run } = useAction();

  useEffect(() => {
    let alive = true;
    const check = () =>
      engine.serverInfo().then(
        (value) => alive && setInfo(value),
        () => alive && setInfo('unreachable'),
      );
    void check();
    window.addEventListener('online', check);
    return () => {
      alive = false;
      window.removeEventListener('online', check);
    };
  }, []);

  if (info === null) return <p className="hint">Checking the server.</p>;
  if (info === 'unreachable' || !info.sync) {
    return (
      <p className="hint">
        Sync is not reachable. Your data stays on this device. Check the connection, or see the
        self-hosting guide to add a database.
      </p>
    );
  }

  const join = (event: FormEvent) => {
    event.preventDefault();
    const value = link.trim();
    void run(() => (value.length > 20 ? engine.joinWithKey(value) : engine.joinWithCode(value)));
  };

  return (
    <>
      <p className="hint">Use the same habits on all your devices. No account needed.</p>
      {info.setupCode && (
        <label className="field">
          <span className="label">Server setup code</span>
          <input
            type="password"
            autoComplete="off"
            value={setupCode}
            onChange={(event) => setSetupCode(event.target.value)}
          />
        </label>
      )}
      <button
        type="button"
        className="button button-red button-block"
        disabled={busy}
        onClick={() => void run(() => engine.enable(setupCode))}
      >
        Turn on sync
      </button>
      <form onSubmit={join} className="join">
        <label className="field">
          <span className="label">Already syncing on another device</span>
          <input
            placeholder="Pairing code or sync key"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={link}
            onChange={(event) => setLink(event.target.value)}
          />
        </label>
        <button type="submit" className="button button-block" disabled={busy || !link.trim()}>
          Link this device
        </button>
        <p className="hint">Habits already on this device are added to the synced set.</p>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function Connected({ vaultKey }: { vaultKey: string }) {
  const { meta, pending } = useRepository();
  const state = useSyncState();
  const confirm = useConfirm();
  const now = useNow(1000);
  const [pairing, setPairing] = useState<{ code: string; expiresAt: number } | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState(false);
  const { busy, error, run } = useAction();
  const left = pairing ? Math.max(0, Math.round((pairing.expiresAt - now) / 1000)) : 0;

  const status =
    state.phase === 'syncing'
      ? 'Syncing'
      : (state.message ??
        `${ago(meta.lastSyncedAt, now)}${pending ? `. ${pending} waiting` : ''}`);

  return (
    <>
      <p className={`panel status status-${state.phase}`} role="status">
        <i /> {status}
      </p>

      <button
        type="button"
        className="button button-red button-block"
        disabled={busy}
        onClick={() => void run(async () => setPairing(await engine.createPairCode()))}
      >
        Link a device
      </button>

      {pairing && left > 0 && (
        <div className="code">
          <DotText text={pairing.code} size={28} />
          <strong>{pairing.code}</strong>
          <p>
            On the other device open Settings, then Sync, and type this code. It works once and
            expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}.
          </p>
        </div>
      )}

      <div className="rows">
        <ActionRow icon="sync" label="Sync now" onClick={() => void engine.run()} />
        <ActionRow
          icon="key"
          label={showKey ? 'Hide sync key' : 'Show sync key'}
          onClick={() => setShowKey(!showKey)}
        />
      </div>

      {showKey && (
        <div className="panel key">
          <code>{vaultKey}</code>
          <p className="hint">
            Anyone with this key can read and change your habits. Keep a copy somewhere private: it
            is the only way back if you lose all your devices.
          </p>
          <button
            type="button"
            className="button button-block"
            onClick={() =>
              void run(async () => {
                await navigator.clipboard.writeText(vaultKey);
                setCopied(true);
              })
            }
          >
            {copied ? 'Copied' : 'Copy key'}
          </button>
        </div>
      )}

      <div className="rows">
        <ActionRow
          icon="unlink"
          label="Disconnect this device"
          onClick={() =>
            confirm({
              title: 'Stop syncing this device?',
              message:
                'Habits stay on this device and in the cloud. Without the sync key or a linked device you cannot reach the cloud copy again.',
              confirmLabel: 'Disconnect',
              onConfirm: () => engine.disconnect(),
            })
          }
        />
        <ActionRow
          icon="trash"
          label="Delete cloud copy"
          danger
          disabled={busy}
          onClick={() =>
            confirm({
              title: 'Delete the cloud copy?',
              message:
                'All synced data is erased from the server and every device stops syncing. Habits already on your devices are kept. This cannot be undone.',
              confirmLabel: 'Delete cloud copy',
              onConfirm: () => void run(() => engine.deleteCloudData()),
            })
          }
        />
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
