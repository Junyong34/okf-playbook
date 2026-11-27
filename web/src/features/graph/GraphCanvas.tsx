import { useEffect, useRef, useState } from 'react';
import { MultiDirectedGraph } from 'graphology';
import type Sigma from 'sigma';
import type { EdgeKind, Graph } from '@okf/graph.ts';
import {
  EDGE_STYLES,
  LARGE_GRAPH,
  nodeColor,
  nodeSize,
  type DrawnEdge,
  type EdgeShape,
  type FaqCategoryStyles,
  type PositionedNode,
} from './graphLayout.ts';

export type NodeSelection = { path: string; center: boolean };

type GraphCanvasProps = {
  graph: Graph;
  nodes: readonly PositionedNode[];
  edges: readonly DrawnEdge[];
  categoryStyles: FaqCategoryStyles;
  calculating: boolean;
  edgeKind: 'all' | EdgeKind;
  edgeShape: EdgeShape;
  selection: NodeSelection | null;
  onSelect: (path: string | null) => void;
};

function fitGraph(renderer: Sigma) {
  renderer.setSetting('autoRescale', true);
  renderer.refresh();
  renderer.setSetting('autoRescale', 'once');
  renderer.refresh();
  renderer.getCamera().setState({ x: 0.5, y: 0.5, angle: 0, ratio: 1 });
}

export function GraphCanvas({ graph, nodes, edges, categoryStyles, calculating, edgeKind, edgeShape, selection, onSelect }: GraphCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [renderer, setRenderer] = useState<Sigma | null>(null);
  const highlightedPath = useRef<string | null>(null);
  const hoveredPath = useRef<string | null>(null);
  const focusedEdges = useRef<string[]>([]);
  const latestNodesRef = useRef<readonly PositionedNode[]>(nodes);
  latestNodesRef.current = nodes;
  const appliedNodesRef = useRef<readonly PositionedNode[] | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [unavailable, setUnavailable] = useState(false);
  const large = graph.nodes.length > LARGE_GRAPH;

  useEffect(function mountGraphRenderer() {
    const container = containerRef.current;
    if (!container || graph.nodes.length === 0) return;

    let disposed = false;
    let instance: Sigma | undefined;

    async function startRenderer(target: HTMLDivElement) {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('webgl2');
      if (!context) {
        setUnavailable(true);
        return;
      }
      context.getExtension('WEBGL_lose_context')?.loseContext();

      const [{ default: Renderer, DEFAULT_STYLES }, { extremityArrow, pathCurved, pathLine }] = await Promise.all([
        import('sigma'),
        import('sigma/rendering'),
      ]);
      if (disposed) return;

      const initialNodes = latestNodesRef.current;
      const network = new MultiDirectedGraph();
      const degree = new Map<string, number>();
      for (const { from, to } of edges) {
        degree.set(from, (degree.get(from) ?? 0) + 1);
        degree.set(to, (degree.get(to) ?? 0) + 1);
      }
      for (const node of initialNodes) {
        network.addNode(node.path, {
          x: node.x,
          y: node.y,
          label: node.title || node.path,
          color: nodeColor(node, categoryStyles),
          size: nodeSize(degree.get(node.path) ?? 0, graph.nodes.length),
        });
      }
      for (const edge of edges) {
        network.addDirectedEdgeWithKey(edge.key, edge.from, edge.to, {
          color: EDGE_STYLES[edge.kinds[0]].color,
          size: large ? 1 : 1.5,
          kinds: edge.kinds,
          secondary: edge.secondary,
          muted: false,
          head: edge.bidirectional || large ? 'none' : 'arrow',
          path: 'line',
          parallelPath: 'curved',
        });
      }

      const color = getComputedStyle(target).getPropertyValue('--color-text-primary').trim();
      instance = new Renderer(network, target, {
        settings: {
          autoRescale: 'once',
          enableNodeDrag: true,
          itemSizesReference: 'screen',
          nodePickingPadding: 3,
          stagePadding: 56,
        },
        primitives: {
          edges: { paths: [pathLine(), pathCurved()], extremities: [extremityArrow()] },
        },
        styles: {
          nodes: [
            { ...DEFAULT_STYLES.nodes, labelColor: color || '#25314a', labelSize: 13, labelPosition: 'below', backdropVisibility: 'hidden', cursor: 'grab' },
            { whenState: 'isHighlighted', then: { size: 14, labelVisibility: 'visible', labelSize: 15, depth: 'topNodes' } },
          ],
          edges: {
            ...DEFAULT_STYLES.edges,
            head: { attribute: 'head', defaultValue: 'arrow' },
            path: { attribute: 'path' },
            parallelPath: { attribute: 'parallelPath' },
            parallelSpread: 0.32,
            visibility: (attributes, state) =>
              state.isHidden || (attributes.muted && !state.isHighlighted) ? 'hidden' : 'visible',
            opacity: (_attributes, state, graphState) =>
              state.isHighlighted ? 1 : graphState.hasHighlighted ? 0.06 : large ? 0.28 : 0.85,
            size: (attributes, state) => (state.isHighlighted ? 2 : (attributes.size as number | undefined) ?? 1),
          },
        },
      });
      instance.on('clickNode', ({ node }) => onSelectRef.current(node));
      instance.on('enterNode', ({ node }) => {
        hoveredPath.current = node;
        focusEdges(instance!, node);
      });
      instance.on('leaveNode', () => {
        hoveredPath.current = null;
        focusEdges(instance!, highlightedPath.current);
      });
      instance.on('clickStage', () => {
        if (highlightedPath.current) onSelectRef.current(null);
      });
      appliedNodesRef.current = initialNodes;
      setRenderer(instance);
    }

    startRenderer(container).catch((error: unknown) => {
      if (disposed) return;
      console.warn('그래프 렌더러를 시작하지 못했습니다.', error);
      container.replaceChildren();
      setUnavailable(true);
    });

    return () => {
      disposed = true;
      instance?.kill();
      setRenderer(null);
      highlightedPath.current = null;
      hoveredPath.current = null;
      focusedEdges.current = [];
      appliedNodesRef.current = null;
    };
  }, [graph, edges, large, categoryStyles]);

  useEffect(function updatePositions() {
    if (!renderer || appliedNodesRef.current === nodes) return;
    appliedNodesRef.current = nodes;

    const byPath = new Map(nodes.map((node) => [node.path, node]));
    const network = renderer.getGraph();
    network.updateEachNodeAttributes((key, attributes) => {
      const next = byPath.get(key);
      if (!next) return attributes;
      return { ...attributes, x: next.x, y: next.y };
    }, { attributes: ['x', 'y'] });
    fitGraph(renderer);
  }, [nodes, renderer]);

  function focusEdges(target: Sigma, path: string | null) {
    target.setEdgesState(focusedEdges.current, { isHighlighted: false });
    focusedEdges.current = path ? target.getGraph().edges(path) : [];
    target.setEdgesState(focusedEdges.current, { isHighlighted: true });
  }

  useEffect(function updateEdges() {
    if (!renderer) return;

    const network = renderer.getGraph();
    network.updateEachEdgeAttributes((_key, attributes) => ({
      ...attributes,
      path: edgeShape === 'curved' ? 'curved' : 'line',
      parallelPath: edgeShape === 'line' ? 'line' : 'curved',
    }), { attributes: ['path', 'parallelPath'] });
    network.updateEachEdgeAttributes((_key, attributes) => {
      const kinds = attributes.kinds as EdgeKind[];
      return {
        ...attributes,
        color: EDGE_STYLES[edgeKind === 'all' ? kinds[0] : edgeKind].color,
        muted: large && edgeKind === 'all' && attributes.secondary,
      };
    }, { attributes: ['color', 'muted'] });
    const visible: string[] = [];
    const hidden: string[] = [];
    network.forEachEdge((key, { kinds }) => (edgeKind === 'all' || (kinds as EdgeKind[]).includes(edgeKind) ? visible : hidden).push(key));
    renderer.setEdgesState(visible, { isHidden: false });
    renderer.setEdgesState(hidden, { isHidden: true });
  }, [edgeKind, edgeShape, renderer, large]);

  useEffect(function highlightSelection() {
    if (!renderer) return;
    if (highlightedPath.current) renderer.setNodeState(highlightedPath.current, { isHighlighted: false });
    highlightedPath.current = selection?.path ?? null;
    if (!hoveredPath.current) focusEdges(renderer, highlightedPath.current);
    if (!selection) return;

    renderer.setNodeState(selection.path, { isHighlighted: true });
    if (selection.center) {
      const position = renderer.getNodeDisplayData(selection.path);
      if (position) {
        const point = renderer.framedGraphToViewport(position);
        const { width, height } = renderer.getDimensions();
        const isVisible = point.x >= 36 && point.x <= width - 36 && point.y >= 36 && point.y <= height - 36;
        const isOverview = !large;
        if (isOverview && isVisible) return;
        const camera = renderer.getCamera();
        const ratio = isOverview ? camera.ratio : Math.min(camera.ratio, 0.7);
        camera.setState({ x: position.x, y: position.y, ratio });
      }
    }
  }, [selection, renderer, large]);

  return (
    <div className="okf-graph-stage">
      <div ref={containerRef} className="okf-graph-canvas" aria-label="OKF 개념 그래프" />
      {graph.nodes.length === 0 && <p className="okf-graph-stage-message">이 번들에 표시할 개념이 없습니다.</p>}
      {unavailable && <p className="okf-graph-stage-message">그래프를 그릴 수 없습니다. 개념 목록에서 문서를 열 수 있습니다.</p>}
      {calculating && (
        <p className="okf-graph-layout-status" role="status" aria-live="polite">
          배치 계산 중
        </p>
      )}
      {renderer && categoryStyles.size > 0 && (
        <aside className="okf-graph-category-legend" aria-label="FAQ 카테고리 색상">
          <p>FAQ 카테고리</p>
          <ul>
            {[...categoryStyles].map(([category, { label, color }]) => (
              <li key={category}><i aria-hidden="true" style={{ backgroundColor: color }} />{label}</li>
            ))}
          </ul>
        </aside>
      )}
      {renderer && (
        <button
          type="button"
          className="okf-graph-fit"
          onClick={() => fitGraph(renderer)}>
          화면 맞춤
        </button>
      )}
    </div>
  );
}
