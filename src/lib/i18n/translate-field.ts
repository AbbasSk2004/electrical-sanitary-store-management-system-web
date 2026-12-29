import type { Locale } from './locale';

type Translator = {
  translate(input: {
    from: Locale;
    to: Locale;
    text: string;
  }): Promise<{ target: { text: string } }>;
  delete(): Promise<void>;
};

// The module, worker and language packs load only after a Translate click.
// Only static assets are fetched. The text goes to the local worker.
async function createTranslator(): Promise<Translator> {
  if (!window.Worker || !window.WebAssembly) throw new Error('Translation is unavailable');
  const url = '/translation/translator.js';
  const { BatchTranslator } = (await import(/* webpackIgnore: true */ url)) as {
    BatchTranslator: new (options: { workers: number; registryUrl: string }) => Translator;
  };
  return new BatchTranslator({ workers: 1, registryUrl: '/translation/models.json' });
}

let engine: Promise<Translator> | undefined;
let active = 0;
let idleTimer: number | undefined;

function dispose() {
  void engine?.then((translator) => translator.delete()).catch(() => {});
  engine = undefined;
}

/** A single worker queues simultaneous requests from different fields. */
export async function translateField(from: Locale, text: string): Promise<string> {
  window.clearTimeout(idleTimer);
  active++;
  let deadline: number | undefined;
  try {
    engine ??= createTranslator();
    const result = await Promise.race([
      engine.then((translator) =>
        translator.translate({ from, to: from === 'en' ? 'ar' : 'en', text: text.trim() }),
      ),
      new Promise<never>((_, reject) => {
        deadline = window.setTimeout(() => reject(new Error('Translation timed out')), 75_000);
      }),
    ]);
    const translated = result.target.text.trim();
    if (!translated) throw new Error('Empty translation');
    return translated;
  } catch (error) {
    if (active === 1) dispose();
    throw error;
  } finally {
    window.clearTimeout(deadline);
    if (--active === 0) idleTimer = window.setTimeout(dispose, 5 * 60_000);
  }
}
