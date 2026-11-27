import { useEffect, useMemo, useState } from 'react';
import type { Graph } from '@okf/graph.ts';
import {
  applyPoints,
  computeForcePoints,
  conceptPositions,
  createForceLayoutCache,
  createForceLayoutRunner,
  graphCacheKey,
  type NodeLayout,
  type NodePoint,
  type PositionedNode,
} from './graphLayout.ts';

const forceLayoutCache = createForceLayoutCache();
const runForceLayout = createForceLayoutRunner(
  () => new Worker(new URL('./graphLayoutWorker.ts', import.meta.url), { type: 'module' }),
  forceLayoutCache,
);

export type GraphLayoutResult = {
  nodes: readonly PositionedNode[];
  calculating: boolean;
};

export function useGraphLayout(bundleId: string, graph: Graph, layout: NodeLayout): GraphLayoutResult {
  const cacheKey = useMemo(() => graphCacheKey(bundleId, graph), [bundleId, graph]);
  const [resolved, setResolved] = useState<{ key: string; points: readonly NodePoint[] } | null>(null);
  const canUseWorker = typeof Worker !== 'undefined';

  const cachedPoints = useMemo(() => {
    if (layout !== 'force' || graph.nodes.length === 0) return null;
    const hit = forceLayoutCache.get(bundleId, graph);
    if (hit) return hit;
    if (resolved?.key === cacheKey) return resolved.points;
    if (!canUseWorker) {
      const points = computeForcePoints(graph);
      forceLayoutCache.set(bundleId, graph, points);
      return points;
    }
    return null;
  }, [layout, graph, bundleId, cacheKey, resolved, canUseWorker]);

  const calculating = layout === 'force' && graph.nodes.length > 0 && cachedPoints === null;

  useEffect(function computeForceLayout() {
    if (!calculating) return;

    let cancelled = false;
    const result = runForceLayout(bundleId, graph);
    if (result.cached) {
      setResolved({ key: cacheKey, points: result.cached });
      return;
    }

    result.task.promise.then(
      (points) => {
        if (cancelled) return;
        setResolved({ key: cacheKey, points });
      },
      () => {
        if (cancelled) return;
        const points = computeForcePoints(graph);
        forceLayoutCache.set(bundleId, graph, points);
        setResolved({ key: cacheKey, points });
      },
    );

    return () => {
      cancelled = true;
      result.task.cancel();
    };
  }, [calculating, bundleId, graph, cacheKey]);

  const gridNodes = useMemo(() => conceptPositions(graph, 'grid'), [graph]);

  const nodes = useMemo<readonly PositionedNode[]>(() => {
    if (layout === 'force') {
      if (cachedPoints) return applyPoints(graph.nodes, cachedPoints);
      return gridNodes;
    }
    if (layout === 'grid') return gridNodes;
    return conceptPositions(graph, layout);
  }, [graph, layout, cachedPoints, gridNodes]);

  return { nodes, calculating };
}
