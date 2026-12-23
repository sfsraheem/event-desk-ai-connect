import { describe, expect, it } from 'vitest';
import { bookSeat, cancelBooking, overlaps, seatsLeft } from '@/lib/bookings';
import { SESSIONS, type Session } from '@/lib/conference';

function session(id: string, start: string, end: string, extra: Partial<Session> = {}): Session {
  return {
    id,
    title: id,
    speaker: 'Someone',
    room: 'Room',
    date: '2027-03-10',
    start,
    end,
    capacity: 10,
    taken: 0,
    description: '',
    ...extra,
  };
}

const early = session('early', '09:00', '10:00');
const middle = session('middle', '09:30', '10:30');
const late = session('late', '10:00', '11:00');
const nextDay = session('next-day', '09:00', '10:00', { date: '2027-03-11' });
const full = session('full', '14:00', '15:00', { taken: 10 });
const schedule = [early, middle, late, nextDay, full];

describe('overlaps', () => {
  it.each([
    ['partly overlapping', early, middle, true],
    ['the other way round', middle, early, true],
    ['back to back', early, late, false],
    ['same time, other day', early, nextDay, false],
    ['one inside the other', session('long', '08:00', '12:00'), early, true],
  ])('%s', (_name, a, b, expected) => {
    expect(overlaps(a, b)).toBe(expected);
  });
});

describe('bookSeat', () => {
  it('adds the session and leaves the given list unchanged', () => {
    const before: string[] = [];
    expect(bookSeat(schedule, before, 'early')).toMatchObject({ ok: true, bookedIds: ['early'] });
    expect(before).toEqual([]);
  });

  it('allows back-to-back sessions', () => {
    expect(bookSeat(schedule, ['early'], 'late')).toMatchObject({ ok: true });
  });

  it('refuses an unknown id', () => {
    expect(bookSeat(schedule, [], 'nope')).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('refuses a second booking of the same session', () => {
    expect(bookSeat(schedule, ['early'], 'early')).toMatchObject({ code: 'ALREADY_BOOKED' });
  });

  it('refuses a full session', () => {
    expect(bookSeat(schedule, [], 'full')).toMatchObject({ code: 'SESSION_FULL' });
  });

  it('refuses a clash and names the session it clashes with', () => {
    expect(bookSeat(schedule, ['early'], 'middle')).toMatchObject({
      code: 'TIME_CLASH',
      clashesWith: { id: 'early', start: '09:00', end: '10:00' },
    });
  });
});

describe('cancelBooking', () => {
  it('removes only that session', () => {
    expect(cancelBooking(schedule, ['early', 'late'], 'early')).toMatchObject({
      ok: true,
      bookedIds: ['late'],
    });
  });

  it('refuses unknown ids and sessions that are not booked', () => {
    expect(cancelBooking(schedule, [], 'nope')).toMatchObject({ code: 'NOT_FOUND' });
    expect(cancelBooking(schedule, [], 'early')).toMatchObject({ code: 'NOT_BOOKED' });
  });
});

describe('sample data', () => {
  it('has unique ids and sensible times and seat counts', () => {
    expect(new Set(SESSIONS.map(({ id }) => id)).size).toBe(SESSIONS.length);
    for (const item of SESSIONS) {
      expect(item.start < item.end).toBe(true);
      expect(item.taken).toBeLessThanOrEqual(item.capacity);
    }
  });

  it('counts the visitor\'s own seat', () => {
    expect(seatsLeft(early, [])).toBe(10);
    expect(seatsLeft(early, ['early'])).toBe(9);
  });
});
