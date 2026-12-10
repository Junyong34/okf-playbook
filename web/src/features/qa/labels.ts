import type { RetrievalMode } from '../../../../src/okf/request.ts';
import type { Pick } from '../../../../src/okf/retrieve.ts';
import type { Caution, Tier } from '../../../../src/okf/trust.ts';
import type { StopReason } from '../../../../shared/claude/types.ts';
import type { CacheState, RunPhase } from './runs.ts';

type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'error' | 'teal';
type DotVariant = 'neutral' | 'accent' | 'success' | 'warning' | 'error';

export const CACHE_STATE_LABEL: Record<CacheState, { label: string; variant: BadgeVariant }> = {
  cold: { label: 'Cold', variant: 'neutral' },
  warm: { label: 'Warm', variant: 'teal' },
  none: { label: '-', variant: 'neutral' },
};

export const MODE_LABEL: Record<RetrievalMode, string> = {
  search: '검색',
  all: '전체',
  toc: '목차',
  agent: '에이전트',
};

export const TIER_LABEL: Record<Tier, { label: string; variant: BadgeVariant }> = {
  'human-reviewed': { label: '사람 검토', variant: 'success' },
  'machine-confirmed': { label: '기계 확인', variant: 'info' },
  unverified: { label: '미검토', variant: 'neutral' },
};

export const CAUTION_LABEL: Record<Caution, string> = {
  draft: '초안',
  deprecated: '폐기됨',
  'unknown-status': '알 수 없는 상태',
  stale: '낡음',
  'bad-date': '날짜 오류',
  'bad-verified': '검토 기록 오류',
};

export const VIA_LABEL: Record<Pick['via'], string> = {
  keyword: '키워드',
  link: '링크 확장',
};

export const PHASE_LABEL: Record<RunPhase, { label: string; dot: DotVariant }> = {
  streaming: { label: '생성 중', dot: 'accent' },
  exploring: { label: '탐색 중', dot: 'accent' },
  done: { label: '완료', dot: 'success' },
  stopped: { label: '중단됨', dot: 'warning' },
  error: { label: '오류', dot: 'error' },
  assembled: { label: '조립만 함', dot: 'neutral' },
  skipped: { label: '모델 요청 생략', dot: 'warning' },
};

export const STOP_REASON_LABEL: Record<StopReason, string> = {
  end_turn: '정상 종료',
  max_tokens: '출력 상한 도달',
  stop_sequence: '중지 문자열',
  tool_use: '도구 호출',
  refusal: '거절',
  pause_turn: '일시 중지',
  other: '기타',
};

export const NO_PICKS_ANSWER = '문의하신 내용은 현재 안내 자료에서 확인할 수 없습니다. 질문을 조금 더 구체적으로 남겨 주시면 다시 찾아보겠습니다.';
