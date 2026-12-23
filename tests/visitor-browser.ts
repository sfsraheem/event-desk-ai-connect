import { POST } from '@/app/api/mcp/route';
import { BOOKING_COOKIE, decodeBookings } from '@/lib/booking-cookie';

export const SITE = 'http://localhost:3000';
export const MCP_URL = `${SITE}/api/mcp`;

/**
 * Stands in for the visitor's browser: it calls the real route handler, sends
 * Origin and Host, and keeps the cookie. Only the network is left out.
 */
export class VisitorBrowser {
  cookie: string | undefined;
  /** Every tool call that reached the server. */
  readonly toolCalls: string[] = [];

  constructor(private readonly origin: string | null = SITE) {}

  /** What the server would read from this visitor's cookie. */
  get bookedIds(): string[] {
    return decodeBookings(this.cookie);
  }

  readonly fetch = async (url: string | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(url, init);
    if (request.method !== 'POST') return new Response(null, { status: 405 });

    request.headers.set('host', new URL(SITE).host);
    if (this.origin !== null) request.headers.set('origin', this.origin);
    if (this.cookie) request.headers.set('cookie', `other=1; ${BOOKING_COOKIE}=${this.cookie}`);

    const body = (await request.clone().json()) as { method?: string; params?: { name: string } };
    if (body.method === 'tools/call' && body.params) this.toolCalls.push(body.params.name);

    const response = await POST(request);
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0]?.slice(BOOKING_COOKIE.length + 1);
    return response;
  };
}
