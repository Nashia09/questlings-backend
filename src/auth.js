// Password hashing and login tokens, using only Node's built-in crypto module.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { config } from './config.js';

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;
const TOKEN_LIFETIME_SECONDS = 7 * 24 * 60 * 60; // a week

// We never store passwords. We store a random salt plus the scrypt hash of the password,
// as "scrypt:<salt>:<hash>". scrypt is deliberately slow, which makes guessing expensive.
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt:${salt}:${hash.toString('hex')}`;
}

export async function checkPassword(password, stored) {
  const [scheme, salt, hashHex] = String(stored).split(':');
  if (scheme !== 'scrypt' || !salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scrypt(password, salt, expected.length);
  return crypto.timingSafeEqual(actual, expected); // compares in constant time
}

function sign(text) {
  return crypto.createHmac('sha256', config.authSecret).update(text).digest('base64url');
}

// A token is "<payload>.<signature>". Anyone can read the payload, but only the server
// knows AUTH_SECRET, so only the server can produce a signature that matches it.
export function createToken(user) {
  const payload = {
    sub: user._id.toString(),
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body)}`;
}

// Returns the payload if the token is genuine and unexpired, otherwise null.
export function readToken(token) {
  const [body, signature] = String(token).split('.');
  if (!body || !signature) return null;

  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(body));
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return payload.exp > Date.now() / 1000 ? payload : null;
  } catch {
    return null;
  }
}

// What the frontend is allowed to see about a user.
export function publicUser(user) {
  // profile: what the parent told us in onboarding (children, interests, stops, price), or null.
  return { _id: user._id, name: user.name, email: user.email, role: user.role, profile: user.profile || null };
}
