import { NextResponse } from 'next/server';

// Liveness/readiness probe target for k8s. No external dependencies — the app
// degrades gracefully if LiteLLM is briefly unavailable, so readiness == "process up".
export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({ status: 'ok' });
}
