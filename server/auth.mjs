import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getDb } from '../db/index.ts';
import { players, accounts } from '../db/schema.ts';

const uid = () => randomUUID();
const SECRET = process.env.JWT_SECRET || 'lootlet-dev-secret-change-me';
const OWNER_EMAILS = (process.env.LOOTLET_OWNER_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);

export const isOwnerEmail = email => OWNER_EMAILS.includes(email.toLowerCase());
export const hashPassword = password => bcrypt.hashSync(password, 10);
export const verifyPassword = (password, hash) => bcrypt.compareSync(password, hash);

export function signToken(payload) {
  return jwt.sign(payload, SECRET, { expiresIn: '30d' });
}

export function verifyToken(token) {
  try { return jwt.verify(token, SECRET); } catch { return null; }
}

export function setCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.headers.set('Set-Cookie', `lootlet_token=${token}; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax${secure}`);
  return res;
}

export function clearCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.headers.set('Set-Cookie', `lootlet_token=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax${secure}`);
  return res;
}

export function getTokenFromRequest(req) {
  const cookie = req.headers.get('cookie') || '';
  return cookie.match(/(?:^|;\s*)lootlet_token=([\w.-]+)/)?.[1] || null;
}

export async function signup({ email, name, password }) {
  email = String(email || '').trim().toLowerCase();
  name = String(name || '').trim().slice(0, 32);
  if (!email) throw Object.assign(new Error('Email is required.'), { status: 400 });
  if (!name) throw Object.assign(new Error('Display name is required.'), { status: 400 });
  if (!password || password.length < 8) throw Object.assign(new Error('Password must be at least 8 characters.'), { status: 400 });

  const db = getDb();
  const existing = await db.select().from(accounts).where(eq(accounts.email, email));
  if (existing.length) throw Object.assign(new Error('An account with that email already exists.'), { status: 409 });

  const playerId = uid();
  await db.insert(players).values({ id: playerId, name });
  await db.insert(accounts).values({ id: uid(), email, passwordHash: hashPassword(password), playerId });

  const token = signToken({ id: playerId, name, confirmedAt: Date.now(), owner: isOwnerEmail(email) });
  return { token, id: playerId, name };
}

export async function login({ email, password }) {
  email = String(email || '').trim().toLowerCase();
  if (!email || !password) throw Object.assign(new Error('Email and password are required.'), { status: 400 });

  const db = getDb();
  const found = await db.select().from(accounts).where(eq(accounts.email, email));
  if (!found.length) throw Object.assign(new Error('Invalid email or password.'), { status: 401 });
  const record = found[0];
  if (!verifyPassword(password, record.passwordHash)) throw Object.assign(new Error('Invalid email or password.'), { status: 401 });

  const player = (await db.select().from(players).where(eq(players.id, record.playerId)))[0];
  if (!player) throw Object.assign(new Error('Account not found.'), { status: 404 });
  if (player.suspended) throw Object.assign(new Error('This account is suspended.'), { status: 403 });

  const token = signToken({ id: player.id, name: player.name, confirmedAt: Date.now(), owner: isOwnerEmail(email) });
  return { token, id: player.id, name: player.name };
}
