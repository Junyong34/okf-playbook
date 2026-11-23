import type { Outcome } from '@okf/evaluate.ts';
import type { EvalScope } from './snapshots.ts';

export const SCOPE_LABEL: Record<EvalScope, string> = {
  all: '전체',
  tune: '조정용',
  holdout: '확인용',
};

export const ratio = (n: number, d: number) => (d === 0 ? '-' : `${n}/${d} (${Math.round((n / d) * 100)}%)`);

export const decimal = (n: number) => n.toFixed(2);

export const OUTCOME_BADGE: Record<Outcome, { label: string; variant: 'success' | 'warning' | 'error' }> = {
  pass: { label: '성공', variant: 'success' },
  partial: { label: '일부', variant: 'warning' },
  fail: { label: '실패', variant: 'error' },
};

export const formatSavedAt = (ms: number) =>
  new Intl.DateTimeFormat('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(ms);
