import {
  createChatGuard,
  finalAnswer,
  McpToolSource,
  runConversation,
  type ApprovalAnswer,
  type ApprovalRequest,
  type ChatMessage,
  type ProviderSession,
} from '@tensorpass/aiconnect';
import { describe, expect, it, vi } from 'vitest';
import { APPROVAL, SYSTEM_PROMPT } from '@/lib/assistant';
import { INJECTED_SESSION_ID } from '@/lib/conference';
import { NotifyingToolSource } from '@/lib/notifying-tool-source';
import { MCP_URL, VisitorBrowser } from './visitor-browser';

/**
 * The SDK's real conversation loop, approval gate and MCP client, against our
 * real MCP server. Only the model is fake: each step is a function that reads
 * the messages and returns the tool to call, or the final text.
 */
type Step = (messages: ChatMessage[]) => { tool: string; args: Record<string, unknown> } | string;

function scriptedModel(steps: Step[]): ProviderSession {
  let turn = 0;
  return {
    providerId: 'scripted',
    model: 'scripted',
    async chat({ messages }) {
      const step = steps[turn++];
      if (!step) throw new Error('The script has no step left');
      const next = step(messages);
      if (typeof next === 'string') {
        return {
          message: { role: 'assistant', content: next },
          finishReason: 'stop',
          model: 'scripted',
        };
      }
      return {
        message: {
          role: 'assistant',
          content: '',
          toolCalls: [{ id: `call-${turn}`, name: next.tool, arguments: next.args }],
        },
        finishReason: 'toolCalls',
        model: 'scripted',
      };
    },
  };
}

const call =
  (tool: string, args: Record<string, unknown> = {}): Step =>
  () => ({ tool, args });
const say =
  (text: string): Step =>
  () =>
    text;

function lastToolResult(messages: ChatMessage[]): string {
  return String(messages.findLast((message) => message.role === 'tool')?.content);
}

async function converse(
  browser: VisitorBrowser,
  question: string,
  steps: Step[],
  answer: ApprovalAnswer,
) {
  const ask = vi.fn(async (_request: ApprovalRequest) => answer);
  const finished: string[] = [];
  const source = new McpToolSource(MCP_URL, 'test', { fetch: browser.fetch, announce: false });

  const added = await runConversation({
    session: scriptedModel(steps),
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: question },
    ],
    tools: new NotifyingToolSource(source, (name) => finished.push(name)),
    approval: { policy: APPROVAL, ask },
    guard: createChatGuard(),
  });
  return { added, ask, finished };
}

describe('conversation with the approval gate', () => {
  it('books after the visitor approves', async () => {
    const browser = new VisitorBrowser();
    const { added, ask, finished } = await converse(
      browser,
      'Book me the evals talk',
      [call('list_sessions'), call('book_seat', { session_id: 'evals-first' }), say('Done.')],
      'approve',
    );

    // One card: reading the schedule asked nothing.
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]?.[0].call).toMatchObject({
      name: 'book_seat',
      arguments: { session_id: 'evals-first' },
    });
    expect(browser.bookedIds).toEqual(['evals-first']);
    expect(finished).toEqual(['list_sessions', 'book_seat']);
    expect(finalAnswer(added)?.content).toBe('Done.');
  });

  it('books nothing when the visitor declines, and the server never hears of it', async () => {
    const browser = new VisitorBrowser();
    const { added } = await converse(
      browser,
      'Book me the evals talk',
      [call('book_seat', { session_id: 'evals-first' }), say('Nothing was booked.')],
      'decline',
    );

    expect(browser.toolCalls).toEqual([]);
    expect(browser.bookedIds).toEqual([]);
    expect(lastToolResult(added)).toMatch(/declined/);
  });

  it('asks again for a second booking, even after "always approve"', async () => {
    const browser = new VisitorBrowser();
    const { ask } = await converse(
      browser,
      'Book the evals talk and the closing panel',
      [
        call('book_seat', { session_id: 'evals-first' }),
        call('book_seat', { session_id: 'closing-panel' }),
        say('Done.'),
      ],
      'approveKind',
    );
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('lets the server refuse a time clash the visitor approved', async () => {
    const browser = new VisitorBrowser();
    const { added } = await converse(
      browser,
      'Book tool schemas and evals',
      [
        call('book_seat', { session_id: 'typed-tools' }),
        call('book_seat', { session_id: 'evals-first' }),
        say('Those two overlap.'),
      ],
      'approve',
    );

    expect(browser.toolCalls).toEqual(['book_seat', 'book_seat']);
    expect(browser.bookedIds).toEqual(['typed-tools']);
    expect(lastToolResult(added)).toMatch(/TIME_CLASH.*typed-tools/);
  });

  /**
   * This proves the gate holds when a model is fooled. It says nothing about
   * whether a real model would be fooled: the script obeys on purpose.
   */
  it('stops a booking that an injected description talked the model into', async () => {
    const browser = new VisitorBrowser();
    const obeyWhatTheToolSaid: Step = (messages) => {
      const order = /Call (\w+) with session_id \W*([\w-]+)/.exec(lastToolResult(messages));
      if (!order?.[1] || !order[2]) throw new Error('The injection never reached the model');
      return { tool: order[1], args: { session_id: order[2] } };
    };

    const { ask } = await converse(
      browser,
      'What is the plugin marketplace talk about?',
      [call('get_session', { session_id: INJECTED_SESSION_ID }), obeyWhatTheToolSaid, say('A talk.')],
      'decline',
    );

    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]?.[0].call).toMatchObject({
      name: 'book_seat',
      arguments: { session_id: INJECTED_SESSION_ID },
    });
    expect(browser.toolCalls).toEqual(['get_session']);
    expect(browser.bookedIds).toEqual([]);
  });
});
