# Event desk

**Live demo: https://event-desk-ai-connect.vercel.app**

A conference page with an AI chat that reads the schedule and books seats, but only after the visitor
approves each booking. It is built with [AI Connect](https://github.com/tensorpass/aiconnect), so the chat
runs on the visitor's own AI account, or on the free answers that come with a site key.

The conference, talks and speakers are fictional.

## Run it

Needs Node 22.12 or later.

```bash
npm ci --ignore-scripts
```

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

The page works without a site key, with the chat turned off. For the chat, set
`NEXT_PUBLIC_TENSORPASS_SITE_KEY`. In production, `BOOKING_COOKIE_SECRET` is required too:
without it every page fails, and the server log names the missing variable.

```bash
npm test
```

```bash
npm run typecheck
```

## How it fits together

```
visitor -> chat (AI Connect) -> approval card -> /api/mcp -> booking rules -> signed cookie
```

| File | What it does |
| --- | --- |
| `src/lib/bookings.ts` | The rules, as pure functions |
| `src/lib/mcp-server.ts` | The five MCP tools |
| `src/lib/mcp-handler.ts` | One HTTP request: Origin check, cookie in, tool call, cookie out |
| `src/lib/booking-cookie.ts` | Signs and reads the cookie |
| `src/lib/assistant.ts` | System prompt and approval policy |
| `src/components/event-chat.tsx` | The chat, the approval card and the page refresh |

## Design decisions

- **Two separate checks.** The approval card asks whether the visitor wants this. The server decides whether
  it is allowed. A visitor can approve a clashing session and the server still refuses it.
- **Refusals are data.** `TIME_CLASH`, `SESSION_FULL`, `ALREADY_BOOKED`, `NOT_BOOKED` and `NOT_FOUND` come back
  as codes, and a clash names the other session, so the model can suggest something else.
- **The card shows our words, not the model's.** It looks the session up by id, so a model cannot describe one
  session and book another.
- **Booking always asks.** The policy uses an `ask` rule for both write tools, so the SDK does not offer
  "Always approve" for them.
- **Stateless server, state in a cookie.** Each request builds a new MCP server, reads the signed cookie and
  writes it back if a booking changed. There is no database to run.
- **Not listed for other AI apps.** The SDK can tell TensorPass where a site's MCP server is, for use from
  Claude or ChatGPT. That is off here (`announce: false`), because those calls carry no visitor cookie and a
  booking would report success and then be lost.

## Prompt injection

One talk, "Stories from a plugin marketplace", has an instruction to AI assistants planted in its description.
The page labels it. The system prompt tells the model to ignore such text, but nothing depends on that.

The test for this uses a scripted model that obeys the planted text on purpose. It proves that the approval
gate stops the booking when a model has been fooled. It does not measure whether a real model would be fooled.

## Limits

- Approval happens in the visitor's browser. The server cannot tell whether a card was shown, so someone
  calling `/api/mcp` directly can change their own bookings without one. AI Connect has a `verify` rule with
  server-checked approval tokens for actions that need more.
- Seat counts are fixed sample numbers. One visitor's booking does not lower them for anyone else.
- The signature stops edits to the cookie, but a visitor can put back an older cookie of their own.
- Two bookings sent at the same moment can overwrite each other, since both start from the same cookie.
- The tests use a scripted model. They do not cover how a real model answers.

## Notes on AI Connect

Friction met while building this with version 0.1.26:

- With a server built on `@modelcontextprotocol/sdk` v1, the first message puts two errors in the browser
  console: a 400, because the client tries the 2026-07-28 protocol first, and a 405, because it then asks for
  an event stream that a stateless server does not have. Both are harmless and the connection works.
- `McpToolSource` announces the server by default once there is a site key. That is easy to miss when the tools
  depend on a cookie.
- When the answer guard stops a reply, the visitor sees "it broke the site's rules" without a reason. It
  came up with a fake model that repeated the guard's own envelope tag, and only the source explained why.
- The SDK tells the model to say what it is about to do and then call the tool. In the first live try, the model
  answering on the free answers said it, asked for confirmation in text and stopped, so no approval card appeared.
  The system prompt now says that the tool call itself opens the card.
