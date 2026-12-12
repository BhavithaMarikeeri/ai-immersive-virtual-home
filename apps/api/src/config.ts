import path from 'node:path';
import { existsSync } from 'node:fs';

function env(name: string, fallback = ''): string {
  return process.env[name] ?? fallback;
}

export const config = {
  port: Number(env('PORT', '4000')),
  mongoUri: env('MONGODB_URI'),
  clientOrigin: env('CLIENT_ORIGIN', 'http://localhost:5173'),
  accessSecret: env('JWT_ACCESS_SECRET', 'dev-access-secret-change-me'),
  refreshSecret: env('JWT_REFRESH_SECRET', 'dev-refresh-secret-change-me'),
  groqKey: env('GROQ_API_KEY'),
  groqModel: env('GROQ_MODEL', 'llama-3.3-70b-versatile'),
  groqVision: env('GROQ_VISION_MODEL', 'llama-3.2-90b-vision-preview'),
  isProd: env('NODE_ENV') === 'production',
  isTest: env('NODE_ENV') === 'test',
};

export function resolveFromApi(...parts: string[]): string {
  const candidates = [path.resolve(process.cwd(), ...parts), path.resolve(process.cwd(), 'apps', 'api', ...parts)];
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
}
