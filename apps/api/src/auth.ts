import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import type { Response } from 'express';
import { config } from './config';
import type { Role } from '@aih/shared';

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function randomToken(): string {
  return randomBytes(32).toString('hex');
}

export function signAccess(payload: { sub: string; role: Role; email: string }): string {
  return jwt.sign({ ...payload, typ: 'access' }, config.accessSecret, { expiresIn: '15m' });
}

export function signRefresh(payload: { sub: string }): string {
  return jwt.sign({ ...payload, typ: 'refresh', jti: randomBytes(12).toString('hex') }, config.refreshSecret, { expiresIn: '7d' });
}

export function readToken(
  token: string,
  secret: string,
  expectedType?: 'access' | 'refresh',
): { sub: string; role?: Role; email?: string; typ?: string } | null {
  try {
    const decoded = jwt.verify(token, secret) as { sub?: string; role?: Role; email?: string; typ?: string };
    if (!decoded?.sub) return null;
    if (expectedType && decoded.typ !== expectedType) return null;
    return decoded as { sub: string; role?: Role; email?: string; typ?: string };
  } catch {
    return null;
  }
}

export function setAuthCookies(res: Response, access: string, refresh: string): void {
  const secure = config.isProd;
  const sameSite = config.isProd ? 'none' : 'lax';
  res.cookie('access_token', access, { httpOnly: true, secure, sameSite, path: '/', maxAge: 15 * 60 * 1000 });
  res.cookie('refresh_token', refresh, { httpOnly: true, secure, sameSite, path: '/api/v1/auth', maxAge: 7 * 24 * 3600 * 1000 });
}

export function clearAuthCookies(res: Response): void {
  const secure = config.isProd;
  const sameSite = config.isProd ? 'none' : 'lax';
  res.clearCookie('access_token', { httpOnly: true, secure, sameSite, path: '/' });
  res.clearCookie('refresh_token', { httpOnly: true, secure, sameSite, path: '/api/v1/auth' });
}
