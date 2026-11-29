import { ObjectId } from 'mongodb';
import { collection } from '../db.js';
import { HttpError } from '../errors.js';
import { readToken } from '../auth.js';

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

export function requireAuth(req, res, next) {
  if (!req.user) throw new HttpError(401, 'Please sign in first');
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) throw new HttpError(401, 'Please sign in first');
  if (req.user.role !== 'admin') throw new HttpError(403, 'Only Questlings admins can do that');
  next();
}
