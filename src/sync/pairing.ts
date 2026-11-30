/*
 * Short pairing codes for linking another device.
 *
 * A linked device derives a lookup id and an encryption key from the code, encrypts
 * the private sync key with AES-GCM and uploads only the id and the ciphertext. The
 * new device derives the same values from the typed code, claims the ciphertext once
 * and decrypts it locally.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
const SALT = 'pocketdots-pairing-v1';
const ITERATIONS = 200_000;

export const KEY_PATTERN = /^[a-f0-9]{64}$/;

export interface SealedPairing {
  id: string;
  payload: string;
}

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

const encode = (text: string) => new TextEncoder().encode(text);

export const generateSyncKey = (): string => toHex(crypto.getRandomValues(new Uint8Array(32)));

/** A code such as K7M2-9QXA. The alphabet has 32 symbols, so there is no modulo bias. */
export function generatePairCode(): string {
  const random = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  const chars = Array.from(random, (byte) => ALPHABET[byte % ALPHABET.length]).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

/** Uppercases and strips separators. Empty when the text cannot be a code. */
export function normalizePairCode(input: string): string {
  const clean = input.toUpperCase().replace(/[\s-]/g, '');
  return clean.length === CODE_LENGTH && [...clean].every((char) => ALPHABET.includes(char))
    ? clean
    : '';
}

async function derive(input: string): Promise<{ id: string; key: CryptoKey }> {
  const code = normalizePairCode(input);
  if (!code) throw new Error('Enter the 8 character code.');
  const material = await crypto.subtle.importKey('raw', encode(code), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: encode(SALT), iterations: ITERATIONS },
      material,
      512,
    ),
  );
  const key = await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
  return { id: toHex(bits.slice(0, 32)), key };
}

export const pairingId = async (code: string): Promise<string> => (await derive(code)).id;

export async function sealSyncKey(code: string, syncKey: string): Promise<SealedPairing> {
  const { id, key } = await derive(code);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encode(syncKey)),
  );
  return { id, payload: btoa(String.fromCharCode(...iv, ...sealed)) };
}

export async function openSyncKey(code: string, payload: string): Promise<string> {
  const { key } = await derive(code);
  try {
    const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
    const plain = new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.slice(0, 12) },
        key,
        bytes.slice(12),
      ),
    );
    if (KEY_PATTERN.test(plain)) return plain;
  } catch {
    // Reported below.
  }
  throw new Error('That code did not work.');
}
