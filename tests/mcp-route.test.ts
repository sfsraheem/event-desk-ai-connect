import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookingCookieHeader, decodeBookings, encodeBookings } from '@/lib/booking-cookie';
import { MCP_URL, VisitorBrowser } from './visitor-browser';

async function connect(browser = new VisitorBrowser()) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(MCP_URL), { fetch: browser.fetch }));

  async function call(name: string, args: Record<string, unknown> = {}) {
    const result = await client.callTool({ name, arguments: args });
    const [block] = result.content as { text: string }[];
    return { isError: result.isError === true, text: block?.text ?? '' };
  }
  return { browser, client, call };
}

describe('MCP route', () => {
  it('marks the read tools, and only those, as read only', async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations?.readOnlyHint]))).toEqual({
      list_sessions: true,
      get_session: true,
      list_my_bookings: true,
      book_seat: false,
      cancel_booking: false,
    });
  });

  it('lists one day, or both', async () => {
    const { call } = await connect();
    expect(JSON.parse((await call('list_sessions')).text).sessions).toHaveLength(8);
    expect(
      JSON.parse((await call('list_sessions', { date: '2027-03-11' })).text).sessions,
    ).toHaveLength(4);
  });

  it('books, remembers between requests, and cancels', async () => {
    const { browser, call } = await connect();

    expect(JSON.parse((await call('book_seat', { session_id: 'evals-first' })).text)).toMatchObject({
      booked: { id: 'evals-first', booked: true, seats_left: 17 },
    });
    expect(browser.bookedIds).toEqual(['evals-first']);
    expect(JSON.parse((await call('list_my_bookings')).text).bookings).toMatchObject([
      { id: 'evals-first' },
    ]);

    await call('cancel_booking', { session_id: 'evals-first' });
    expect(browser.bookedIds).toEqual([]);
  });

  it.each([
    ['NOT_FOUND', 'made-up'],
    ['SESSION_FULL', 'mcp-workshop'],
    ['ALREADY_BOOKED', 'typed-tools'],
    ['TIME_CLASH', 'evals-first'],
  ])('refuses with %s and changes nothing', async (code, id) => {
    const { browser, call } = await connect();
    await call('book_seat', { session_id: 'typed-tools' });

    const refused = await call('book_seat', { session_id: id });

    expect(refused.isError).toBe(true);
    expect(JSON.parse(refused.text)).toMatchObject({ code });
    expect(browser.bookedIds).toEqual(['typed-tools']);
  });

  it.each([
    ['a missing id', {}],
    ['an id of the wrong type', { session_id: 7 }],
    ['an empty id', { session_id: '' }],
    ['an argument it does not know', { session_id: 'typed-tools', approved: true }],
  ])('refuses %s', async (_name, args) => {
    const { browser, call } = await connect();
    expect(await call('book_seat', args)).toMatchObject({ isError: true });
    expect(browser.bookedIds).toEqual([]);
  });

  it.each(['https://evil.example', 'null', 'http://localhost:4000'])(
    'refuses a request from the origin %s',
    async (origin) => {
      const response = await new VisitorBrowser(origin).fetch(MCP_URL, { method: 'POST', body: '{}' });
      expect(response.status).toBe(403);
    },
  );

  it('accepts a client that sends no Origin', async () => {
    const { call } = await connect(new VisitorBrowser(null));
    expect((await call('list_sessions')).isError).toBe(false);
  });
});

describe('booking cookie', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is ignored when its content or signature was changed', () => {
    const [payload, signature] = encodeBookings(['typed-tools']).split('.');
    const forged = Buffer.from(JSON.stringify(['closing-panel'])).toString('base64url');
    expect(decodeBookings(`${payload}.${signature}`)).toEqual(['typed-tools']);
    expect(decodeBookings(`${forged}.${signature}`)).toEqual([]);
    expect(decodeBookings(`${payload}.x`)).toEqual([]);
    expect(decodeBookings('nonsense')).toEqual([]);
    expect(decodeBookings(undefined)).toEqual([]);
  });

  it('is HttpOnly and SameSite, and Secure on https', () => {
    expect(bookingCookieHeader([], false)).toMatch(/HttpOnly; SameSite=Lax/);
    expect(bookingCookieHeader([], false)).not.toMatch(/Secure/);
    expect(bookingCookieHeader([], true)).toMatch(/Secure/);
  });

  it('refuses to read or write in production without a secret', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('BOOKING_COOKIE_SECRET', '');
    expect(() => encodeBookings([])).toThrow(/BOOKING_COOKIE_SECRET/);
    expect(() => decodeBookings(undefined)).toThrow(/BOOKING_COOKIE_SECRET/);
  });
});
