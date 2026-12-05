// Stealth Pro Academic via the official Google Cloud Translation API (Basic v2).
// Enabled only when GOOGLE_TRANSLATE_API_KEY is set; its only egress is
// translation.googleapis.com, with the key in a header.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/server/humanization-governance', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/humanization-governance')>()),
  appendAuditLog: vi.fn(async () => {}),
}));

import { CLOUD_TRANSLATE_URL, runAcademicInversion } from '@/lib/academic-inversion';
import { isAcademicEnabled, resolveProvider } from '@/lib/server/resolve-provider';
import { POST as humanizePost } from '@/app/api/humanize/route';
import { POST as alternativePost } from '@/app/api/alternative/route';
import { generateWithProvider } from '@/lib/server/providers-runtime';

const fetchMock = vi.fn();
const TEXT =
  'The implementation of machine learning algorithms has enabled organizations to process large amounts of data. ' +
  'Furthermore, the utilization of these technologies facilitates the optimization of operational workflows across many industries.';

function humanizeRequest(model: string) {
  return new NextRequest('http://localhost/api/humanize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `test-${Math.random()}` },
    body: JSON.stringify({ text: TEXT, model, style: 'academic' }),
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('STEALTHHUMANIZER_PROVIDER_API_KEY', 'server-key');
  vi.stubEnv('GOOGLE_TRANSLATE_API_KEY', '');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('key unset (default)', () => {
  it('pro-academic is not enabled and is rejected with 400', async () => {
    expect(isAcademicEnabled()).toBe(false);
    expect(resolveProvider('pro-academic')).toMatchObject({ ok: false, status: 400 });
    const res = await humanizePost(humanizeRequest('pro-academic'));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('the pivot never calls out and falls back to local transforms', async () => {
    const result = await runAcademicInversion(TEXT, { style: 'academic' });
    expect(result.text.length).toBeGreaterThan(20);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('key set', () => {
  beforeEach(() => vi.stubEnv('GOOGLE_TRANSLATE_API_KEY', 'test-translate-key'));

  it('pro-academic is enabled; the server key is not involved', () => {
    expect(isAcademicEnabled()).toBe(true);
    expect(resolveProvider('pro-academic')).toEqual({ ok: true, model: 'pro-academic', apiKey: '' });
  });

  it('the server runtime runs pro-academic (in-process + translation only)', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const out = await generateWithProvider('pro-academic', '', 'unused system prompt', TEXT, {});
    expect(out.length).toBeGreaterThan(20);
    for (const [url] of fetchMock.mock.calls) expect(url).toBe(CLOUD_TRANSLATE_URL);
  });

  it('translate calls go only to the Cloud Translation v2 endpoint, key in header', async () => {
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ data: { translations: [{ translatedText: body.q }] } }), { status: 200 });
    });
    await runAcademicInversion(TEXT, { style: 'academic' });
    expect(fetchMock).toHaveBeenCalled();
    for (const [url, init] of fetchMock.mock.calls as [string, RequestInit][]) {
      expect(url).toBe(CLOUD_TRANSLATE_URL);
      expect(url).toBe('https://translation.googleapis.com/language/translate/v2');
      expect(url).not.toContain('test-translate-key');
      expect(init.method).toBe('POST');
      expect(init.redirect).toBe('error');
      const headers = init.headers as Record<string, string>;
      expect(headers['X-Goog-Api-Key']).toBe('test-translate-key');
      expect(headers['User-Agent']).toBeUndefined();
      const body = JSON.parse(String(init.body));
      expect(body).toMatchObject({ format: 'text', model: 'nmt' });
      expect(['en', 'de', 'es']).toContain(body.source);
    }
  });

  it.each([
    ['HTTP 403', () => fetchMock.mockResolvedValue(new Response('{"error":{}}', { status: 403 }))],
    ['network error', () => fetchMock.mockRejectedValue(new TypeError('fetch failed'))],
  ])('translation failure (%s) falls back without a 500', async (_label, arrange) => {
    arrange();
    const result = await runAcademicInversion(TEXT, { style: 'academic' });
    expect(result.text.length).toBeGreaterThan(20);

    const res = await humanizePost(humanizeRequest('pro-academic'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).not.toBe(false);
    expect(typeof data.fullText).toBe('string');
    for (const [url] of fetchMock.mock.calls) expect(url).toBe(CLOUD_TRANSLATE_URL);
  });
});

describe('key set: request limits and alternatives', () => {
  beforeEach(() => vi.stubEnv('GOOGLE_TRANSLATE_API_KEY', 'test-translate-key'));

  it('rejects an academic batch item over the engine limit with 400, not 500', async () => {
    const req = new NextRequest('http://localhost/api/humanize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `test-${Math.random()}` },
      body: JSON.stringify({ text: TEXT, model: 'pro-academic', batchTexts: ['abcdefg '.repeat(6_500)] }),
    });
    const res = await humanizePost(req);
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('builds sentence alternatives from the academic engine, not the LLM prompt', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const original = 'The utilization of these technologies facilitates the optimization of operational workflows.';
    const res = await alternativePost(new NextRequest('http://localhost/api/alternative', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `test-${Math.random()}` },
      body: JSON.stringify({ original, current: original, style: 'academic', model: 'pro-academic' }),
    }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.alternatives.length).toBeGreaterThan(0);
    for (const alt of data.alternatives) {
      expect(alt).not.toMatch(/rewrite|sentence|instruction|alternative/i);
      expect(alt).not.toBe(original);
    }
    for (const [url] of fetchMock.mock.calls) expect(url).toBe(CLOUD_TRANSLATE_URL);
  });
});
