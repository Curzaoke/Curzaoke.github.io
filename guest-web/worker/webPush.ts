/**
 * Zero-dependency Web Push (VAPID ES256 + RFC 8291 aes128gcm) implementation
 * built natively on Cloudflare Workers Web Crypto API.
 * Works with Apple iOS 16.4+ PWA Push, Android Chrome FCM, and Desktop browsers.
 */

export interface PushSubRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  mode?: 'now' | 'next' | 'missed' | 'test' | 'last_call' | 'duet' | 'duet_matched';
  requestId?: string;
  gigId?: string;
  guestUid?: string;
  apiBase?: string;
}

function b64UrlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function b64UrlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

async function hmacSha256(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, toArrayBuffer(data));
  return new Uint8Array(sig);
}

async function hkdfExpand(
  prk: Uint8Array,
  info: Uint8Array,
  length: number
): Promise<Uint8Array> {
  const input = concatBytes(info, new Uint8Array([1]));
  const okm = await hmacSha256(prk, input);
  return okm.slice(0, length);
}

async function signVapidJwt(
  audience: string,
  subject: string,
  privateJwk: JsonWebKey
): Promise<string> {
  const te = new TextEncoder();
  const header = b64UrlEncode(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payload = b64UrlEncode(te.encode(JSON.stringify({ aud: audience, exp, sub: subject })));
  const unsigned = `${header}.${payload}`;

  const key = await crypto.subtle.importKey(
    'jwk',
    privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  // Web Crypto ECDSA produces raw IEEE P1363 (r || s, 64 bytes) — exact format JWT ES256 requires!
  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    te.encode(unsigned)
  );
  return `${unsigned}.${b64UrlEncode(new Uint8Array(sigBuf))}`;
}

async function encryptRfc8291Payload(
  plaintext: Uint8Array,
  clientPublicKeyB64: string,
  authSecretB64: string
): Promise<Uint8Array> {
  const te = new TextEncoder();
  const uaPublicBytes = b64UrlDecode(clientPublicKeyB64);
  const authSecret = b64UrlDecode(authSecretB64);

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(uaPublicBytes),
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );

  // Generate ephemeral server ECDH keypair
  const asKeyPair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )) as CryptoKeyPair;

  const asPublicRaw = (await crypto.subtle.exportKey('raw', asKeyPair.publicKey)) as ArrayBuffer;
  const asPublicBytes = new Uint8Array(asPublicRaw);

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey } as unknown as SubtleCryptoDeriveKeyAlgorithm,
      asKeyPair.privateKey,
      256
    )
  );

  // PRK_key = HMAC-SHA-256(auth_secret, ecdh_secret)
  const prkKey = await hmacSha256(authSecret, ecdhSecret);

  // IKM = HKDF-Expand(PRK_key, "WebPush: info\0" || ua_public || as_public, 32)
  const keyInfo = concatBytes(
    te.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  );
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  // Random 16-byte salt
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmacSha256(salt, ikm);

  // CEK (16 bytes) & Nonce (12 bytes)
  const cek = await hkdfExpand(prk, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExpand(prk, te.encode('Content-Encoding: nonce\0'), 12);

  // Pad plaintext with 0x02 delimiter (final record)
  const paddedPlaintext = concatBytes(plaintext, new Uint8Array([2]));

  const aesKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(cek),
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(nonce) },
      aesKey,
      toArrayBuffer(paddedPlaintext)
    )
  );

  // RFC 8188 aes128gcm header: salt(16) || rs(4, BE=4096) || idlen(1=65) || keyid(65)
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096, false);
  const header = concatBytes(salt, rs, new Uint8Array([asPublicBytes.length]), asPublicBytes);

  return concatBytes(header, ciphertext);
}

function parseVapidPrivateJwk(raw: string): JsonWebKey {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as JsonWebKey;
  }
  // Support base64url-encoded JWK (immune to shell quote stripping!)
  const decodedBytes = b64UrlDecode(trimmed);
  const jsonText = new TextDecoder().decode(decodedBytes);
  return JSON.parse(jsonText) as JsonWebKey;
}

export async function sendWebPushNotification(
  sub: PushSubRecord,
  payload: WebPushPayload,
  vapidPublicKey: string,
  vapidPrivateJwkRaw: string
): Promise<{ ok: boolean; status: number; gone: boolean; errorDetail?: string }> {
  if (!vapidPublicKey || !vapidPrivateJwkRaw) {
    return { ok: false, status: 0, gone: false, errorDetail: 'Missing VAPID keys' };
  }
  try {
    const endpointUrl = new URL(sub.endpoint);
    const audience = `${endpointUrl.protocol}//${endpointUrl.host}`;
    const privateJwk = parseVapidPrivateJwk(vapidPrivateJwkRaw);
    const jwt = await signVapidJwt(audience, 'mailto:curzaoke@curzaoke.github.io', privateJwk);

    const plaintext = new TextEncoder().encode(JSON.stringify(payload));
    const encryptedBody = await encryptRfc8291Payload(plaintext, sub.p256dh, sub.auth);

    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `vapid t=${jwt}, k=${vapidPublicKey}`,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '180',
        Urgency: 'high',
      },
      body: toArrayBuffer(encryptedBody),
    });

    const errText = res.ok ? undefined : (await res.text().catch(() => '')).slice(0, 140);
    return {
      ok: res.ok,
      status: res.status,
      gone: res.status === 404 || res.status === 410,
      errorDetail: errText,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      gone: false,
      errorDetail: err instanceof Error ? err.message : 'Push crypto error',
    };
  }
}
