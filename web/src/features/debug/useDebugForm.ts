import { useCallback, useEffect, useState } from 'react';
import type { Options as RetrievalOptions } from '@okf/retrieve.ts';
import { DEFAULT_OPTIONS, sameSettings as sameRetrieval } from '@okf/search-settings.ts';
import type { GenerationSettings } from '@claude/models.ts';
import { DEBUG_DEFAULT_GENERATION } from '@/config/models.ts';

export type DebugForm = {
  question: string;
  retrieval: RetrievalOptions;
  voiceEnabled: boolean;
  generation: GenerationSettings;
};

export const DEFAULT_DEBUG_FORM: DebugForm = {
  question: '',
  retrieval: DEFAULT_OPTIONS,
  voiceEnabled: true,
  generation: DEBUG_DEFAULT_GENERATION,
};

export type DebugFormApi = {
  form: DebugForm;
  setQuestion: (question: string) => void;
  setRetrieval: (retrieval: RetrievalOptions) => void;
  setVoiceEnabled: (enabled: boolean) => void;
  setGeneration: (patch: Partial<GenerationSettings>) => void;
  resetSettings: () => void;
  isDefaultSettings: boolean;
};

const sameSettings = (a: DebugForm, b: DebugForm) =>
  sameRetrieval(a.retrieval, b.retrieval) && JSON.stringify([a.voiceEnabled, a.generation]) === JSON.stringify([b.voiceEnabled, b.generation]);

export function useDebugForm(retrieval: RetrievalOptions = DEFAULT_OPTIONS): DebugFormApi {
  const defaults: DebugForm = { ...DEFAULT_DEBUG_FORM, retrieval };
  const [form, setForm] = useState<DebugForm>(defaults);
  useEffect(() => setForm((f) => ({ ...f, retrieval })), [retrieval]);

  const setQuestion = useCallback((question: string) => setForm((f) => ({ ...f, question })), []);
  const setRetrieval = useCallback((next: RetrievalOptions) => setForm((f) => ({ ...f, retrieval: next })), []);
  const setVoiceEnabled = useCallback((voiceEnabled: boolean) => setForm((f) => ({ ...f, voiceEnabled })), []);
  const setGeneration = useCallback(
    (patch: Partial<GenerationSettings>) => setForm((f) => ({ ...f, generation: { ...f.generation, ...patch } })),
    [],
  );
  const resetSettings = useCallback(() => setForm((f) => ({ ...DEFAULT_DEBUG_FORM, retrieval, question: f.question })), [retrieval]);

  return {
    form,
    setQuestion,
    setRetrieval,
    setVoiceEnabled,
    setGeneration,
    resetSettings,
    isDefaultSettings: sameSettings(form, defaults),
  };
}
