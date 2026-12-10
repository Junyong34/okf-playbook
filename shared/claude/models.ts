export type ModelId = 'claude-opus-5-5' | 'claude-sonnet-5-5' | 'claude-haiku-5-5';

type ModelOption = {
  id: ModelId;
  serverFallback: boolean;
};

export const MODEL_OPTIONS: readonly ModelOption[] = [
  { id: 'claude-opus-5-5', serverFallback: true },
  { id: 'claude-sonnet-5-5', serverFallback: true },
  { id: 'claude-haiku-5-5', serverFallback: false },
];

export type TokenTierPricing = {
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWrite5mPerMTok: number;
};

export type ModelPricing = {
  standard: TokenTierPricing;
  over100k?: TokenTierPricing;
};

export const HAIKU_HIGH_TIER_PROMPT_TOKENS = 100_000;
export const PRICING_CHECKED_AT = '2026-12-10';
export const PRICING_SOURCE = 'https://platform.claude.com/docs/en/build-with-claude/prompt-caching#pricing';

export type PricedModelId = ModelId | 'claude-opus-5' | 'claude-opus-4-8' | 'claude-sonnet-5';

export const MODEL_PRICING: Record<PricedModelId, ModelPricing> = {
  'claude-opus-5-5': {
    standard: { inputPerMTok: 4.0, outputPerMTok: 20.0, cacheReadPerMTok: 0.2, cacheWrite5mPerMTok: 5.0 },
  },
  'claude-sonnet-5-5': {
    standard: { inputPerMTok: 2.0, outputPerMTok: 10.0, cacheReadPerMTok: 0.1, cacheWrite5mPerMTok: 2.5 },
  },
  'claude-haiku-5-5': {
    standard: { inputPerMTok: 0.1, outputPerMTok: 0.5, cacheReadPerMTok: 0.01, cacheWrite5mPerMTok: 0.125 },
    over100k: { inputPerMTok: 0.5, outputPerMTok: 2.5, cacheReadPerMTok: 0.05, cacheWrite5mPerMTok: 0.625 },
  },
  'claude-opus-5': {
    standard: { inputPerMTok: 5.0, outputPerMTok: 25.0, cacheReadPerMTok: 0.5, cacheWrite5mPerMTok: 6.25 },
  },
  'claude-opus-4-8': {
    standard: { inputPerMTok: 5.0, outputPerMTok: 25.0, cacheReadPerMTok: 0.5, cacheWrite5mPerMTok: 6.25 },
  },
  'claude-sonnet-5': {
    standard: { inputPerMTok: 2.0, outputPerMTok: 10.0, cacheReadPerMTok: 0.2, cacheWrite5mPerMTok: 2.5 },
  },
};

export type UsageLike = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
};

export type CostEstimate = {
  usd: number;
  highTierApplied: boolean;
  includesDeclines: boolean;
};

export const EFFORTS = ['low', 'medium', 'high'] as const;
export type Effort = typeof EFFORTS[number];

export type GenerationSettings = { model: ModelId; effort: Effort };

export const MAX_OUTPUT_TOKENS = 16000;

export function findModel(id: ModelId): ModelOption {
  return MODEL_OPTIONS.find((model) => model.id === id) ?? MODEL_OPTIONS[0];
}

export function resolvePricingModelId(servedModel: string): PricedModelId | null {
  const id = servedModel.replace(/[-@]\d{8}$/, '');
  return Object.hasOwn(MODEL_PRICING, id) ? (id as PricedModelId) : null;
}

export function estimateTurnCost(servedModel: string, usage: UsageLike): CostEstimate | null {
  const modelId = resolvePricingModelId(servedModel);
  if (modelId === null) return null;
  const pricing = MODEL_PRICING[modelId];
  const promptTokens = usage.input + usage.cacheRead + usage.cacheWrite;
  const highTierApplied = Boolean(pricing.over100k && promptTokens > HAIKU_HIGH_TIER_PROMPT_TOKENS);
  const tier = highTierApplied && pricing.over100k ? pricing.over100k : pricing.standard;
  const usd =
    (usage.input * tier.inputPerMTok +
      usage.output * tier.outputPerMTok +
      usage.cacheRead * tier.cacheReadPerMTok +
      usage.cacheWrite * tier.cacheWrite5mPerMTok) /
    1_000_000;
  return { usd, highTierApplied, includesDeclines: false };
}

export type BilledCall = {
  servedModel: string;
  usage: UsageLike;
  billedDeclines?: ReadonlyArray<{ model: string; usage: UsageLike }>;
};

export function estimateRunCost(calls: readonly BilledCall[]): CostEstimate | null {
  const total: CostEstimate = { usd: 0, highTierApplied: false, includesDeclines: false };
  for (const { servedModel, usage, billedDeclines = [] } of calls) {
    const attempts = [{ model: servedModel, usage }, ...billedDeclines];
    for (const attempt of attempts) {
      const cost = estimateTurnCost(attempt.model, attempt.usage);
      if (cost === null) return null;
      total.usd += cost.usd;
      total.highTierApplied ||= cost.highTierApplied;
    }
    total.includesDeclines ||= billedDeclines.length > 0;
  }
  return total;
}
