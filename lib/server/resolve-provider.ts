import { ModelProvider } from '@/lib/types';
import { isCliOnlyProvider, getProvider } from '@/lib/providers';

// The two homelab LiteLLM-backed provider slots (see lib/providers.ts).
export const HOMELAB_PROVIDERS: ModelProvider[] = ['openai', 'vllm'];

export function isByoEnabled(): boolean {
  return process.env.STEALTHHUMANIZER_ALLOW_BYO === '1';
}

export type Resolved =
  | { ok: true; model: ModelProvider; apiKey: string }
  | { ok: false; error: string; status: number };

// Resolve provider + API key per deployment mode.
//  - Locked (default): only the two homelab providers; key ALWAYS from env
//    (body key ignored). Governed-proxy, keyless, no browser credentials.
//  - BYO (STEALTHHUMANIZER_ALLOW_BYO=1): any non-CLI provider; key from the
//    request body, falling back to env. For the operator's own eval sessions.
export function resolveProvider(bodyModel: unknown, bodyApiKey: unknown): Resolved {
  const model = (typeof bodyModel === 'string' && bodyModel
    ? bodyModel
    : process.env.STEALTHHUMANIZER_PROVIDER || 'openai') as ModelProvider;

  if (isByoEnabled()) {
    // Reject unknown provider ids (F17): the body model is an untrusted string,
    // and getProvider() returns undefined for anything not in the provider list.
    if (!getProvider(model)) {
      return { ok: false, error: `Unknown provider "${model}".`, status: 400 };
    }
    if (isCliOnlyProvider(model)) {
      return { ok: false, error: `Provider "${model}" is a local CLI runner and is not available over the web API.`, status: 400 };
    }
    // The two homelab providers ALWAYS use the env key, even in BYO mode — the
    // client sends the placeholder 'pre-configured' for them, which must never
    // reach the proxy (F9). Only genuine BYO providers use the body key.
    if (HOMELAB_PROVIDERS.includes(model)) {
      const apiKey = process.env.STEALTHHUMANIZER_PROVIDER_API_KEY || '';
      if (!apiKey) return { ok: false, error: 'Server misconfiguration: STEALTHHUMANIZER_PROVIDER_API_KEY is not set.', status: 500 };
      return { ok: true, model, apiKey };
    }
    const bodyKey = typeof bodyApiKey === 'string' && bodyApiKey && bodyApiKey !== 'pre-configured' ? bodyApiKey : '';
    const apiKey = bodyKey || process.env.STEALTHHUMANIZER_PROVIDER_API_KEY || '';
    if (!apiKey) {
      return { ok: false, error: `No API key supplied for provider "${model}". Add one in Settings.`, status: 400 };
    }
    return { ok: true, model, apiKey };
  }

  // Locked mode
  if (!HOMELAB_PROVIDERS.includes(model)) {
    return { ok: false, error: `Provider "${model}" is not enabled on this deployment.`, status: 400 };
  }
  const apiKey = process.env.STEALTHHUMANIZER_PROVIDER_API_KEY || '';
  if (!apiKey) {
    return { ok: false, error: 'Server misconfiguration: STEALTHHUMANIZER_PROVIDER_API_KEY is not set.', status: 500 };
  }
  return { ok: true, model, apiKey };
}
