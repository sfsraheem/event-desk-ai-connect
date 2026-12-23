import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { BOOKING_COOKIE, bookingCookieHeader, decodeBookings } from './booking-cookie';
import { createMcpServer, type VisitorBookings } from './mcp-server';

/**
 * One MCP request, start to finish. Stateless: read the bookings from the
 * cookie, build a fresh server, run the call, write the cookie if it changed.
 */
export async function handleMcpRequest(request: Request): Promise<Response> {
  if (!originAllowed(request)) {
    return Response.json({ error: 'Origin not allowed' }, { status: 403 });
  }

  const before = decodeBookings(readCookie(request, BOOKING_COOKIE));
  const bookings: VisitorBookings = { ids: before };

  const server = createMcpServer(bookings);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    // The response is built after the tool has run, so its headers can still carry the cookie.
    enableJsonResponse: true,
    maxRequestBodySize: 64 * 1024,
  });
  await server.connect(transport);

  try {
    const response = await transport.handleRequest(request);
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-store');
    if (bookings.ids !== before) {
      headers.append('Set-Cookie', bookingCookieHeader(bookings.ids, isHttps(request)));
    }
    return new Response(response.body, { status: response.status, headers });
  } finally {
    await server.close();
  }
}

/**
 * Browsers send Origin on every POST, so another site's page is refused here.
 * No Origin means a client that is not a browser, which holds no visitor's cookie.
 */
function originAllowed(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (origin === null) return true;
  return URL.canParse(origin) && new URL(origin).host === request.headers.get('host');
}

function isHttps(request: Request): boolean {
  const forwarded = request.headers.get('x-forwarded-proto');
  return (forwarded ?? new URL(request.url).protocol).startsWith('https');
}

function readCookie(request: Request, name: string): string | undefined {
  const pairs = (request.headers.get('cookie') ?? '').split(';').map((pair) => pair.trim());
  return pairs.find((pair) => pair.startsWith(`${name}=`))?.slice(name.length + 1);
}
