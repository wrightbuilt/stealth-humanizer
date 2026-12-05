// Homelab deployment contract: the app talks only to the in-cluster LiteLLM
// proxy, with a server-held key. These tests guard that contract against
// future upstream merges re-opening an external path.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROVIDERS, WEB_PROVIDERS, LITELLM_CHAT_URL, fetchWithRetry, generateWithProvider as generateHttp } from '../../lib/providers';
import { generateWithProvider } from '../../lib/server/providers-runtime';
import { resolveProvider, resolveChain } from '../../lib/server/resolve-provider';
import { detectWithGPTZero } from '../../lib/gptzero';
import { humanizeWithRudra, isRudraDetectorConfigured, isRudraHumanizerConfigured } from '../../lib/server/rudra-free';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('STEALTHHUMANIZER_PROVIDER_API_KEY', 'server-key');
  vi.stubEnv('STEALTHHUMANIZER_PROVIDER', 'openai');
  vi.stubEnv('GOOGLE_TRANSLATE_API_KEY', ''); // Stealth Pro Academic off (see academic-translate.test.ts)
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('provider registry', () => {
  it('exposes only the two LiteLLM slots with their role aliases', () => {
    expect(PROVIDERS.map((p) => [p.id, p.defaultModel, p.apiUrl])).toEqual([
      ['openai', 'chat-extract', LITELLM_CHAT_URL],
      ['vllm', 'chat-synth', LITELLM_CHAT_URL],
    ]);
    expect(WEB_PROVIDERS.map((p) => p.id)).toEqual(['openai', 'vllm']);
    expect(LITELLM_CHAT_URL).toBe('http://litellm.ai-proxy.svc.cluster.local:4000/v1/chat/completions');
  });
});

describe('resolveProvider', () => {
  it('defaults to STEALTHHUMANIZER_PROVIDER and always uses the server-held key', () => {
    expect(resolveProvider(undefined)).toEqual({ ok: true, model: 'openai', apiKey: 'server-key' });
    expect(resolveProvider('vllm')).toEqual({ ok: true, model: 'vllm', apiKey: 'server-key' });
  });

  it.each(['rudra-free', 'pro-academic', 'gemini', 'claude', 'groq', 'ollama', 'claude-code', 'codex', 'privacy'])(
    'rejects %s with 400',
    (id) => {
      expect(resolveProvider(id)).toMatchObject({ ok: false, status: 400 });
    },
  );

  it('fails closed with 500 when the server key is missing', () => {
    vi.stubEnv('STEALTHHUMANIZER_PROVIDER_API_KEY', '');
    expect(resolveProvider('openai')).toMatchObject({ ok: false, status: 500 });
  });

  it('accepts only LiteLLM slots in a chain', () => {
    expect(resolveChain(['openai', 'vllm'])).toEqual({ ok: true, models: ['openai', 'vllm'] });
    expect(resolveChain(['openai', 'groq'])).toMatchObject({ ok: false, status: 400 });
    expect(resolveChain(undefined)).toEqual({ ok: true, models: [] });
  });
});

describe('egress', () => {
  it('fetchWithRetry refuses every origin except the LiteLLM proxy', async () => {
    for (const url of [
      'https://api.openai.com/v1/chat/completions',
      'https://generativelanguage.googleapis.com/v1/models',
      'https://translate.googleapis.com/translate_a/single',
      'http://localhost:8000/v1/chat/completions',
      'http://litellm.ai-proxy.svc.cluster.local:4001/v1/chat/completions',
    ]) {
      await expect(fetchWithRetry(url)).rejects.toThrow(/limited to the homelab LiteLLM proxy/);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends LiteLLM requests to the proxy with the role alias model', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }));
    await generateHttp('vllm', 'server-key', 'system', 'user');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(LITELLM_CHAT_URL);
    expect(JSON.parse(init.body).model).toBe('chat-synth');
    expect(init.redirect).toBe('error');
  });

  it.each(['gemini', 'pro-academic', 'claude-code', 'codex'])('runtime refuses %s without any network or subprocess', async (id) => {
    await expect(generateWithProvider(id as never, 'k', 's', 'u')).rejects.toThrow(/not enabled on this deployment/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('GPTZero is never called; the local detector answers', async () => {
    vi.stubEnv('GPTZERO_API_KEY', 'set-but-ignored');
    const result = await detectWithGPTZero('Furthermore, it is important to note that this is a test sentence.');
    expect(result.source).toBe('local-fallback');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Rudra free/VPS engines are inert even when RUDRA_* is set', async () => {
    vi.stubEnv('RUDRA_HUMANIZER_API_KEY', 'set-but-ignored');
    vi.stubEnv('RUDRA_DETECTOR_API_KEY', 'set-but-ignored');
    expect(isRudraHumanizerConfigured()).toBe(false);
    expect(isRudraDetectorConfigured()).toBe(false);
    await expect(humanizeWithRudra('text')).rejects.toThrow(/disabled/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
