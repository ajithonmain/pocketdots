import { describe, expect, it } from 'vitest';
import { handleApi, type Env } from '../server/api';
import { SyncEngine } from '../src/sync/engine';
import { fields, memoryRepository, testDatabase } from './helpers';

function cloud(env: Env = { DB: testDatabase() }) {
  let online = true;
  const request = (path: string, init?: RequestInit) =>
    handleApi(new Request(`https://example.test${path}`, init), env);

  async function device(now: () => number = Date.now) {
    const { repository } = await memoryRepository(undefined, now);
    const engine = new SyncEngine(repository, (path, init) =>
      online ? request(path, init) : Promise.reject(new TypeError('offline')),
    );
    const habits = () => repository.getSnapshot().habits;
    const countOn = (date: string) => habits()[0]?.days.get(date)?.length ?? 0;
    return { repository, engine, habits, countOn };
  }

  return { env, request, device, setOnline: (value: boolean) => (online = value) };
}

async function pair() {
  const server = cloud();
  const phone = await server.device();
  const laptop = await server.device();
  const id = phone.repository.createHabit(fields());
  await phone.engine.enable();
  const { code } = await phone.engine.createPairCode();
  await laptop.engine.joinWithCode(code);
  return { server, phone, laptop, id, code };
}

describe('multi device sync', () => {
  it('links a second device with a one time code', async () => {
    const { server, laptop, code } = await pair();
    expect(laptop.habits()).toHaveLength(1);
    const third = await server.device();
    await expect(third.engine.joinWithCode(code)).rejects.toThrow(/not found or expired/);
  });

  it('keeps check-ins made offline on both devices', async () => {
    const { server, phone, laptop, id } = await pair();
    server.setOnline(false);
    phone.repository.addCheckIn(id, '2026-11-02');
    phone.repository.addCheckIn(id, '2026-11-02');
    laptop.repository.addCheckIn(id, '2026-11-02');
    await phone.engine.run();
    expect(phone.engine.getState().phase).toBe('offline');
    expect(phone.repository.getSnapshot().pending).toBe(2);

    server.setOnline(true);
    await phone.engine.run();
    await laptop.engine.run();
    await phone.engine.run();
    expect(phone.countOn('2026-11-02')).toBe(3);
    expect(laptop.countOn('2026-11-02')).toBe(3);
    expect(phone.repository.getSnapshot().pending).toBe(0);
  });

  it('carries removals to the other device', async () => {
    const { phone, laptop, id } = await pair();
    const checkIn = phone.repository.addCheckIn(id, '2026-11-02');
    await phone.engine.run();
    await laptop.engine.run();
    laptop.repository.removeCheckIn(checkIn);
    await laptop.engine.run();
    await phone.engine.run();
    expect(phone.countOn('2026-11-02')).toBe(0);
  });

  it('lets the newer edit win and converges', async () => {
    const server = cloud();
    let clock = 1_000;
    const phone = await server.device(() => clock);
    const laptop = await server.device(() => clock);
    const id = phone.repository.createHabit(fields());
    await phone.engine.enable();
    await laptop.engine.joinWithKey(phone.repository.getSnapshot().meta.vaultKey!);

    clock = 2_000;
    phone.repository.updateHabit(id, { name: 'Older' });
    clock = 3_000;
    laptop.repository.updateHabit(id, { name: 'Newer' });
    await laptop.engine.run();
    await phone.engine.run();
    await laptop.engine.run();
    expect(phone.habits()[0]?.name).toBe('Newer');
    expect(laptop.habits()[0]?.name).toBe('Newer');
  });

  it('keeps an edit made on a device whose clock runs behind', async () => {
    const server = cloud();
    const phone = await server.device(() => 9_000);
    const slow = await server.device(() => 10);
    const id = phone.repository.createHabit(fields());
    await phone.engine.enable();
    await slow.engine.joinWithKey(phone.repository.getSnapshot().meta.vaultKey!);
    slow.repository.updateHabit(id, { name: 'Edited later' });
    await slow.engine.run();
    await phone.engine.run();
    expect(phone.habits()[0]?.name).toBe('Edited later');
  });

  it('pages through more records than one response carries', async () => {
    const server = cloud();
    const phone = await server.device();
    const id = phone.repository.createHabit(fields());
    for (let i = 0; i < 1_234; i += 1) phone.repository.addCheckIn(id, '2026-11-02');
    await phone.engine.enable();
    const laptop = await server.device();
    await laptop.engine.joinWithKey(phone.repository.getSnapshot().meta.vaultKey!);
    expect(laptop.countOn('2026-11-02')).toBe(1_234);
    expect(phone.repository.getSnapshot().pending).toBe(0);
  });

  it('merges data already on the joining device', async () => {
    const { server, phone, laptop } = await pair();
    const tablet = await server.device();
    tablet.repository.createHabit(fields({ name: 'Swim' }));
    await tablet.engine.joinWithKey(phone.repository.getSnapshot().meta.vaultKey!);
    await laptop.engine.run();
    expect(laptop.habits().map((habit) => habit.name)).toContain('Swim');
    expect(tablet.habits()).toHaveLength(2);
  });

  it('keeps local data when the cloud copy is deleted', async () => {
    const { phone, laptop } = await pair();
    await phone.engine.deleteCloudData();
    await laptop.engine.run();
    expect(laptop.engine.getState().phase).toBe('error');
    expect(laptop.habits()).toHaveLength(1);
    expect(phone.habits()).toHaveLength(1);
  });
});

describe('api', () => {
  const key = 'a'.repeat(64);
  const auth = { Authorization: `Bearer ${key}` };

  it('requires a key and a known vault', async () => {
    const server = cloud();
    const body = JSON.stringify({ since: 0, changes: [] });
    expect((await server.request('/api/sync', { method: 'POST', body })).status).toBe(401);
    const unknown = await server.request('/api/sync', { method: 'POST', body, headers: auth });
    expect(unknown.status).toBe(404);
    expect(unknown.headers.get('Cache-Control')).toBe('no-store');
  });

  it('rejects invalid records without storing anything', async () => {
    const server = cloud();
    await server.request('/api/vault', { method: 'POST', headers: auth });
    const body = JSON.stringify({ since: 0, changes: [{ kind: 'habit', id: 'x' }] });
    const response = await server.request('/api/sync', { method: 'POST', body, headers: auth });
    expect(response.status).toBe(400);
  });

  it('keeps vaults apart', async () => {
    const server = cloud();
    const phone = await server.device();
    const stranger = await server.device();
    phone.repository.createHabit(fields());
    await phone.engine.enable();
    await stranger.engine.enable();
    expect(stranger.habits()).toEqual([]);
  });

  it('can require a setup code for new vaults', async () => {
    const server = cloud({ DB: testDatabase(), SETUP_CODE: 'open sesame' });
    const phone = await server.device();
    await expect(phone.engine.enable()).rejects.toThrow(/Setup code/);
    await phone.engine.enable('open sesame');
    expect(phone.engine.getState().phase).toBe('idle');
  });

  it('says when no database is bound', async () => {
    const server = cloud({});
    const phone = await server.device();
    await expect(phone.engine.serverInfo()).resolves.toMatchObject({ sync: false });
    await expect(phone.engine.enable()).rejects.toThrow(/not set up/);
  });
});
