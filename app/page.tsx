import HomePage from '@/components/HomePage';
import { isAcademicEnabled } from '@/lib/server/resolve-provider';

// Homelab: rendered per request so the runtime env decides whether Stealth Pro
// Academic is offered. Only this boolean reaches the browser, never the key.
export const dynamic = 'force-dynamic';

export default function Page() {
  return <HomePage academicEnabled={isAcademicEnabled()} />;
}
