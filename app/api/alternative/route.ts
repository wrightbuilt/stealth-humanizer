import { NextRequest, NextResponse } from 'next/server';
import { generateAlternatives } from '@/lib/server/providers-runtime';
import { resolveProvider } from '@/lib/server/resolve-provider';
import { getSystemPrompt } from '@/lib/prompts';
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
    const { original, current, style } = body;
    // Homelab deployment: LiteLLM slots only, server-held key (body apiKey ignored).
    const resolved = resolveProvider(body.model);
    if (!resolved.ok) return NextResponse.json({ success: false, error: resolved.error }, { status: resolved.status });
    const { model, apiKey } = resolved;
    if (!original) return NextResponse.json({ success: false, error: 'Missing fields' }, { status: 400 });

    const systemPrompt = getSystemPrompt(style);
    const alternatives = await generateAlternatives(model, apiKey, original, current, systemPrompt, 3);
    return NextResponse.json({ success: true, alternatives });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal error';
    const isActionable = /timeout|timed out|unreachable|502|503|504|400|401|403|404|429|API error|quota|rate limit|unauthorized|forbidden|invalid api key/i.test(message);
    return NextResponse.json({ success: false, error: isActionable ? message : 'Internal error' }, { status: 500 });
  }
}
