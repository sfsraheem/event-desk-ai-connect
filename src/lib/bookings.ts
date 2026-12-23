import type { Session } from './conference';

/**
 * The booking rules. Pure functions: they take the schedule and the visitor's
 * current bookings, and return a new list or a refusal. Nothing here knows
 * about HTTP, cookies or AI.
 */

export type RefusalCode =
  | 'NOT_FOUND'
  | 'ALREADY_BOOKED'
  | 'NOT_BOOKED'
  | 'SESSION_FULL'
  | 'TIME_CLASH';

export interface Refusal {
  ok: false;
  code: RefusalCode;
  message: string;
  /** Set for TIME_CLASH, so the model can explain the clash or suggest a swap. */
  clashesWith?: { id: string; title: string; date: string; start: string; end: string };
}

export type BookingResult =
  | { ok: true; session: Session; bookedIds: string[] }
  | Refusal;

export function findSession(sessions: readonly Session[], id: string): Session | undefined {
  return sessions.find((session) => session.id === id);
}

/** Back-to-back sessions do not overlap: one may start the minute another ends. */
export function overlaps(a: Session, b: Session): boolean {
  return a.date === b.date && a.start < b.end && b.start < a.end;
}

export function seatsLeft(session: Session, bookedIds: readonly string[]): number {
  const mine = bookedIds.includes(session.id) ? 1 : 0;
  return Math.max(0, session.capacity - session.taken - mine);
}

export function bookSeat(
  sessions: readonly Session[],
  bookedIds: readonly string[],
  id: string,
): BookingResult {
  const session = findSession(sessions, id);
  if (!session) return notFound(id);

  if (bookedIds.includes(id)) {
    return { ok: false, code: 'ALREADY_BOOKED', message: `"${session.title}" is already booked.` };
  }
  if (seatsLeft(session, bookedIds) === 0) {
    return { ok: false, code: 'SESSION_FULL', message: `"${session.title}" has no seats left.` };
  }

  const clash = sessions.find((other) => bookedIds.includes(other.id) && overlaps(session, other));
  if (clash) {
    return {
      ok: false,
      code: 'TIME_CLASH',
      message: `"${session.title}" overlaps with "${clash.title}", which is already booked.`,
      clashesWith: {
        id: clash.id,
        title: clash.title,
        date: clash.date,
        start: clash.start,
        end: clash.end,
      },
    };
  }

  return { ok: true, session, bookedIds: [...bookedIds, id] };
}

export function cancelBooking(
  sessions: readonly Session[],
  bookedIds: readonly string[],
  id: string,
): BookingResult {
  const session = findSession(sessions, id);
  if (!session) return notFound(id);
  if (!bookedIds.includes(id)) {
    return { ok: false, code: 'NOT_BOOKED', message: `"${session.title}" is not booked.` };
  }
  return { ok: true, session, bookedIds: bookedIds.filter((bookedId) => bookedId !== id) };
}

function notFound(id: string): Refusal {
  return {
    ok: false,
    code: 'NOT_FOUND',
    message: `No session has the id "${id}". Use list_sessions to see valid ids.`,
  };
}
