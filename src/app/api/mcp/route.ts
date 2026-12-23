import { handleMcpRequest } from '@/lib/mcp-handler';

// POST only. Next.js answers GET and DELETE with 405, which the MCP spec allows
// for a server with no event stream and no sessions.
export const POST = handleMcpRequest;
