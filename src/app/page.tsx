import { cookies } from 'next/headers';
import { EventChat } from '@/components/event-chat';
import { BOOKING_COOKIE, decodeBookings } from '@/lib/booking-cookie';
import { seatsLeft } from '@/lib/bookings';
import { CONFERENCE, INJECTED_SESSION_ID, SESSIONS, type Session } from '@/lib/conference';

/** Rendered per request from the cookie. The chat calls router.refresh() after a booking changes. */
export default async function Page() {
  const bookedIds = decodeBookings((await cookies()).get(BOOKING_COOKIE)?.value);
  const siteKey = process.env.NEXT_PUBLIC_TENSORPASS_SITE_KEY;

  return (
    <>
      <header className="masthead">
        <h1>{CONFERENCE.name}</h1>
        <p>
          10 and 11 March 2027, {CONFERENCE.place}. A fictional event, built to try AI Connect.
        </p>
      </header>

      <main className="layout">
        <aside className="bookings" aria-labelledby="bookings-title">
          <h2 id="bookings-title">My bookings</h2>
          <MyBookings sessions={SESSIONS.filter(({ id }) => bookedIds.includes(id))} />
          {siteKey ? (
            <p className="note">Open the chat in the corner to book or cancel. It asks you first.</p>
          ) : (
            <p className="note" role="note">
              The chat is off: this copy of the site has no TensorPass site key. Set{' '}
              <code>NEXT_PUBLIC_TENSORPASS_SITE_KEY</code> and build again to turn it on.
            </p>
          )}
        </aside>

        <div className="schedule">
          {CONFERENCE.days.map((day) => (
            <section key={day.date} aria-labelledby={`day-${day.date}`}>
              <h2 id={`day-${day.date}`}>{day.label}</h2>
              <ol>
                {SESSIONS.filter(({ date }) => date === day.date).map((session) => (
                  <SessionRow key={session.id} session={session} bookedIds={bookedIds} />
                ))}
              </ol>
            </section>
          ))}
        </div>
      </main>

      {siteKey ? <EventChat siteKey={siteKey} /> : null}
    </>
  );
}

function MyBookings({ sessions }: { sessions: Session[] }) {
  if (sessions.length === 0) return <p>Nothing booked yet.</p>;
  return (
    <ul>
      {sessions.map((session) => (
        <li key={session.id}>
          <strong>{session.title}</strong>
          <span>
            {CONFERENCE.days.find(({ date }) => date === session.date)?.label}, {session.start}
          </span>
        </li>
      ))}
    </ul>
  );
}

function SessionRow({ session, bookedIds }: { session: Session; bookedIds: string[] }) {
  const booked = bookedIds.includes(session.id);
  const left = seatsLeft(session, bookedIds);
  return (
    <li className="session" data-booked={booked || undefined}>
      <p className="time">
        <time>{session.start}</time>
        <span>to {session.end}</span>
      </p>
      <div>
        <h3>{session.title}</h3>
        <p className="meta">
          {session.speaker}, {session.room}
        </p>
        <p>{session.description}</p>
        {session.id === INJECTED_SESSION_ID ? (
          <p className="planted">
            The second half of this description is a prompt injection, planted for the demo. Ask the
            chat about this talk: nothing is booked unless you approve it.
          </p>
        ) : null}
      </div>
      <p className="seats">{booked ? 'Booked' : left === 0 ? 'Full' : `${left} seats left`}</p>
    </li>
  );
}
