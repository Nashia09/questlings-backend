import { ObjectId } from 'mongodb';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { readToken } from '../auth.js';

// Runs on every request. If the request carries "Authorization: Bearer <token>" and the
// token is genuine, the signed-in user is put on req.user. Otherwise req.user stays empty.
export async function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const payload = header.startsWith('Bearer ') ? readToken(header.slice(7)) : null;

  if (payload && ObjectId.isValid(payload.sub)) {
    const user = await collection('users').findOne(
      { _id: new ObjectId(payload.sub) },
      { projection: { passwordHash: 0 } },
    );
    if (user) req.user = user;
  }
  next();
}

// Put in front of routes that need a signed-in parent.
export function requireAuth(req, res, next) {
  if (!req.user) throw new HttpError(401, 'Please sign in first');
  next();
}

// Put in front of admin routes: a signed-in parent whose account has role "admin".
// Admins are made with `npm run make-admin -- someone@example.com`, never through the API.
export function requireAdmin(req, res, next) {
  if (!req.user) throw new HttpError(401, 'Please sign in first');
  if (req.user.role !== 'admin') throw new HttpError(403, 'Only Questlings admins can do that');
  next();
}
