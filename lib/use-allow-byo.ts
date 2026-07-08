'use client';
import { useEffect, useState } from 'react';
import { BASE_PATH } from '@/lib/base-path';

// Reads the runtime deployment mode from /api/config. Locked (false) shows only
// the two homelab providers + no key entry; BYO (true) shows the full UI.
export function useAllowByo(): boolean {
  const [allowByo, setAllowByo] = useState(false);
  useEffect(() => {
    let active = true;
    fetch(`${BASE_PATH}/api/config`)
      .then(r => r.json())
      .then(d => { if (active) setAllowByo(!!d.allowByo); })
      .catch(() => { if (active) setAllowByo(false); });
    return () => { active = false; };
  }, []);
  return allowByo;
}
