import express, { type ErrorRequestHandler, type Express, type Response } from 'express';
import type { UserContent } from '../src/okf/request.ts';
import type { Bundle } from '../src/okf/types.ts';
import {
  badRequestError,
  encodeAgentEvent,
  encodeEvent,
  isAgentInput,
  isGenerateInput,
  MISSING_KEY_ERROR,
  NDJSON,
} from '../shared/claude/protocol.ts';
import type {
  AgentEvent,
  ExploreParams,
  Generate,
  GenerationEvent,
  GenerationResult,
} from '../shared/claude/types.ts';
import { DEFAULT_BUNDLES_DIR, loadAllowedBundle } from './bundles.ts';
import { toGenerationError } from './errors.ts';

export type ExploreRunner = (bundle: Bundle, params: ExploreParams) => Promise<GenerationResult>;

export type AppOptions = {
  generate: Generate | null;
  explore?: ExploreRunner | null;
  bundlesDir?: string;
};

function sanitizeUserContent(content: UserContent): UserContent {
  if (typeof content === 'string') return content;
  return content.map((block) => ({
    type: 'text' as const,
    text: block.text,
    ...(block.cache_control ? { cache_control: { type: 'ephemeral' as const } } : {}),
  }));
}

function writeEvent(response: Response, event: GenerationEvent): void {
  if (!response.destroyed) response.write(encodeEvent(event));
}

function writeAgentEvent(response: Response, event: AgentEvent): void {
  if (!response.destroyed) response.write(encodeAgentEvent(event));
}

function failWith(response: Response, status: number, event: GenerationEvent): void {
  response.status(status).type(NDJSON).set('Cache-Control', 'no-store');
  writeEvent(response, event);
  response.end();
}

export function createApp({
  generate,
  explore = null,
  bundlesDir = DEFAULT_BUNDLES_DIR,
}: AppOptions): Express {
  const app = express();

  app.get('/api/status', (_request, response) => {
    response.set('Cache-Control', 'no-store').json({ keyReady: generate !== null });
  });

  app.post('/api/generate', express.json({ limit: '4mb' }), async (request, response) => {
    if (!isGenerateInput(request.body)) {
      failWith(response, 400, { type: 'error', error: badRequestError(400) });
      return;
    }
    if (!generate) {
      failWith(response, 503, { type: 'error', error: MISSING_KEY_ERROR });
      return;
    }

    response.type(NDJSON).set('Cache-Control', 'no-store');
    const abort = new AbortController();
    const onClose = () => abort.abort();
    response.once('close', onClose);
    const { request: modelRequest, settings } = request.body;
    const { system, messages: [{ content }] } = modelRequest;

    try {
      response.flushHeaders();
      const result = await generate({
        request: { system, messages: [{ role: 'user', content: sanitizeUserContent(content) }] },
        settings,
        signal: abort.signal,
        onText: (delta) => writeEvent(response, { type: 'text', delta }),
      });
      writeEvent(response, { type: 'result', result });
    } catch (error) {
      if (!abort.signal.aborted) writeEvent(response, { type: 'error', error: toGenerationError(error) });
    } finally {
      response.off('close', onClose);
      if (!response.destroyed) response.end();
    }
  });

  app.post('/api/agent', express.json({ limit: '4mb' }), async (request, response) => {
    if (!isAgentInput(request.body)) {
      failWith(response, 400, { type: 'error', error: badRequestError(400) });
      return;
    }
    if (!explore) {
      failWith(response, 503, { type: 'error', error: MISSING_KEY_ERROR });
      return;
    }
    const bundle = await loadAllowedBundle(bundlesDir, request.body.bundleId);
    if (!bundle) {
      failWith(response, 400, { type: 'error', error: badRequestError(400) });
      return;
    }

    response.type(NDJSON).set('Cache-Control', 'no-store');
    const abort = new AbortController();
    const onClose = () => abort.abort();
    response.once('close', onClose);
    const { bundleId, mode, request: modelRequest, settings } = request.body;
    const { system, messages: [{ content }] } = modelRequest;

    try {
      response.flushHeaders();
      const result = await explore(bundle, {
        bundleId,
        mode,
        request: { system, messages: [{ role: 'user', content: sanitizeUserContent(content) }] },
        settings,
        signal: abort.signal,
        onEvent: (event) => writeAgentEvent(response, event),
      });
      writeAgentEvent(response, { type: 'result', result });
    } catch (error) {
      if (!abort.signal.aborted) writeAgentEvent(response, { type: 'error', error: toGenerationError(error) });
    } finally {
      response.off('close', onClose);
      if (!response.destroyed) response.end();
    }
  });

  const handleInvalidJson: ErrorRequestHandler = (error, _request, response, next) => {
    if (error?.status === 400 || error?.status === 413) {
      failWith(response, error.status, { type: 'error', error: badRequestError(error.status) });
      return;
    }
    next(error);
  };
  app.use(handleInvalidJson);

  return app;
}
