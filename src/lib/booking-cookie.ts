import { createHmac, timingSafeEqual } from 'node:crypto';
import { findSession } from './bookings';
import { SESSIONS } from './conference';

/**
 * The visitor's bookings live in a cookie: base64url(JSON ids) + "." + HMAC.
 * The signature stops edits. It does not stop someone replaying an older
 * cookie of their own, which is acceptable for a demo and stated in the README.
 */

export const BOOKING_COOKIE = 'event_desk_bookings';

const DEV_SECRET = 'local-development-only';

function secret(): string {
  const value = process.env.BOOKING_COOKIE_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('BOOKING_COOKIE_SECRET must be set in production.');
  }
  return DEV_SECRET;
}

function sign(payload: string): Buffer {
  return createHmac('sha256', secret()).update(payload).digest();
}

export function encodeBookings(bookedIds: readonly string[]): string {
  const payload = Buffer.from(JSON.stringify(bookedIds)).toString('base64url');
  return `${payload}.${sign(payload).toString('base64url')}`;
}

/** Returns no bookings when the cookie is missing, malformed or wrongly signed. */
export function decodeBookings(cookie: string | undefined): string[] {
  // Checked even with no cookie, so a deployment without the secret fails on its
  // first page load and not only when someone books.
  secret();

  const [payload, signature, ...rest] = (cookie ?? '').split('.');
  if (!payload || !signature || rest.length > 0) return [];

  const given = Buffer.from(signature, 'base64url');
  const expected = sign(payload);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return [];

  // Signed by us, so the shape is known. Drop ids that left the schedule since.
  const ids = JSON.parse(Buffer.from(payload, 'base64url').toString()) as string[];
  return ids.filter((id) => findSession(SESSIONS, id));
}

/** The Set-Cookie header value. Secure is left off on plain http (localhost). */
export function bookingCookieHeader(bookedIds: readonly string[], secure: boolean): string {
  const parts = [
    `${BOOKING_COOKIE}=${encodeBookings(bookedIds)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 30}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}
