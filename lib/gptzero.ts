import { detectAI } from './detector';

export interface GPTZeroResult {
  /** AI probability from 0 to 1 when source is GPTZero or local fallback. */
  score: number | null;
  verdict: string | null;
  sentences: unknown[];
  source: 'gptzero' | 'local-fallback';
  message?: string;
}

function localFallback(text: string, message: string): GPTZeroResult {
  const local = detectAI(text);
  return {
    score: Math.max(0, Math.min(1, (100 - local.score) / 100)),
    verdict: local.overallVerdict === 'ai' ? 'generated' : local.overallVerdict,
    sentences: local.sentences.map(sentence => ({
      text: sentence.text,
      generated_prob: Math.max(0, Math.min(1, (100 - sentence.score) / 100)),
      classification: sentence.classification,
      issues: sentence.issues,
    })),
    source: 'local-fallback',
    message,
  };
}

// Homelab deployment: the GPTZero API (api.gptzero.me) is an external service,
// so it is never called. The function keeps upstream's signature and always
// returns the in-process local detector result.
export async function detectWithGPTZero(text: string): Promise<GPTZeroResult> {
  return localFallback(text, 'External detectors are disabled on this deployment; using the local detector.');
}
