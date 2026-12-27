import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';

function loadEnvFile(filePath: string): void {
  if (!existsSync(filePath)) return;
  try {
    const content = readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    /* ignore unreadable .env file */
  }
}

// Load API-local settings before monorepo defaults; existing process env always wins.
loadEnvFile(path.resolve(process.cwd(), 'apps', 'api', '.env'));
loadEnvFile(path.resolve(process.cwd(), '.env'));
loadEnvFile(path.resolve(process.cwd(), '..', '..', '.env'));

function env(name: string, fallback = ''): string {
  return process.env[name] ?? fallback;
}

const isProd = env('NODE_ENV') === 'production';
const accessSecret = env('JWT_ACCESS_SECRET', 'dev-access-secret-change-me');
const refreshSecret = env('JWT_REFRESH_SECRET', 'dev-refresh-secret-change-me');

if (isProd && (accessSecret.includes('change-me') || refreshSecret.includes('change-me'))) {
  console.warn('[config] WARNING: Default JWT secrets are active in production mode. Set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET.');
}

const rawMaxFloors = Number(env('MAX_FLOORS', '10'));
const maxFloors = Number.isFinite(rawMaxFloors) ? Math.max(1, Math.min(25, Math.round(rawMaxFloors))) : 10;
const rawPort = Number(env('PORT', '8000'));
const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 8000;
export const DEFAULT_GROQ_VISION_MODEL = 'qwen/qwen3.8-27b';
export const DEFAULT_GROQ_VISION_FALLBACK_MODEL = 'qwen/qwen3.8-27b';
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';

export const config = {
  port,
  mongoUri: env('MONGODB_URI'),
  clientOrigin: env('CLIENT_ORIGIN', 'http://localhost:5173'),
  accessSecret,
  refreshSecret,
  groqKey: env('GROQ_API_KEY'),
  groqModel: env('GROQ_MODEL', DEFAULT_GROQ_MODEL),
  groqVision: env('GROQ_VISION_MODEL', DEFAULT_GROQ_VISION_MODEL),
  groqVisionFallback: env('GROQ_VISION_FALLBACK_MODEL', DEFAULT_GROQ_VISION_FALLBACK_MODEL),
  maxFloors,
  isProd,
  isTest: env('NODE_ENV') === 'test',
};

export function resolveFromApi(...parts: string[]): string {
  const candidates = [path.resolve(process.cwd(), ...parts), path.resolve(process.cwd(), 'apps', 'api', ...parts)];
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
}
