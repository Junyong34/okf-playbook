import { parseArgs } from 'node:util';
import { loadBundle } from '../src/okf/load.ts';
import { DEFAULT_BUNDLE_DIR } from '../src/okf/args.ts';
import { buildGraph, formatGraph, toMermaid } from '../src/okf/graph.ts';

const { values } = parseArgs({
  options: {
    mermaid: { type: 'boolean', default: false },
    dir: { type: 'string', default: DEFAULT_BUNDLE_DIR },
  },
});
const graph = buildGraph(await loadBundle(values.dir));
console.log((values.mermaid ? toMermaid(graph) : formatGraph(graph)).join('\n'));
