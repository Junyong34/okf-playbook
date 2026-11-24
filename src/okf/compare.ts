import type { Bundle } from './types.ts';
import { formatScore, retrieve, type Options, type Pick, type ScoringOptions } from './retrieve.ts';

export type Question = { id: string; text: string; expected: string[] };

export const QUESTIONS: Question[] = [
  { id: 'q1', text: '물건을 받은 지 5일 됐어요. 반품 신청할 수 있나요?', expected: ['policies/returns.md'] },
  { id: 'q2', text: '8일이 지난 할인 상품도 반품할 수 있나요?', expected: ['policies/returns.md'] },
  { id: 'q3', text: '할인 상품인데 주문할 때 최종 판매로 표시됐어요.', expected: ['policies/returns.md', 'policies/return-exceptions.md'] },
  { id: 'q4', text: '반품이 승인됐는데 언제 환불되나요?', expected: ['processes/refunds.md'] },
  {
    id: 'q5',
    text: '할인 상품을 반품할 수 있나요? 환불은 언제 들어오나요?',
    expected: ['policies/returns.md', 'policies/return-exceptions.md', 'processes/refunds.md'],
  },
  { id: 'q6', text: '해외 주문 반품 배송비는 누가 부담하나요?', expected: [] },
  { id: 'q7', text: '환불 기간이 얼마나 되나요?', expected: ['processes/refunds.md'] },
  {
    id: 'q8',
    text: '할인 상품 반품했는데 돈은 언제 돌려받나요?',
    expected: ['policies/returns.md', 'processes/refunds.md'],
  },
];

export type Setting = { name: string; options: Options };

export function settings(maxDocs = 3, minScore = 2, boostMeta = false, scoring: ScoringOptions = { scoring: 'bigram' }): Setting[] {
  const shared = { maxDocs, minScore, boostMeta, ...scoring };
  return [
    { name: '본문', options: { fields: 'body', followLinks: false, ...shared } },
    { name: '본문+분류', options: { fields: 'body+meta', followLinks: false, ...shared } },
    { name: '본문+분류+링크', options: { fields: 'body+meta', followLinks: true, ...shared } },
  ];
}

export type Judgement = {
  missing: string[];
  extra: string[];
  linkHelped: string[];
};

export function judge(picks: Pick[], expected: string[]): Judgement {
  const got = new Set(picks.map((p) => p.path));
  const want = new Set(expected);
  return {
    missing: expected.filter((e) => !got.has(e)),
    extra: picks.filter((p) => !want.has(p.path)).map((p) => p.path),
    linkHelped: picks.filter((p) => p.via === 'link' && want.has(p.path)).map((p) => p.path),
  };
}

export type Row = Judgement & { question: Question; setting: string; picks: Pick[] };

export function compare(bundle: Bundle, questions: Question[], settingList: Setting[]): Row[] {
  return questions.flatMap((question) =>
    settingList.map((s) => {
      const { picks } = retrieve(bundle, question.text, s.options);
      return { question, setting: s.name, picks, ...judge(picks, question.expected) };
    }),
  );
}

const name = (path: string) => path.split('/').pop()!;
const list = (paths: string[], empty: string) => (paths.length ? paths.map(name).join(', ') : empty);
const pickLabel = (p: Pick) => `${name(p.path)}(${p.via === 'keyword' ? formatScore(p.score) : '링크'})`;

export function toMarkdown(rows: Row[]): string {
  const lines = [
    '| # | 설정 | 고른 개념 (점수 또는 링크) | 빠진 근거 | 불필요한 개념 | 링크가 살린 근거 |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const r of rows) {
    const picked = r.picks.length ? r.picks.map(pickLabel).join(', ') : '(없음)';
    const missing = r.question.expected.length ? list(r.missing, '없음') : '해당 없음';
    lines.push(`| ${r.question.id} | ${r.setting} | ${picked} | ${missing} | ${list(r.extra, '없음')} | ${list(r.linkHelped, '')} |`);
  }
  return lines.join('\n');
}

export function summarize(rows: Row[]): string {
  const names = [...new Set(rows.map((r) => r.setting))];
  const lines = ['| 설정 | 빠진 근거 | 불필요한 개념 | 링크가 살린 근거 |', '| --- | --- | --- | --- |'];
  for (const n of names) {
    const rs = rows.filter((r) => r.setting === n);
    const sum = (k: keyof Judgement) => rs.reduce((acc, r) => acc + r[k].length, 0);
    lines.push(`| ${n} | ${sum('missing')} | ${sum('extra')} | ${sum('linkHelped')} |`);
  }
  return lines.join('\n');
}
