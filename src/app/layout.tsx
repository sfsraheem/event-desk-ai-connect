import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CONFERENCE } from '@/lib/conference';
import '@tensorpass/aiconnect-react/styles.css';
import './globals.css';

export const metadata: Metadata = {
  title: `${CONFERENCE.name}: schedule and event desk`,
  description: 'A demo conference page with an AI chat that books seats only after you approve.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
