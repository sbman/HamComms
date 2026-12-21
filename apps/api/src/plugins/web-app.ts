import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Hashes of the page's inline scripts (the theme script), for script-src. */
export function inlineScriptHashes(html: string): string[] {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, body]) =>
      `'sha256-${createHash('sha256')
        .update(body ?? '')
        .digest('base64')}'`,
  );
}

/**
 * The web page's Content-Security-Policy (TR-5.14). Everything comes from this
 * origin: self-hosted fonts, no third-party scripts, and inline scripts only
 * when their hash is listed. `'wasm-unsafe-eval'` lets the PDF library run its
 * WebAssembly layout engine; it doesn't allow JavaScript `eval`.
 */
export function pageCsp(html: string, mapOrigin: string | null = null): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${inlineScriptHashes(html).join(' ')}`.trim(),
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    // data: for the PDF library's WebAssembly, which it loads from a data: URL.
    // TR-13.13: map data from the deployment's own bucket, when maps use one.
    `connect-src 'self' data:${mapOrigin ? ` ${mapOrigin}` : ''}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

function filesIn(root: string): Set<string> {
  const found = new Set<string>();
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      found.add(path.relative(root, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
    }
  }
  return found;
}

/**
 * Serves the built web app from the API (TR-11.1), so the site is one origin
 * (TR-1.6). Files under /assets have content hashes in their names and are
 * cached for a year; every other path that isn't a file or an API route gets
 * index.html, and the browser's router takes it from there.
 */
export async function registerWebApp(
  app: FastifyInstance,
  root: string,
  mapOrigin: string | null = null,
): Promise<void> {
  const indexHtml = readFileSync(path.join(root, 'index.html'), 'utf8');
  const csp = pageCsp(indexHtml, mapOrigin);
  const files = filesIn(root);

  await app.register(fastifyStatic, { root, serve: false });

  app.route({
    method: ['GET', 'HEAD'],
    url: '/*',
    config: { access: 'public' },
    handler: async (request, reply) => {
      let pathname: string;
      try {
        pathname = decodeURIComponent(request.url.split('?')[0] ?? '/');
      } catch {
        return reply.callNotFound(); // A malformed address isn't a server error.
      }
      if (pathname.startsWith('/api/')) return reply.callNotFound();

      const file = pathname.slice(1);
      if (file !== 'index.html' && files.has(file)) {
        reply.header(
          'cache-control',
          file.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
        return reply.sendFile(file, { cacheControl: false });
      }
      // Paths that look like files but don't exist are real 404s.
      if (path.extname(file)) return reply.callNotFound();

      return reply
        .header('cache-control', 'no-cache')
        .header('content-security-policy', csp)
        .type('text/html; charset=utf-8')
        .send(indexHtml);
    },
  });
}
