import { placeLookupSchema, placeReverseSchema } from '@hamcomms/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireActor } from '../../auth/auth.hooks.ts';
import type { RouteDeps } from '../../lib/deps.ts';
import { AppError, errorResponseSchema, notFound } from '../../lib/errors.ts';
import { findOpenInvitation } from '../invitations/invitations.service.ts';
import { GeocoderUnavailable } from '../../places/geocoder.ts';
import { lookupPlaces, reversePlace } from '../../places/places.service.ts';

const placeSchema = z.object({
  label: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  countryCode: z.string().nullable(),
  regionName: z.string().nullable(),
  regionCode: z.string().nullable(),
  county: z.string().nullable(),
  locality: z.string().nullable(),
  timeZone: z.string().nullable(),
});

/** Place lookup (TR-2.14, TR-13.6): on submit, never while typing; from the server only. */
export const placeRoutes: FastifyPluginAsyncZod<RouteDeps> = async (app, { db, geocoder }) => {
  app.post(
    '/places/lookup',
    {
      config: {
        access: 'authenticated',
        // Per person; the service's own limit is kept by `lookupPlaces`.
        rateLimit: { max: 20, timeWindow: '1 minute' },
      },
      schema: {
        tags: ['places'],
        summary: 'Look up a place by text: matches with region and time zone (TR-2.14, TR-13.8)',
        body: placeLookupSchema,
        response: {
          200: z.object({ places: z.array(placeSchema) }),
          400: errorResponseSchema,
          503: errorResponseSchema,
        },
      },
    },
    async (request) => {
      requireActor(request);
      try {
        return { places: await lookupPlaces(db, geocoder, request.body.query) };
      } catch (err) {
        if (!(err instanceof GeocoderUnavailable)) throw err;
        request.log.warn({ err }, 'Place lookup unavailable');
        throw new AppError(
          503,
          'LOOKUP_UNAVAILABLE',
          'Place lookup isn’t available right now. Enter the country and region yourself.',
        );
      }
    },
  );

  app.post(
    '/places/lookup-for-invitation',
    {
      config: { access: 'public', rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['places'],
        summary:
          'Look up a home location while accepting an invitation (FR-3.7, FR-7.11); needs a valid invitation link',
        body: placeLookupSchema.extend({ token: z.string().min(1) }),
        response: {
          200: z.object({ places: z.array(placeSchema) }),
          400: errorResponseSchema,
          404: errorResponseSchema,
          503: errorResponseSchema,
        },
      },
    },
    async (request) => {
      if (!(await findOpenInvitation(db, request.body.token)))
        throw notFound('This invitation link isn’t valid any more.');
      try {
        return { places: await lookupPlaces(db, geocoder, request.body.query) };
      } catch (err) {
        if (!(err instanceof GeocoderUnavailable)) throw err;
        request.log.warn({ err }, 'Place lookup unavailable');
        throw new AppError(
          503,
          'LOOKUP_UNAVAILABLE',
          'Place lookup isn’t available right now. You can add your home location later in your profile.',
        );
      }
    },
  );

  /** The address at a point chosen on a map (FR-4.25, TR-13.6): only when asked. */
  const reverse = async (
    log: { warn: (o: object, m: string) => void },
    latitude: number,
    longitude: number,
  ) => {
    try {
      return { place: await reversePlace(db, geocoder, latitude, longitude) };
    } catch (err) {
      if (!(err instanceof GeocoderUnavailable)) throw err;
      log.warn({ err }, 'Place lookup unavailable');
      throw new AppError(
        503,
        'LOOKUP_UNAVAILABLE',
        'Finding the address isn’t available right now. The point on the map is kept.',
      );
    }
  };

  app.post(
    '/places/reverse',
    {
      config: { access: 'authenticated', rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        tags: ['places'],
        summary: 'The address at a point chosen on a map (FR-4.25), or null where there is none',
        body: placeReverseSchema,
        response: {
          200: z.object({ place: placeSchema.nullable() }),
          400: errorResponseSchema,
          503: errorResponseSchema,
        },
      },
    },
    async (request) => {
      requireActor(request);
      return reverse(request.log, request.body.latitude, request.body.longitude);
    },
  );

  app.post(
    '/places/reverse-for-invitation',
    {
      config: { access: 'public', rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['places'],
        summary:
          'The address at a point chosen on a map while accepting an invitation (FR-3.7, FR-4.25); needs a valid invitation link',
        body: placeReverseSchema.extend({ token: z.string().min(1) }),
        response: {
          200: z.object({ place: placeSchema.nullable() }),
          400: errorResponseSchema,
          404: errorResponseSchema,
          503: errorResponseSchema,
        },
      },
    },
    async (request) => {
      if (!(await findOpenInvitation(db, request.body.token)))
        throw notFound('This invitation link isn’t valid any more.');
      return reverse(request.log, request.body.latitude, request.body.longitude);
    },
  );
};
