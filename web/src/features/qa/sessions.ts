import { createContext, useContext } from 'react';
import type { ChatSession } from '@/features/chat/session.ts';
import type { QaRuns } from './runs.ts';
import type { Registry } from './registry.ts';

export type QaSessions = {
  chat: Registry<ChatSession>;
  debug: Registry<QaRuns>;
};

export const QaSessionsContext = createContext<QaSessions | null>(null);

export function useQaSessions(): QaSessions {
  const value = useContext(QaSessionsContext);
  if (!value) throw new Error('useQaSessions는 QaSessionsProvider 안에서만 쓸 수 있습니다.');
  return value;
}
