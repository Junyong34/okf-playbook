import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_OPTIONS, type Options as RetrievalOptions } from '@okf/retrieve.ts';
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
  setRetrieval: (patch: Partial<RetrievalOptions>) => void;
  setVoiceEnabled: (enabled: boolean) => void;
  setGeneration: (patch: Partial<GenerationSettings>) => void;
  resetSettings: () => void;
  isDefaultSettings: boolean;
};

const sameSettings = (a: DebugForm, b: DebugForm) =>
  JSON.stringify([a.retrieval, a.voiceEnabled, a.generation]) === JSON.stringify([b.retrieval, b.voiceEnabled, b.generation]);

export function useDebugForm(retrieval: RetrievalOptions = DEFAULT_OPTIONS): DebugFormApi {
  const defaults: DebugForm = { ...DEFAULT_DEBUG_FORM, retrieval };
  const [form, setForm] = useState<DebugForm>(defaults);
  useEffect(() => setForm((f) => ({ ...f, retrieval })), [retrieval]);

  const setQuestion = useCallback((question: string) => setForm((f) => ({ ...f, question })), []);
  const setRetrieval = useCallback(
    (patch: Partial<RetrievalOptions>) => setForm((f) => ({ ...f, retrieval: { ...f.retrieval, ...patch } })),
    [],
  );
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
