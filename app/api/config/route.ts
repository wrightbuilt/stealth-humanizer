import { NextResponse } from 'next/server';
import { isByoEnabled } from '@/lib/server/resolve-provider';

export const dynamic = 'force-dynamic';

// Runtime deployment config for the client: `allowByo` toggles the full
// 35-provider + key-entry UI (operator eval) vs the locked two-provider demo.
export function GET() {
  return NextResponse.json({ allowByo: isByoEnabled() });
}
