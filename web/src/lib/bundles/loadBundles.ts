import type { Bundle } from '@okf/types.ts';
import type { VoiceGuide } from '@okf/request.ts';
import type { Options as RetrievalOptions } from '@okf/retrieve.ts';
import { retrievalFor } from '@okf/search-settings.ts';
import { readConcepts } from '@okf/concept.ts';
import { BUNDLE_ASSET_KEYS, BUNDLE_DOCUMENTS, BUNDLE_SETTINGS, BUNDLES_DIR, DEFAULT_VOICE } from '@/config/bundles.ts';
import { readBundleMeta } from '@okf/bundle-meta.ts';
import { groupByBundle, orderBundleIds } from './groupByBundle.ts';
import { toBundle } from './toBundle.ts';

export type ConceptSummary = { path: string; title: string; type: string };

export type LoadedBundle = {
  id: string;
  label: string;
  description: string;
  root: string;
  okfVersion: string;
  bundle: Bundle;
  answerFormat: string | null;
  voice: VoiceGuide | null;
  sampleQuestions: string[];
  retrieval: RetrievalOptions;
  concepts: ConceptSummary[];
};

function discover(): LoadedBundle[] {
  const loaded: LoadedBundle[] = [];
  for (const files of groupByBundle(BUNDLES_DIR, BUNDLE_DOCUMENTS, BUNDLE_ASSET_KEYS)) {
    const bundle = toBundle(files.root, files.documents, files.assetKeys);
    const meta = readBundleMeta(bundle);
    if (meta === null) {
      console.warn(`[bundles] ${files.root}/index.md에 okf_version이 없어 번들로 읽지 않았습니다.`);
      continue;
    }
    const settings = BUNDLE_SETTINGS[files.id] ?? {};
    loaded.push({
      id: files.id,
      label: meta.title || files.id,
      description: meta.description,
      root: files.root,
      okfVersion: meta.okfVersion,
      bundle,
      answerFormat: settings.answerFormat ?? null,
      voice: settings.voice === undefined ? DEFAULT_VOICE : settings.voice,
      sampleQuestions: settings.sampleQuestions ?? [],
      retrieval: retrievalFor(files.id),
      concepts: readConcepts(bundle).map((c) => ({ path: c.path, title: c.title || c.path, type: c.type })),
    });
  }
  const order = orderBundleIds(
    loaded.map((b) => b.id),
    Object.keys(BUNDLE_SETTINGS),
  );
  return order.map((id) => loaded.find((b) => b.id === id)!);
}

let cache: Promise<LoadedBundle[]> | null = null;

export function loadBundles(): Promise<LoadedBundle[]> {
  cache ??= Promise.resolve(discover());
  return cache;
}
