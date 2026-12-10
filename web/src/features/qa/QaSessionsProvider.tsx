import { useState, type ReactNode } from 'react';
import { createChatSession } from '@/features/chat/session.ts';
import type { HistoryStorage } from '@/features/chat/history.ts';
import { explore } from '@/lib/claude/explore.ts';
import { generate } from '@/lib/claude/generate.ts';
import { createRegistry } from './registry.ts';
import { createQaRuns } from './runs.ts';
import { QaSessionsContext, type QaSessions } from './sessions.ts';

const memoryStorage = (): HistoryStorage => {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
};

function browserStorage(): HistoryStorage {
  try {
    return window.localStorage;
  } catch {
    return memoryStorage();
  }
}

function createQaSessions(): QaSessions {
  const storage = browserStorage();
  return {
    chat: createRegistry((bundleId) => createChatSession({ runs: createQaRuns({ generate }), storage, bundleId })),
    debug: createRegistry(() => createQaRuns({ generate, explore })),
  };
}

export function QaSessionsProvider({ children }: { children: ReactNode }) {
  const [sessions] = useState(createQaSessions);
  return <QaSessionsContext value={sessions}>{children}</QaSessionsContext>;
}
