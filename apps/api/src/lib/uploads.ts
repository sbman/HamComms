import type { FastifyReply, FastifyRequest } from 'fastify';
import { fileTypeFromBuffer } from 'file-type';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { AppError } from './errors.ts';

// Uploads shared by event documentation and after-action reports (TR-7.2–7.4, NFR-2.7).

/**
 * File types that may be uploaded (TR-7.3), identified from the
 * file's content. Plain text has no signature, so it is accepted by extension
 * when the content really is text.
 */
const ALLOWED_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
  'application/vnd.oasis.opendocument.presentation': 'odp',
};
const TEXT_TYPES: Record<string, string> = { txt: 'text/plain', csv: 'text/csv', md: 'text/plain' };

const notAllowed = () =>
  new AppError(
    415,
    'FILE_TYPE_NOT_ALLOWED',
    'That type of file can’t be uploaded. Use PDF, an image, plain text, or a Word, Excel, PowerPoint or OpenDocument file.',
  );

function isText(data: Buffer): boolean {
  if (data.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(data);
    return true;
  } catch {
    return false;
  }
}

/** What a file is, from its content (TR-7.3); throws if it isn't allowed. */
export async function identify(data: Buffer, fileName: string) {
  const detected = await fileTypeFromBuffer(data);
  if (detected) {
    const extension = ALLOWED_TYPES[detected.mime];
    if (!extension) throw notAllowed();
    return { contentType: detected.mime, extension };
  }
  const extension = path.extname(fileName).slice(1).toLowerCase();
  const contentType = TEXT_TYPES[extension];
  if (!contentType || !isText(data)) throw notAllowed();
  return { contentType, extension };
}

/** Keeps a display name only: no folders, control characters or overlong names. */
export function cleanName(name: string): string {
  const base = path
    .basename(name.replaceAll('\\', '/'))
    .replace(/[\p{Cc}"]/gu, '')
    .trim();
  return (base || 'file').slice(-200);
}

/**
 * Reads the single uploaded file from a multipart request, refusing empty,
 * oversized or disallowed files.
 */
export async function readUpload(request: FastifyRequest, maxMb: number) {
  const upload = await request.file().catch(() => undefined);
  if (!upload) throw new AppError(400, 'VALIDATION_ERROR', 'Choose a file to upload.');
  let data: Buffer;
  try {
    data = await upload.toBuffer();
  } catch {
    throw new AppError(413, 'FILE_TOO_LARGE', `Files can be at most ${maxMb} MB.`);
  }
  if (data.length === 0) throw new AppError(400, 'VALIDATION_ERROR', 'That file is empty.');
  const name = cleanName(upload.filename);
  return { data, name, ...(await identify(data, name)) };
}

/** Sends a stored file as a download that browsers won't display inline (TR-7.4). */
export function sendFile(
  reply: FastifyReply,
  file: { originalName: string; contentType: string; sizeBytes: number },
  data: Buffer | Readable,
) {
  // Quotes and backslashes would end or escape the quoted filename early.
  const ascii = file.originalName.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return reply
    .header('content-type', file.contentType)
    .header('content-length', file.sizeBytes)
    .header(
      'content-disposition',
      `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
    )
    .header('cache-control', 'private, no-store')
    .send(data);
}
