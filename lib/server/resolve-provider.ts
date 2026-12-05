import { ModelProvider } from '../types';
import { LITELLM_PROVIDER_IDS } from '../providers';

// Server-side provider resolution for the homelab deployment (single locked
// mode). The app only talks to the in-cluster LiteLLM proxy:
//  - the provider must be one of the LiteLLM slots, or 'pro-academic' when
//    GOOGLE_TRANSLATE_API_KEY is set (Cloud Translation, see
//    lib/academic-inversion.ts); anything else (rudra-free, public providers,
//    CLI runners) is rejected with 400;
//  - the key ALWAYS comes from STEALTHHUMANIZER_PROVIDER_API_KEY. Any key in the
//    request body is ignored and never forwarded.

export type Resolved =
  | { ok: true; model: ModelProvider; apiKey: string }
  | { ok: false; error: string; status: number };

function isLiteLLMProvider(id: unknown): id is ModelProvider {
  return typeof id === 'string' && LITELLM_PROVIDER_IDS.includes(id as ModelProvider);
}

// Stealth Pro Academic is offered only when the server holds a Cloud
// Translation key. Only this boolean reaches the browser, never the key.
export function isAcademicEnabled(): boolean {
  return Boolean(process.env.GOOGLE_TRANSLATE_API_KEY?.trim());
}

export function resolveProvider(requestedModel: unknown): Resolved {
  const model = typeof requestedModel === 'string' && requestedModel
    ? requestedModel
    : (process.env.STEALTHHUMANIZER_PROVIDER || 'openai');
  if (model === 'pro-academic' && isAcademicEnabled()) {
    // Runs in-process plus Cloud Translation; no LiteLLM key involved.
    return { ok: true, model: 'pro-academic', apiKey: '' };
  }
  if (!isLiteLLMProvider(model)) {
    return { ok: false, error: `Provider "${model}" is not enabled on this deployment.`, status: 400 };
  }
  const apiKey = process.env.STEALTHHUMANIZER_PROVIDER_API_KEY || '';
  if (!apiKey) {
    return { ok: false, error: 'Server misconfiguration: STEALTHHUMANIZER_PROVIDER_API_KEY is not set.', status: 500 };
  }
  return { ok: true, model, apiKey };
}

// Multi-model chain (Layer 3): every entry must be a LiteLLM slot; all of them
// use the server-held key.
export function resolveChain(chainModels: unknown): { ok: true; models: ModelProvider[] } | { ok: false; error: string; status: number } {
  const ids = Array.isArray(chainModels) ? chainModels : [];
  const bad = ids.find((id) => !isLiteLLMProvider(id));
  if (bad !== undefined) {
    return { ok: false, error: `Provider "${String(bad)}" is not enabled on this deployment.`, status: 400 };
  }
  return { ok: true, models: ids as ModelProvider[] };
}
