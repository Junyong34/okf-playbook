import type { Bundle } from './types.ts';
import { isConceptPath, readConcepts, resolvePathField } from './concept.ts';
import { retrieve, type Options, type Pick } from './retrieve.ts';
import { assess, type Assessment } from './trust.ts';
import { buildPrompt } from './answer.ts';

export type Replacement = { raw: string; target: string | null; concept: boolean };
export type AssessedPick = Pick & { assessment: Assessment; replacement?: Replacement };

export type Asked = {
  question: string;
  options: Options;
  now: Date;
  picks: AssessedPick[];
  warnings: string[];
  prompt: string;
};

export function ask(bundle: Bundle, question: string, options: Options, now: Date): Asked {
  const { picks, warnings } = retrieve(bundle, question, options);
  const frontmatter = new Map(readConcepts(bundle).map((c) => [c.path, c.frontmatter]));
  const assessed = picks.map((p): AssessedPick => {
    const assessment = assess(frontmatter.get(p.path) ?? {}, now);
    if (assessment.supersededBy === undefined) return { ...p, assessment };
    const { target } = resolvePathField(bundle, p.path, assessment.supersededBy);
    return { ...p, assessment, replacement: { raw: assessment.supersededBy, target, concept: target !== null && isConceptPath(bundle, target) } };
  });
  return { question, options, now, picks: assessed, warnings, prompt: buildPrompt(bundle, question, picks) };
}
