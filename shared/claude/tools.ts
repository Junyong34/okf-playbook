export type BetaToolPropertySchema = {
  type: string | string[];
  description: string;
};

export type BetaToolInputSchema = {
  type: 'object';
  properties: Record<string, BetaToolPropertySchema>;
  required: string[];
  additionalProperties: false;
};

export type BetaToolDefinition = {
  name: string;
  description: string;
  strict: true;
  input_schema: BetaToolInputSchema;
};

export const GREP_TOOL: BetaToolDefinition = {
  name: 'grep',
  description: '번들의 모든 개념 본문(frontmatter 제외)에서 검색어가 포함된 줄을 경로 알파벳순으로 찾습니다. 기본 20줄, 최대 50줄까지 반환합니다.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      text: { type: 'string', description: '개념 본문에서 찾을 검색어' },
      limit: { type: ['integer', 'null'], description: '최대 반환 줄 수 (기본 20, 최대 50, null이면 기본값)' },
    },
    required: ['text', 'limit'],
    additionalProperties: false,
  },
};

export const READ_TOOL: BetaToolDefinition = {
  name: 'read',
  description: '번들의 index.md 또는 개념 마크다운 파일 본문(frontmatter 제외)을 읽습니다. 개념 경로를 인용하기 전에 반드시 이 도구로 본문을 확인하세요.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      path: { type: 'string', description: '읽을 번들 내 상대 경로 (예: index.md, policies/returns.md)' },
    },
    required: ['path'],
    additionalProperties: false,
  },
};

export const SCAN_TOOL: BetaToolDefinition = {
  name: 'scan',
  description: '번들의 개념 목록을 type·tag·grep·status 조건으로 걸러 경로 알파벳순으로 페이지 조회합니다. 기본 30개, 최대 50개까지 반환합니다.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      type: { type: ['string', 'null'], description: '개념 type 필터 (예: Policy, Process, Topic, FAQ, Recipe)' },
      tag: { type: ['string', 'null'], description: '태그 필터' },
      grep: { type: ['string', 'null'], description: '경로·제목·설명·태그·본문 부분 일치 검색어' },
      status: { type: ['string', 'null'], description: '상태 필터 (예: current, stable, draft, deprecated)' },
      limit: { type: ['integer', 'null'], description: '페이지당 최대 개념 수 (기본 30, 최대 50, null이면 기본값)' },
      offset: { type: ['integer', 'null'], description: '건너뛸 개념 수 (기본 0, null이면 0)' },
    },
    required: ['type', 'tag', 'grep', 'status', 'limit', 'offset'],
    additionalProperties: false,
  },
};

export const TOC_TOOLS: readonly BetaToolDefinition[] = [READ_TOOL];

export const AGENT_TOOLS: readonly BetaToolDefinition[] = [GREP_TOOL, READ_TOOL, SCAN_TOOL];
