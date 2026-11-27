import { computeForcePoints, type ForceLayoutRequest, type ForceLayoutResponse } from './graphLayout.ts';

type LayoutWorkerScope = {
  addEventListener(type: 'message', listener: (event: MessageEvent<ForceLayoutRequest>) => void): void;
  postMessage(message: ForceLayoutResponse): void;
};

const scope = globalThis as unknown as LayoutWorkerScope;

scope.addEventListener('message', (event) => {
  const { id, graph } = event.data;
  scope.postMessage({ id, points: computeForcePoints(graph) });
});
