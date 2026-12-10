import { Badge } from '@astryxdesign/core/Badge';
import { Icon } from '@astryxdesign/core/Icon';
import { Text } from '@astryxdesign/core/Text';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { TrophyIcon } from '@heroicons/react/24/outline';
import { CACHE_STATE_LABEL } from '@/features/qa/labels.ts';
import {
  firstTurnUsageOf,
  runCacheStateOf,
  type EfficiencyRanking,
  type QaRun,
} from '@/features/qa/runs.ts';
import { formatNumber } from '@/shared/utils/format.ts';

export function CacheStateBadge({ run, hideWhenNone = false }: { run: QaRun; hideWhenNone?: boolean }) {
  const state = runCacheStateOf(run);
  if (state === 'none') {
    return hideWhenNone ? null : <Text type="supporting">-</Text>;
  }
  const first = firstTurnUsageOf(run);
  const spec = CACHE_STATE_LABEL[state];
  const tip =
    state === 'warm'
      ? `캐시 적중(Warm) — 1턴부터 이전 캐시 ${formatNumber(first?.cacheRead ?? 0)}토큰을 재사용했습니다.`
      : `캐시 새로 기록(Cold) — 1턴에 ${formatNumber(first?.cacheWrite ?? 0)}토큰을 캐시로 기록하고 ${formatNumber(first?.cacheRead ?? 0)}토큰을 재사용했습니다. 멀티턴의 2턴 이후 캐시 읽기는 같은 실행 내 재사용입니다.`;

  return (
    <Tooltip content={tip}>
      <Badge variant={spec.variant} label={spec.label} />
    </Tooltip>
  );
}

export function EfficiencyRankBadge({
  ranking,
  hideWhenEmpty = false,
  showPrefix = false,
}: {
  ranking: EfficiencyRanking | undefined;
  hideWhenEmpty?: boolean;
  showPrefix?: boolean;
}) {
  if (!ranking) {
    return hideWhenEmpty ? null : <Text type="supporting">-</Text>;
  }
  const variant = ranking.hallucinated
    ? 'warning'
    : ranking.rank === 1
      ? 'success'
      : ranking.rank === 2
        ? 'info'
        : 'neutral';
  const icon = ranking.rank === 1 && !ranking.hallucinated ? <Icon icon={TrophyIcon} size="xsm" /> : undefined;
  const label = showPrefix ? `종합 ${ranking.rank}위` : `${ranking.rank}위`;

  return (
    <Tooltip content={ranking.reason}>
      <Badge variant={variant} icon={icon} label={label} />
    </Tooltip>
  );
}

export function TokenRankBadge({
  ranking,
  hideWhenEmpty = false,
  showPrefix = false,
}: {
  ranking: EfficiencyRanking | undefined;
  hideWhenEmpty?: boolean;
  showPrefix?: boolean;
}) {
  if (!ranking) {
    return hideWhenEmpty ? null : null;
  }
  const isMost = ranking.tokenConsumptionRank === 1;
  const isLeast = ranking.tokenConsumptionRank === ranking.groupSize;
  const variant = isMost ? 'orange' : isLeast ? 'teal' : 'neutral';
  const label = showPrefix ? `토큰 ${ranking.tokenConsumptionRank}위` : `${ranking.tokenConsumptionRank}위`;

  return (
    <Tooltip content={ranking.tokenReason}>
      <Badge variant={variant} label={label} />
    </Tooltip>
  );
}

export function DurationRankBadge({
  ranking,
  hideWhenEmpty = false,
  showPrefix = false,
}: {
  ranking: EfficiencyRanking | undefined;
  hideWhenEmpty?: boolean;
  showPrefix?: boolean;
}) {
  if (!ranking) {
    return hideWhenEmpty ? null : null;
  }
  const isFastest = ranking.durationRank === 1;
  const isSlowest = ranking.durationRank === ranking.groupSize;
  const variant = isFastest ? 'teal' : isSlowest ? 'warning' : 'neutral';
  const label = showPrefix ? `속도 ${ranking.durationRank}위` : `${ranking.durationRank}위`;

  return (
    <Tooltip content={ranking.durationReason}>
      <Badge variant={variant} label={label} />
    </Tooltip>
  );
}
