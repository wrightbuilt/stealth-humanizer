/**
 * Rudra's Free Usage Model / human-corpus VPS engines / Rudra detector:
 * DISABLED in this homelab fork.
 *
 * Upstream proxies these to the maintainer's Oracle VPS through a rotating
 * Cloudflare tunnel discovered from a public gist. This deployment must not
 * send text anywhere except the in-cluster LiteLLM proxy, so the module keeps
 * upstream's exported API (so upstream call sites merge cleanly) but never
 * performs a network call: both "configured" checks are false and every
 * operation throws. The API routes additionally reject the 'rudra-free'
 * provider up front (lib/server/resolve-provider.ts).
 */

const DISABLED = "Rudra's Free Usage Model is disabled on this deployment.";

export function isRudraHumanizerConfigured(): boolean {
  return false;
}

export function isRudraDetectorConfigured(): boolean {
  return false;
}

export interface RudraHumanizeResult {
  text: string;
  model: string;
  elapsedMs: number;
}

export async function humanizeWithRudra(_text: string, _engine?: string, _style?: string): Promise<RudraHumanizeResult> {
  throw new Error(DISABLED);
}

export interface RudraGrammarResult {
  corrected: string;
  model: string;
  elapsedMs: number;
}

export async function grammarCheckWithRudra(_text: string): Promise<RudraGrammarResult> {
  throw new Error(DISABLED);
}

export interface RudraDetectResult {
  label: 'human' | 'ai';
  aiProbability: number;     // 0..1
  humanProbability: number;  // 0..1
  model: string;
  elapsedMs: number;
  source: 'rudra';
}

export async function detectWithRudra(_text: string): Promise<RudraDetectResult> {
  throw new Error(DISABLED);
}
