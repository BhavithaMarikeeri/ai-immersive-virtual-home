import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { config } from './config';
import { log } from './log';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = 'ERROR',
  ) {
    super(message);
  }
}

export function requestId(req: Request, res: Response, next: NextFunction): void {
  const id = randomUUID();
  res.setHeader('x-request-id', id);
  (req as Request & { requestId: string }).requestId = id;
  next();
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const reqId = (req as Request & { requestId?: string }).requestId;
  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    const hint = firstIssue ? `${firstIssue.path.join('.') || 'input'}: ${firstIssue.message}` : 'Invalid input';
    res.status(400).json({
      error: { code: 'VALIDATION', message: hint, details: err.flatten(), requestId: reqId },
    });
    return;
  }
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'File exceeds the 10 MB upload limit.' : err.message;
    res.status(400).json({ error: { code: 'UPLOAD', message: msg, requestId: reqId } });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, requestId: reqId } });
    return;
  }
  log.error({ err, requestId: reqId }, 'Unhandled API error');
  const message = config.isProd ? 'Internal server error' : err instanceof Error ? err.message : 'Server error';
  res.status(500).json({ error: { code: 'INTERNAL', message, requestId: reqId } });
}
