import { NextRequest, NextResponse } from 'next/server';
import { getProvider } from '@/lib/providers';
import { resolveProvider } from '@/lib/server/resolve-provider';
import { generateWithProvider } from '@/lib/server/providers-runtime';
import { GRAMMAR_CHECK_SYSTEM_PROMPT } from '@/lib/prompts';
import { checkGrammarLocally, normalizeGrammarPayload, parseFirstJsonObject } from '@/lib/grammar';
import { ModelProvider } from '@/lib/types';
import { checkRateLimit } from '@/lib/rate-limit';

export async function POST(request: NextRequest) {
  try {
    // Rate limiting
    const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown';
    const rateLimit = checkRateLimit(ip);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: 'Rate limit exceeded. Please try again later.' },
        { status: 429 },
      );
    }

    // Body size guard
    const contentLength = parseInt(request.headers.get('content-length') || '0', 10);
    if (contentLength > 2_000_000) {
      return NextResponse.json({ success: false, error: 'Request body too large.' }, { status: 413 });
    }

    const body = await request.json();
    const { text } = body;
    if (!text || typeof text !== 'string' || text.trim().length === 0) {
      return NextResponse.json({ success: false, error: 'text is required' }, { status: 400 });
    }
    if (text.length > 50000) {
      return NextResponse.json({ success: false, error: 'Text exceeds 50,000 character limit' }, { status: 400 });
    }
    // Honor the body-selected provider (so BYO selection applies, F11). A
    // disallowed/unknown provider id returns the governed error (400) rather than
    // silently degrading (F19); the local checker is the fallback only for a
    // server-side misconfiguration (missing env key → status 500).
    const resolved = resolveProvider(body.model, body.apiKey);
    if (!resolved.ok) {
      if (resolved.status === 500) {
        const local = checkGrammarLocally(text);
        return NextResponse.json({ success: true, ...local });
      }
      return NextResponse.json({ success: false, error: resolved.error }, { status: resolved.status });
    }
    const { model, apiKey } = resolved;

    try {
      const providerInfo = getProvider(model as ModelProvider);
      const modelId = providerInfo?.defaultModel || model;
      const result = await generateWithProvider(
        model as ModelProvider,
        apiKey,
        GRAMMAR_CHECK_SYSTEM_PROMPT,
        text,
        { temperature: 0.1, maxTokens: 2048, model: modelId }
      );

      const parsed = normalizeGrammarPayload(parseFirstJsonObject(result), text, 'llm');
      if (parsed) return NextResponse.json({ success: true, ...parsed });
    } catch (err: unknown) {
      const local = checkGrammarLocally(text);
      return NextResponse.json({
        success: true,
        ...local,
        warning: err instanceof Error ? `LLM grammar check failed; used local fallback. ${err.message}` : 'LLM grammar check failed; used local fallback.',
      });
    }

    const local = checkGrammarLocally(text);
    return NextResponse.json({ success: true, ...local, warning: 'Could not parse LLM grammar JSON; used local fallback.' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal error';
    return NextResponse.json({ success: false, error: process.env.NODE_ENV === 'development' ? message : 'Internal error' }, { status: 500 });
  }
}
