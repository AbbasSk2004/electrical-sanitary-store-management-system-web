import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

import type { Locale } from './locale';

const directory = join(process.cwd(), 'translation-runtime');
const opposite = { en: 'ar', ar: 'en' } as const;
type TranslationInput = { from: Locale; text: string };

async function readPack(from: Locale) {
  const pair = from + opposite[from];
  const [model, shortlist, vocab] = await Promise.all(
    ['model', 'lex', 'vocab'].map(async (part) => {
      const bytes = await readFile(join(directory, pair + '.' + part));
      return bytes.buffer;
    }),
  );
  return { model, shortlist, vocab };
}

// A single blocking Bergamot service per thread. Only load the second direction
// on that thread when it helps with a long description.
class Translator {
  private worker = new Worker(join(directory, 'translator-worker.cjs'), { execArgv: [] });
  private stopped = new AbortController();
  private loaded = new Set<Locale>();
  private sequence = 0;

  constructor() {
    this.worker.on('error', () => this.close());
    this.worker.once('exit', () => this.close());
  }

  get closed() {
    return this.stopped.signal.aborted;
  }

  close() {
    if (this.closed) return;
    this.stopped.abort();
    void this.worker.terminate();
  }

  async translate({ from, text }: TranslationInput, deadline: AbortSignal) {
    const signal = AbortSignal.any([this.stopped.signal, deadline]);
    const call = async <T = void>(name: string, args: unknown[], transfer: ArrayBuffer[] = []) => {
      signal.throwIfAborted();
      const id = ++this.sequence;
      const reply = once(this.worker, 'message', { signal });
      this.worker.postMessage({ id, name, args }, transfer);
      const [message] = await reply;
      if (message.id !== id || message.error) throw new Error('Translation worker failed');
      return message.result as T;
    };

    const direction = { from, to: opposite[from] };
    if (!this.loaded.has(from)) {
      const [{ model, shortlist, vocab }] = await Promise.all([
        readPack(from),
        this.loaded.size ? undefined : call('initialize', [{}]),
      ]);
      await call(
        'loadTranslationModel',
        [direction, { model, shortlist, vocabs: [vocab] }],
        [model, shortlist, vocab],
      );
      this.loaded.add(from);
    } else if (!text) {
      return '';
    }

    // The first inference allocates the decoder. Do that on a fixed word when
    // warming up, before the admin needs to translate actual field text.
    const [result] = await call<{ target: { text: string } }[]>('translate', [
      {
        models: [direction],
        texts: [
          { text: text || (from === 'ar' ? 'متجر' : 'Store'), html: false, qualityScores: false },
        ],
      },
    ]);
    const translation = result.target.text.trim();
    if (!translation) throw new Error('Empty translation');
    return translation;
  }
}

// Serialize messages within each worker and bound the queue. A crash or a
// timeout discards that worker, leaving independent requests free to recover.
function createQueue() {
  let current: Translator | undefined;
  let idle: NodeJS.Timeout | undefined;
  let queue = Promise.resolve();
  let pending = 0;

  return async (input: TranslationInput, signal: AbortSignal) => {
    if (pending >= 5) throw new Error('Translation queue full');
    pending++;
    clearTimeout(idle);
    const job = queue.then(async () => {
      signal.throwIfAborted();
      if (!current || current.closed) current = new Translator();
      try {
        return await current.translate(input, signal);
      } catch (error) {
        current.close();
        throw error;
      }
    });
    queue = job.then(
      () => {},
      () => {},
    );
    try {
      return await job;
    } finally {
      if (--pending === 0) idle = setTimeout(() => current?.close(), 5 * 60_000).unref();
    }
  };
}

const workers = { ar: createQueue(), en: createQueue() };

// Prefer a sentence or paragraph boundary near the middle. Keep the original
// separator so independent paragraphs and line breaks survive reassembly.
function splitDescription(text: string) {
  if (text.length < 1500) return;
  const middle = text.length / 2;
  let best = middle / 2;
  let split: RegExpExecArray | undefined;
  for (const match of text.matchAll(/\s+/g)) {
    const boundary = match[0].includes('\n') || /[.!?؟]/.test(text[match.index - 1]);
    const score = Math.abs(match.index - middle) + (boundary ? 0 : middle / 4);
    if (score < best) {
      best = score;
      split = match;
    }
  }
  return split;
}

export async function translateOnServer(input: TranslationInput | null, signal: AbortSignal) {
  if (!input) {
    await Promise.all([
      workers.ar({ from: 'ar', text: '' }, signal),
      workers.en({ from: 'en', text: '' }, signal),
    ]);
    return null;
  }

  const { from, text } = input;
  const split = splitDescription(text);
  if (!split) return workers[from](input, signal);
  const [first, second] = await Promise.all([
    workers[from]({ from, text: text.slice(0, split.index) }, signal),
    workers[opposite[from]]({ from, text: text.slice(split.index + split[0].length) }, signal),
  ]);
  return first + split[0] + second;
}
