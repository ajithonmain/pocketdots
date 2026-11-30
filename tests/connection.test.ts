import { describe, expect, it } from 'vitest';
import { reliableConnection } from '../src/domain/connection';

const fake = () => ({ closed: false, close() { this.closed = true; } });
type Fake = ReturnType<typeof fake>;

describe('database connection', () => {
  it('reuses one connection', async () => {
    let opened = 0;
    const use = reliableConnection(async () => {
      opened += 1;
      return fake();
    });
    await Promise.all([use(async () => 1), use(async () => 2)]);
    await use(async () => 3);
    expect(opened).toBe(1);
  });

  it('tries again when opening gets no answer, and closes a late reply', async () => {
    const late = fake();
    let opened = 0;
    const use = reliableConnection<Fake>(
      () => {
        opened += 1;
        return opened === 1
          ? new Promise((resolve) => setTimeout(() => resolve(late), 40))
          : Promise.resolve(fake());
      },
      { timeout: 10 },
    );
    expect(await use(async (connection) => connection === late)).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(late.closed).toBe(true);
  });

  it('reconnects when the connection has been lost', async () => {
    const connections: Fake[] = [];
    const use = reliableConnection(async () => {
      const connection = fake();
      connections.push(connection);
      return connection;
    });
    await use(async () => undefined);
    connections[0]!.close();
    const result = await use(async (connection) => {
      if (connection.closed) throw new Error('connection is closing');
      return 'saved';
    });
    expect(result).toBe('saved');
    expect(connections).toHaveLength(2);
  });

  it('gives up when storage never answers', async () => {
    const use = reliableConnection<Fake>(() => new Promise(() => {}), { timeout: 5, attempts: 2 });
    await expect(use(async () => 1)).rejects.toThrow('did not respond');
  });
});
