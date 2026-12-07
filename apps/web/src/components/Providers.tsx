'use client';

import { SessionProvider } from 'next-auth/react';
import { WorkspaceModeProvider } from '@/lib/workspace-mode';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <WorkspaceModeProvider>{children}</WorkspaceModeProvider>
    </SessionProvider>
  );
}
