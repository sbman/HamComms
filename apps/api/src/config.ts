import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

export const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  API_HOST: z.string().default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_URL: z.url(),

  DATABASE_URL: z.url(),
  MIGRATION_DATABASE_URL: z.url().optional(),
  DATABASE_APP_ROLE: z
    .string()
    .regex(/^[a-z_][a-z0-9_]*$/, 'must be a plain lower-case role name')
    .optional(),

  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().min(1),

  STORAGE_DRIVER: z.enum(['local']).default('local'),
  STORAGE_LOCAL_PATH: z.string().default('uploads'),
  /** Largest file that can be uploaded, in megabytes (NFR-2.7). */
  UPLOAD_MAX_MB: z.coerce.number().min(1).max(200).default(20),

  /** Absolute session lifetime, regardless of activity (TR-5.2). */
  SESSION_MAX_AGE_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  /** Requests per minute per IP address to login, reset and invitation endpoints (TR-5.7). */
  AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(10),
  /** Check new passwords against Have I Been Pwned (TR-5.5). */
  PASSWORD_BREACH_CHECK: z.stringbool().default(true),
  /**
   * Encrypts two-step sign-in secrets at rest (TR-5.8): 32 random bytes,
   * base64-encoded (`openssl rand -base64 32`). Without it they are stored as is.
   */
  MFA_SECRET_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64-encoded')
    .optional(),
  /** Development role switcher (TR-12.4–12.7). Never allowed in production. */
  DEV_ROLE_SWITCHER: z.stringbool().default(false),
});

const refinedConfigSchema = configSchema.refine(
  (c) => !(c.NODE_ENV === 'production' && c.DEV_ROLE_SWITCHER),
  {
    path: ['DEV_ROLE_SWITCHER'],
    message: 'must not be enabled in production (TR-12.7)',
  },
);

export type Config = z.infer<typeof configSchema>;

export class ConfigError extends Error {}

/**
 * Validates the environment and returns typed settings. Throws a ConfigError
 * listing every problem, so the server refuses to start when settings are
 * missing or invalid (TR-11.6).
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Treat empty strings (e.g. `SMTP_USER=` in .env) as unset.
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const result = refinedConfigSchema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new ConfigError(`Invalid configuration:\n${problems.join('\n')}`);
  }
  return result.data;
}

/** Loads the repository's .env file into process.env, outside production. */
export function loadDotEnv(): void {
  const file = path.join(REPO_ROOT, '.env');
  if (process.env.NODE_ENV !== 'production' && existsSync(file)) {
    process.loadEnvFile(file);
  }
}

export function resolveFromRoot(p: string): string {
  return path.isAbsolute(p) ? p : path.join(REPO_ROOT, p);
}
