import type { VoiceGuide } from '@okf/request.ts';
import type { Options as RetrievalOptions } from '@okf/retrieve.ts';
import vocAnswerGuide from '../../../docs/voc-answer-guide.md?raw';

export const BUNDLES_DIR = 'bundles';

export const BUNDLE_DOCUMENTS: Record<string, string> = import.meta.glob<string>('../../../bundles/*/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});
export const BUNDLE_ASSET_KEYS: string[] = Object.keys(
  import.meta.glob(['../../../bundles/*/**/*', '!../../../bundles/*/**/*.md']),
);

export type BundleSettings = {
  sampleQuestions?: string[];
  voice?: VoiceGuide | null;
  retrieval?: Partial<RetrievalOptions>;
};

export const DEFAULT_VOICE: VoiceGuide = { path: 'docs/voc-answer-guide.md', text: vocAnswerGuide };

export const BUNDLE_SETTINGS: Record<string, BundleSettings> = {
  knowledge: {
    sampleQuestions: [
      '물건을 받은 지 5일 됐어요. 반품 신청할 수 있나요?',
      '할인 상품인데 주문할 때 최종 판매로 표시됐어요. 반품되나요?',
      '반품이 승인됐는데 언제 환불되나요?',
    ],
  },
  sample_mart_faq: {
    retrieval: { boostMeta: true },
    sampleQuestions: [
      '교환이나 반품이 안 되는 경우가 있나요?',
      '오늘 적립한 포인트를 오늘 바로 쓸 수 있나요?',
      '쿠폰을 쓰고 결제를 취소했는데 환불 금액이 달라요.',
    ],
  },
};
