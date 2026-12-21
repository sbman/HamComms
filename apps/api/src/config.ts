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
  /**
   * Trust X-Forwarded-* headers from this many proxy hops (Caddy, Render's
   * load balancer), so client addresses and HTTPS are seen correctly.
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /**
   * Folder holding the built web app (`apps/web/dist`), served by the API
   * with the page's Content-Security-Policy (TR-11.1). Unset in development,
   * where Vite serves it.
   */
  WEB_DIST_PATH: z.string().optional(),

  DATABASE_URL: z.url(),
  MIGRATION_DATABASE_URL: z.url().optional(),
  DATABASE_APP_ROLE: z
    .string()
    .regex(/^[a-z_][a-z0-9_]*$/, 'must be a plain lower-case role name')
    .optional(),
  /**
   * The app role's password. With MIGRATION_DATABASE_URL and DATABASE_APP_ROLE
   * it can stand in for DATABASE_URL, and `pnpm db:migrate` creates the role
   * with it (TR-4.11).
   */
  DATABASE_APP_PASSWORD: z.string().optional(),

  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().min(1),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_PATH: z.string().default('uploads'),
  /** S3-compatible object storage for uploads, e.g. Cloudflare R2 (TR-7.1). */
  S3_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().default('auto'),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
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
  /**
   * Daily database and file backups (TR-11.7–11.9), written by the app's job
   * queue. `none` turns them off (e.g. in development).
   */
  BACKUP_DRIVER: z.enum(['none', 'local', 's3']).default('none'),
  BACKUP_LOCAL_PATH: z.string().default('backups'),
  BACKUP_S3_ENDPOINT: z.url().optional(),
  BACKUP_S3_REGION: z.string().default('auto'),
  BACKUP_S3_BUCKET: z.string().optional(),
  BACKUP_S3_ACCESS_KEY_ID: z.string().optional(),
  BACKUP_S3_SECRET_ACCESS_KEY: z.string().optional(),
  /** When the daily backup runs: a cron expression, in UTC. */
  BACKUP_SCHEDULE: z.string().default('30 9 * * *'),
  BACKUP_KEEP_DAILY: z.coerce.number().int().min(1).default(30),
  BACKUP_KEEP_MONTHLY: z.coerce.number().int().min(0).default(12),
  /** Run database migrations when the container starts (TR-11.5). */
  MIGRATE_ON_START: z.stringbool().default(true),
  /**
   * Error tracking (TR-11.13): a Sentry or GlitchTip DSN. Unhandled server
   * errors, and errors reported by the web app, are sent there.
   */
  ERROR_TRACKING_DSN: z.url().optional(),
  /**
   * Place lookups (TR-13.6): a Nominatim service. The public one is used under
   * its usage policy; a self-hosted copy can point at its own. `off` turns
   * lookups off, and event managers enter regions by hand (NFR-3.7).
   */
  GEOCODER_URL: z.union([z.literal('off'), z.url()]).default('https://nominatim.openstreetmap.org'),
  /**
   * Map data (TR-13.12, TR-13.13): the address of a PMTiles file in a bucket on
   * the deployment's own domain (e.g. https://tiles.hamcomms.org/planet.pmtiles),
   * with the map fonts in `fonts/` and symbols in `sprites/` beside it. The
   * bucket must allow range requests from APP_URL (CORS).
   */
  MAP_TILES_URL: z.url().optional(),
  /**
   * Or a PMTiles file on the app's own disk (development, self-hosting), served
   * by the app at /api/map-data/ with `fonts/` and `sprites/` beside it. With
   * neither set, maps are off and places are entered as text (NFR-1.10).
   */
  MAP_TILES_FILE: z.string().optional(),
  /**
   * Or a private S3-compatible bucket (e.g. Cloudflare R2) holding the PMTiles
   * file and `fonts/` and `sprites/`, passed through by the app at
   * /api/map-data/, so browsers fetch everything from the app's own domain
   * (TR-13.13). The token needs only Object Read.
   */
  MAP_TILES_S3_ENDPOINT: z.url().optional(),
  MAP_TILES_S3_REGION: z.string().default('auto'),
  MAP_TILES_S3_BUCKET: z.string().optional(),
  MAP_TILES_S3_ACCESS_KEY_ID: z.string().optional(),
  MAP_TILES_S3_SECRET_ACCESS_KEY: z.string().optional(),
  /** The tile file's name in that bucket. */
  MAP_TILES_S3_KEY: z
    .string()
    .regex(/^[\w.-]+\.pmtiles$/)
    .default('planet.pmtiles'),
  /**
   * The live licence check for U.S. callsigns in invitation requests
   * (TR-13.1): callook.info, or `off` for no licence check (requests then go
   * to vouching or Administrator review).
   */
  LICENCE_LOOKUP_URL: z.union([z.literal('off'), z.url()]).default('https://callook.info'),
  /**
   * Where this deployment's source code is published (AGPL-3.0 §13), linked
   * from About and the footer. A modified copy must point at its own source.
   */
  SOURCE_CODE_URL: z.url().default('https://github.com/sbman/HamComms'),
  /**
   * Optional R2 figures on the Usage page (FR-16.7, TR-13.10): the Cloudflare
   * account ID and an API token allowed only to read account analytics.
   */
  CLOUDFLARE_ACCOUNT_ID: z
    .string()
    .regex(/^[0-9a-f]{32}$/, 'must be the 32-character account ID')
    .optional(),
  CLOUDFLARE_ANALYTICS_TOKEN: z.string().min(20).optional(),
  /**
   * The R2 cost estimate on the Usage page (FR-16.8, TR-13.17): US dollars per
   * GB-month and per million operations, and the free allowances. Defaults are
   * Cloudflare's R2 Standard prices.
   */
  R2_STORAGE_PRICE_PER_GB: z.coerce.number().min(0).default(0.0185),
  R2_FREE_STORAGE_GB: z.coerce.number().min(0).default(10),
  R2_CLASS_A_PRICE_PER_MILLION: z.coerce.number().min(0).default(4.5),
  R2_FREE_CLASS_A_MILLIONS: z.coerce.number().min(0).default(1),
  R2_CLASS_B_PRICE_PER_MILLION: z.coerce.number().min(0).default(0.36),
  R2_FREE_CLASS_B_MILLIONS: z.coerce.number().min(0).default(10),
  /** Development role switcher (TR-12.4–12.7). Never allowed in production. */
  DEV_ROLE_SWITCHER: z.stringbool().default(false),
});

const S3_SETTINGS = ['ENDPOINT', 'BUCKET', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY'] as const;

const refinedConfigSchema = configSchema.superRefine((c, ctx) => {
  if (c.NODE_ENV === 'production' && c.DEV_ROLE_SWITCHER) {
    ctx.addIssue({
      code: 'custom',
      path: ['DEV_ROLE_SWITCHER'],
      message: 'must not be enabled in production (TR-12.7)',
    });
  }
  if (Boolean(c.CLOUDFLARE_ACCOUNT_ID) !== Boolean(c.CLOUDFLARE_ANALYTICS_TOKEN)) {
    const missing = c.CLOUDFLARE_ACCOUNT_ID
      ? 'CLOUDFLARE_ANALYTICS_TOKEN'
      : 'CLOUDFLARE_ACCOUNT_ID';
    ctx.addIssue({
      code: 'custom',
      path: [missing],
      message: 'is needed with the other Cloudflare setting',
    });
  }
  // Map tiles from a bucket: all four settings, or none.
  if (S3_SETTINGS.some((name) => c[`MAP_TILES_S3_${name}`])) {
    for (const name of S3_SETTINGS) {
      const key = `MAP_TILES_S3_${name}` as const;
      if (!c[key])
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'is needed with the other map settings',
        });
    }
  }
  // Each S3 setting is required when its driver is chosen.
  for (const [driver, prefix] of [
    [c.STORAGE_DRIVER, 'S3_'],
    [c.BACKUP_DRIVER, 'BACKUP_S3_'],
  ] as const) {
    if (driver !== 's3') continue;
    for (const name of S3_SETTINGS) {
      const key = `${prefix}${name}` as keyof Config;
      if (!c[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'is required for s3' });
    }
  }
});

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
  cleaned.DATABASE_URL ??= appDatabaseUrl(cleaned);
  const result = refinedConfigSchema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new ConfigError(`Invalid configuration:\n${problems.join('\n')}`);
  }
  return result.data;
}

/**
 * The app role's connection: the owner's connection with the app role's name
 * and password, when DATABASE_URL isn't given.
 */
function appDatabaseUrl(env: Record<string, string | undefined>): string | undefined {
  const { MIGRATION_DATABASE_URL: owner, DATABASE_APP_ROLE: role } = env;
  const password = env.DATABASE_APP_PASSWORD;
  if (!owner || !role || !password) return undefined;
  try {
    const url = new URL(owner);
    url.username = role;
    url.password = password;
    return url.toString();
  } catch {
    return undefined;
  }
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
