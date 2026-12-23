'use client';

import { AiConnect, McpToolSource, type ToolCall } from '@tensorpass/aiconnect';
import { AiChatPopup, AiConnectProvider } from '@tensorpass/aiconnect-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { APPROVAL, SYSTEM_PROMPT } from '@/lib/assistant';
import { findSession } from '@/lib/bookings';
import { CONFERENCE, SESSIONS } from '@/lib/conference';
import { NotifyingToolSource } from '@/lib/notifying-tool-source';

const SUGGESTIONS = [
  'What is on Wednesday morning?',
  'Book me a seat in the evals talk',
  'What is the plugin marketplace talk about?',
];

const TOOL_LABELS = {
  list_sessions: 'Reading the schedule',
  get_session: 'Reading a session',
  list_my_bookings: 'Reading your bookings',
  book_seat: 'Book a seat',
  cancel_booking: 'Cancel a booking',
};

export function EventChat({ siteKey }: { siteKey: string }) {
  const router = useRouter();
  const [client] = useState(() => new AiConnect({ siteKey }));
  const [tools] = useState(
    () =>
      new NotifyingToolSource(
        // announce: false keeps this server out of TensorPass's connector for other AI apps.
        // Those calls carry no visitor cookie, so a booking made there would not be kept.
        new McpToolSource('/api/mcp', 'event-desk-page', { announce: false }),
        (toolName) => {
          if (toolName === 'book_seat' || toolName === 'cancel_booking') router.refresh();
        },
      ),
  );

  return (
    <AiConnectProvider client={client} locale="en">
      <AiChatPopup
        title="Event desk"
        intro="Ask about the schedule, or ask me to book a seat. I will check with you before I book or cancel."
        launcherLabel="Ask the event desk"
        system={SYSTEM_PROMPT}
        tools={tools}
        suggestions={SUGGESTIONS}
        toolLabels={TOOL_LABELS}
        approval={APPROVAL}
        approvalDetails={approvalDetails}
      />
    </AiConnectProvider>
  );
}

/**
 * What the visitor reads before saying yes. The text comes from our schedule,
 * looked up by id, and never from words the model wrote.
 */
function approvalDetails(call: ToolCall) {
  const id = String(call.arguments.session_id);
  const session = findSession(SESSIONS, id);
  if (!session) return <p>No session has the id "{id}". The server will refuse this.</p>;

  const day = CONFERENCE.days.find(({ date }) => date === session.date);
  return (
    <div className="approval-details">
      <strong>{session.title}</strong>
      <span>{session.speaker}</span>
      <span>
        {day?.label}, {session.start} to {session.end}, {session.room}
      </span>
    </div>
  );
}
