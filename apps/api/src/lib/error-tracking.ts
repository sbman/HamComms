import { randomUUID } from 'node:crypto';
import { redactUrl } from './logger.ts';

/**
 * Error tracking (TR-11.13): sends errors to Sentry or GlitchTip using
 * Sentry's envelope format, with no SDK. Only the error, its stack and the
 * request's method and path are sent; never request bodies, cookies or names
 * and email addresses.
 */
export interface ErrorReporter {
  capture(err: unknown, context?: ErrorContext): void;
  /** Waits for reports still being sent, e.g. before the process exits. */
  flush(): Promise<void>;
}

export interface ErrorContext {
  /** `node` for the server; `javascript` for errors reported by the web app. */
  platform?: 'node' | 'javascript';
  method?: string;
  url?: string;
  tags?: Record<string, string>;
}

export const noErrorReporter: ErrorReporter = { capture: () => {}, flush: async () => {} };

interface Frame {
  function?: string;
  filename: string;
  lineno?: number;
  colno?: number;
}

/** Stack frames from a V8 or Firefox/Safari stack, oldest first as Sentry expects. */
export function parseStack(stack: string | undefined): Frame[] {
  const frames: Frame[] = [];
  for (const line of (stack ?? '').split('\n')) {
    const v8 = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line);
    const gecko = /^\s*(.*?)@(.+?):(\d+):(\d+)$/.exec(line);
    const m = v8 ?? gecko;
    if (!m) continue;
    frames.push({
      ...(m[1] ? { function: m[1] } : {}),
      filename: redactUrl(m[2] ?? ''),
      lineno: Number(m[3]),
      colno: Number(m[4]),
    });
  }
  return frames.reverse();
}

function describe(err: unknown): { type: string; value: string; stack?: string } {
  if (err instanceof Error) return { type: err.name, value: err.message, stack: err.stack };
  return { type: 'Error', value: String(err) };
}

export function createErrorReporter(
  dsn: string | undefined,
  options: { environment: string; release?: string; onFailure?: (err: unknown) => void },
): ErrorReporter {
  if (!dsn) return noErrorReporter;
  const parsed = new URL(dsn);
  const key = decodeURIComponent(parsed.username);
  const segments = parsed.pathname.split('/').filter(Boolean);
  const project = segments.pop();
  const prefix = segments.length ? `/${segments.join('/')}` : '';
  const endpoint = `${parsed.protocol}//${parsed.host}${prefix}/api/${project}/envelope/`;
  const auth = `Sentry sentry_version=7, sentry_key=${key}, sentry_client=hamcomms/1`;
  const pending = new Set<Promise<void>>();

  return {
    capture(err, context = {}) {
      const { type, value, stack } = describe(err);
      const eventId = randomUUID().replaceAll('-', '');
      const event = {
        event_id: eventId,
        timestamp: Date.now() / 1000,
        platform: context.platform ?? 'node',
        level: 'error',
        environment: options.environment,
        ...(options.release ? { release: options.release } : {}),
        exception: {
          values: [
            { type, value: value.slice(0, 2000), stacktrace: { frames: parseStack(stack) } },
          ],
        },
        ...(context.method || context.url
          ? { request: { method: context.method, url: redactUrl(context.url ?? '') } }
          : {}),
        ...(context.tags ? { tags: context.tags } : {}),
      };
      const body = [
        JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() }),
        JSON.stringify({ type: 'event' }),
        JSON.stringify(event),
      ].join('\n');
      const sending = fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-sentry-envelope', 'x-sentry-auth': auth },
        body,
        signal: AbortSignal.timeout(5000),
      })
        .then((res) => {
          if (!res.ok) throw new Error(`Error tracking answered ${res.status}`);
        })
        .catch((failure: unknown) => options.onFailure?.(failure))
        .finally(() => pending.delete(sending));
      pending.add(sending);
    },
    async flush() {
      await Promise.all([...pending]);
    },
  };
}
