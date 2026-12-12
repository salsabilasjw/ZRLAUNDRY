import crypto from 'crypto';

const TOKEN_SECRET =
  process.env.STAFF_JWT_SECRET ||
  process.env.SUPABASE_SECRET_KEY ||
  'zrlaundry-local-staff-secret-change-in-prod';

const TOKEN_TTL_SECONDS = 24 * 60 * 60; // 24 jam

function toBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64Url(input) {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signStaffToken(payload) {
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
  const body = toBase64Url(JSON.stringify({ ...payload, exp }));
  const unsigned = `${header}.${body}`;
  const signature = toBase64Url(
    crypto.createHmac('sha256', TOKEN_SECRET).update(unsigned).digest()
  );
  return `${unsigned}.${signature}`;
}

export function verifyStaffToken(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;

    const [header, body, signature] = parts;
    const unsigned = `${header}.${body}`;
    const expectedSig = toBase64Url(
      crypto.createHmac('sha256', TOKEN_SECRET).update(unsigned).digest()
    );

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const decoded = JSON.parse(fromBase64Url(body));
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }

    return decoded;
  } catch {
    return null;
  }
}
