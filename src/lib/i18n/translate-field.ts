import { ApiError, request } from '@/lib/api/api';

import { catalogueTranslation } from './catalogue-terms';
import type { Locale } from './locale';

// Leave time for the editor to re-render within two seconds of the click.
const deadlineMs = 1_950;
let nextWarmup = 0;

function post(body: { warmup: true } | { from: Locale; text: string }, signal: AbortSignal) {
  return request<{ text: string | null }>('/api/translate', {
    method: 'POST',
    authenticated: true,
    body,
    signal,
  });
}

/** All fields in an editor share one best-effort, text-free warm-up. */
export function warmTranslator() {
  if (Date.now() < nextWarmup) return;
  nextWarmup = Date.now() + 4 * 60_000;
  void post({ warmup: true }, AbortSignal.timeout(5_000)).catch(() => {
    nextWarmup = 0;
  });
}

export class TranslationTimeout extends Error {}

export async function translateField(from: Locale, value: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const deadline = performance.now() + deadlineMs;
  const text = value.trim();
  const term = catalogueTranslation(from, text);
  if (term) return term;

  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = window.setTimeout(abort, deadline - performance.now());
  try {
    const result = await post({ from, text }, controller.signal);
    if (performance.now() >= deadline) throw new TranslationTimeout();
    const translated = result?.text?.trim();
    if (!translated) throw new Error('Empty translation');
    return translated;
  } catch (error) {
    signal.throwIfAborted();
    if (controller.signal.aborted || (error instanceof ApiError && error.status === 504)) {
      throw new TranslationTimeout();
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
