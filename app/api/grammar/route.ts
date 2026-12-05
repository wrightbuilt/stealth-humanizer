import { NextRequest, NextResponse } from 'next/server';
import { getProvider } from '@/lib/providers';
import { generateWithProvider } from '@/lib/server/providers-runtime';
import { GRAMMAR_CHECK_SYSTEM_PROMPT } from '@/lib/prompts';
import { checkGrammarLocally, normalizeGrammarPayload, parseFirstJsonObject } from '@/lib/grammar';
import { resolveProvider } from '@/lib/server/resolve-provider';
import { ModelProvider } from '@/lib/types';
import { checkRateLimit } from '@/lib/rate-limit';
import { grammarSchema, logRequestError, parseJsonBody, validationError } from '@/lib/validation';

export async function POST(request: NextRequest) {
  const parsedRequest = await parseJsonBody(request, grammarSchema);
  if (!parsedRequest.ok) {
    logRequestError(parsedRequest.requestId, parsedRequest.code, parsedRequest.message);
    return NextResponse.json(validationError(parsedRequest.code, parsedRequest.message, parsedRequest.requestId), { status: parsedRequest.status });
  }
  const requestId = parsedRequest.requestId;
  try {
    // Rate limiting
    const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown';
    const rateLimit = checkRateLimit(ip);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        validationError('rate_limited', 'Rate limit exceeded. Please try again later.', requestId),
        { status: 429 },
      );
    }
    const { text, model: requestedModel } = parsedRequest.data;

    // Privacy Mode: deterministic local grammar check, no LLM call.
    if (requestedModel === 'privacy') {
      const local = checkGrammarLocally(text);
      return NextResponse.json({ success: true, ...local, source: 'local' });
    }

    // Homelab deployment: LiteLLM slots only, server-held key (body apiKey ignored).
    const resolved = resolveProvider(requestedModel);
    if (!resolved.ok) return NextResponse.json(validationError(resolved.status === 400 ? 'invalid_input' : 'internal', resolved.error, requestId), { status: resolved.status });
    const { model, apiKey } = resolved;

    // Stealth Pro Academic: deterministic local grammar check (no LLM).
    if (model === 'pro-academic') {
      const local = checkGrammarLocally(text);
      return NextResponse.json({ success: true, ...local, source: 'local' });
    }

    try {
      const providerInfo = getProvider(model as ModelProvider);
      const modelId = providerInfo?.defaultModel || model;
      const result = await generateWithProvider(
        model as ModelProvider,
        apiKey || '',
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
    logRequestError(requestId, 'internal', message);
    return NextResponse.json(validationError('internal', process.env.NODE_ENV === 'development' ? message : 'Internal error', requestId), { status: 500 });
  }
}
