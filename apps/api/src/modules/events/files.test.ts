import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  createTestApp,
  createUser,
  giveEventRole,
  resetDatabase,
  signIn,
  type SignedIn,
  type TestContext,
} from '../../../test/helpers.ts';
import type { Event } from '../../db/schema/index.ts';

/** A multipart/form-data body with one file. */
function multipart(fileName: string, data: Buffer, contentType = 'application/octet-stream') {
  const boundary = '----hamcomms-test-boundary';
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    ),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe('event documentation files (FR-4.7, NFR-2.7, TR-7)', () => {
  let t: TestContext;
  let event: Event;
  let other: Event;
  let coordinator: SignedIn;
  let operator: SignedIn;
  let organizer: SignedIn;

  beforeAll(async () => {
    t = await createTestApp({ config: { UPLOAD_MAX_MB: '1' } });
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetDatabase();
    event = await createEvent(t.db, 'Ridgeline 100K');
    other = await createEvent(t.db, 'Canyon 50');
    const coord = await createUser(t.db);
    const org = await createUser(t.db, { kind: 'organizer' });
    await giveEventRole(t.db, coord.id, event.id, 'coordinator');
    await giveEventRole(t.db, org.id, event.id, 'organizer');
    coordinator = await signIn(t.app, coord.email);
    operator = await signIn(t.app, (await createUser(t.db)).email);
    organizer = await signIn(t.app, org.email);
  });

  const upload = (as: SignedIn, eventId: string, fileName: string, data: Buffer) => {
    const { body, contentType } = multipart(fileName, data);
    return t.app.inject({
      method: 'POST',
      url: `/api/v1/events/${eventId}/files`,
      headers: { ...as.headers, 'content-type': contentType },
      payload: body,
    });
  };

  it('an event manager attaches a PDF; operators and organizers download it through the API', async () => {
    const res = await upload(coordinator, event.id, 'Course map.pdf', PDF);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      name: 'Course map.pdf',
      contentType: 'application/pdf',
      sizeBytes: PDF.length,
    });
    const id = res.json().id;

    const listed = await t.app.inject({
      method: 'GET',
      url: `/api/v1/events/${event.id}/files`,
      headers: operator.headers,
    });
    expect(listed.json().files).toEqual([expect.objectContaining({ id, name: 'Course map.pdf' })]);

    const download = await t.app.inject({
      method: 'GET',
      url: `/api/v1/events/${event.id}/files/${id}`,
      headers: organizer.headers,
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toBe('application/pdf');
    expect(download.headers['content-disposition']).toContain('attachment');
    expect(download.headers['x-content-type-options']).toBe('nosniff');
    expect(download.rawPayload.equals(PDF)).toBe(true);
  });

  it('TR-7.4 files are not served without permission', async () => {
    const id = (await upload(coordinator, event.id, 'map.pdf', PDF)).json().id;
    // Through another event's address, or signed out.
    const wrongEvent = await t.app.inject({
      method: 'GET',
      url: `/api/v1/events/${other.id}/files/${id}`,
      headers: operator.headers,
    });
    expect(wrongEvent.statusCode).toBe(404);
    const signedOut = await t.app.inject({
      method: 'GET',
      url: `/api/v1/events/${event.id}/files/${id}`,
    });
    expect(signedOut.statusCode).toBe(401);
  });

  it('TR-7.3 checks the type from the content, not the name', async () => {
    // An HTML page renamed to .pdf is refused.
    const fake = await upload(
      coordinator,
      event.id,
      'map.pdf',
      Buffer.from('<html><script>x</script></html>'),
    );
    expect(fake.statusCode).toBe(415);
    // A real PNG with the wrong extension is accepted as a PNG.
    const png = await upload(coordinator, event.id, 'photo.pdf', PNG);
    expect(png.json().contentType).toBe('image/png');
    // Plain text is accepted by extension when the content is text.
    const text = await upload(
      coordinator,
      event.id,
      'frequencies.txt',
      Buffer.from('146.520 simplex\n'),
    );
    expect(text.json().contentType).toBe('text/plain');
    // Binary content with a text extension is refused.
    const binary = await upload(coordinator, event.id, 'data.txt', Buffer.from([0, 1, 2, 3]));
    expect(binary.statusCode).toBe(415);
  });

  it('NFR-2.7 refuses files over the size limit', async () => {
    const big = Buffer.concat([PDF, Buffer.alloc(1024 * 1024 + 1, 32)]);
    const res = await upload(coordinator, event.id, 'big.pdf', big);
    expect(res.statusCode).toBe(413);
    expect(res.json().error.message).toContain('1 MB');
  });

  it('TR-7.2 keeps only a safe display name', async () => {
    const res = await upload(coordinator, event.id, '../../etc/passwd.txt', Buffer.from('hello'));
    expect(res.json().name).toBe('passwd.txt');
  });

  it('only event managers upload and remove files', async () => {
    expect((await upload(operator, event.id, 'map.pdf', PDF)).statusCode).toBe(403);
    expect((await upload(organizer, event.id, 'map.pdf', PDF)).statusCode).toBe(403);
    const id = (await upload(coordinator, event.id, 'map.pdf', PDF)).json().id;
    const url = `/api/v1/events/${event.id}/files/${id}`;
    expect(
      (await t.app.inject({ method: 'DELETE', url, headers: operator.headers })).statusCode,
    ).toBe(403);
    expect(
      (await t.app.inject({ method: 'DELETE', url, headers: coordinator.headers })).statusCode,
    ).toBe(200);
    expect((await t.app.inject({ method: 'GET', url, headers: operator.headers })).statusCode).toBe(
      404,
    );
  });
});
