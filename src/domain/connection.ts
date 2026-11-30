/*
 * Mobile browsers sometimes leave a database open request unanswered, or drop the
 * connection while the app is in the background. This keeps one connection, gives
 * up on a silent open quickly, and reconnects once when an operation fails.
 */
export interface Closable {
  close(): void;
}

export interface ConnectionOptions {
  timeout?: number;
  attempts?: number;
}

export type Use<T> = <R>(task: (connection: T) => Promise<R>) => Promise<R>;

export function reliableConnection<T extends Closable>(
  open: (lost: () => void) => Promise<T>,
  { timeout = 2500, attempts = 3 }: ConnectionOptions = {},
): Use<T> {
  let current: Promise<T> | null = null;

  const drop = () => {
    const old = current;
    current = null;
    old?.then(
      (connection) => connection.close(),
      () => {},
    );
  };

  const attempt = () =>
    new Promise<T>((resolve, reject) => {
      let abandoned = false;
      const timer = setTimeout(() => {
        abandoned = true;
        reject(new Error('Storage did not respond'));
      }, timeout);
      open(drop).then(
        (connection) => {
          clearTimeout(timer);
          if (abandoned) connection.close();
          else resolve(connection);
        },
        (error: unknown) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });

  const connect = async (): Promise<T> => {
    for (let count = 1; ; count += 1) {
      try {
        return await attempt();
      } catch (error) {
        if (count >= attempts) throw error;
      }
    }
  };

  return async (task) => {
    const used = (current ??= connect());
    try {
      return await task(await used);
    } catch {
      // Another task may already have reconnected.
      if (current === used) drop();
      return task(await (current ??= connect()));
    }
  };
}
