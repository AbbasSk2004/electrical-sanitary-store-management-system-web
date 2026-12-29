'use client';

import { Languages, LoaderCircle } from 'lucide-react';
import * as React from 'react';

import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { ApiError } from '@/lib/api/api';
import type { Translator } from '@/lib/i18n';
import { useTranslations } from '@/lib/i18n/client';
import type { Locale } from '@/lib/i18n/locale';
import { translateField, TranslationTimeout, warmTranslator } from '@/lib/i18n/translate-field';

type TextField = {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  ref?: React.RefCallback<HTMLInputElement | HTMLTextAreaElement>;
};

type Props = {
  id: string;
  arId?: string;
  label: string;
  en: TextField;
  ar: TextField;
  maxLength: number;
  rows?: number;
  hint?: string;
  error?: string;
  autoFocus?: boolean;
  suggestions?: Record<Locale, string[]>;
};

/** Same error shape as the API, with one message per pair. */
export function translationErrors<Key extends string>(
  t: Translator,
  values: Record<Key | `${Key}Ar`, string>,
  fields: readonly Key[],
  minLength: 1 | 2 = 1,
) {
  const errors: Record<string, string[]> = {};
  for (const key of fields) {
    const filled = [values[key].trim(), values[`${key}Ar`].trim()].filter(Boolean);
    if (!filled.length) errors[key] = [t('أدخل نصاً بالعربية أو الإنجليزية.')];
    else if (filled.some((text) => text.length < minLength)) {
      errors[key] = [t('أدخل حرفين على الأقل في كل حقل مستخدم.')];
    }
  }
  return errors;
}

export function BilingualField({
  id,
  arId = `${id}Ar`,
  label,
  en,
  ar,
  maxLength,
  hint,
  rows,
  error,
  autoFocus,
  suggestions,
}: Props) {
  const { locale, t } = useTranslations();
  const [pending, setPending] = React.useState<{
    from: Locale;
    controller: AbortController;
  } | null>(null);
  const [preview, setPreview] = React.useState<{ to: Locale; text: string } | null>(null);
  const [failure, setFailure] = React.useState('');
  const fields = { en, ar };
  const ids = { en: id, ar: arId };
  const languages: Locale[] = locale === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  // Older records can contain the same untranslated text on both sides.
  // Offer the direction matching that text, independent of the interface language.
  const duplicate = en.value.trim() === ar.value.trim() ? en.value : '';
  const source = /\p{Script=Arabic}/u.test(duplicate)
    ? 'ar'
    : /\p{Script=Latin}/u.test(duplicate)
      ? 'en'
      : null;

  React.useEffect(warmTranslator, []);

  // Closing a dialog or editing either value invalidates an unfinished translation.
  React.useEffect(() => () => pending?.controller.abort(), [pending]);

  function edit(language: Locale, value: string) {
    pending?.controller.abort();
    setPending(null);
    setPreview(null);
    setFailure('');
    fields[language].onChange(value);
  }

  async function translate(from: Locale, to: Locale) {
    const controller = new AbortController();
    setPending({ from, controller });
    setFailure('');
    try {
      const value = fields[from].value.trim();
      const index =
        suggestions?.[from].findIndex((item) => item.toLowerCase() === value.toLowerCase()) ?? -1;
      const text =
        suggestions?.[to][index] ?? (await translateField(from, value, controller.signal));
      if (controller.signal.aborted) return;
      if (text.length > maxLength) {
        setFailure(t('الترجمة أطول من {0} حرفاً. اختصر النص وحاول مجدداً.', [maxLength]));
      } else if (fields[to].value.trim()) {
        setPreview({ to, text });
      } else {
        edit(to, text);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof TranslationTimeout) {
        setFailure(t('لم تكتمل الترجمة خلال ثانيتين. حاول مجدداً أو اختصر النص.'));
      } else if (error instanceof ApiError && (error.isUnauthorized || error.isForbidden)) {
        setFailure(t('يرجى تسجيل الدخول من جديد للمتابعة.'));
      } else {
        setFailure(t('تعذّرت الترجمة. حاول مجدداً أو اكتب الترجمة يدوياً.'));
      }
    } finally {
      if (!controller.signal.aborted) setPending(null);
    }
  }

  return (
    <fieldset className="@container min-w-0" aria-busy={Boolean(pending)}>
      <legend className="text-sm font-medium text-slate-800">
        {label}
        <span className="ms-0.5 text-rose-600" aria-hidden="true">
          *
        </span>
        <span className="ms-2 text-xs font-normal text-slate-500">{t('لغة واحدة على الأقل')}</span>
      </legend>
      {hint && <p className="mt-1 text-xs leading-relaxed text-slate-500">{hint}</p>}
      <div className="mt-1 grid gap-x-4 gap-y-2 @sm:grid-cols-2">
        {languages.map((from) => {
          const to = from === 'en' ? 'ar' : 'en';
          const { value, onBlur, ref } = fields[from];
          const input = {
            id: ids[from],
            name: ids[from],
            dir: from === 'ar' ? 'rtl' : 'ltr',
            lang: from,
            value,
            ref,
            onBlur,
            autoFocus: autoFocus && from === locale,
            maxLength,
            hasError: Boolean(error),
            'aria-describedby': error || failure ? `${id}-error` : undefined,
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              edit(from, event.target.value),
          };
          return (
            <div key={from} className="min-w-0">
              <div className="mb-1 flex min-h-8 items-center justify-between gap-1">
                <label htmlFor={input.id} className="text-xs font-medium text-slate-600">
                  <span className="sr-only">{label} </span>
                  {from === 'ar' ? t('العربية') : t('الإنجليزية')}
                </label>
                {value.trim() && (!source || from === source) && (
                  <button
                    type="button"
                    aria-controls={ids[to]}
                    aria-label={
                      to === 'ar'
                        ? t('ترجمة {0} إلى العربية', [label])
                        : t('ترجمة {0} إلى الإنجليزية', [label])
                    }
                    disabled={Boolean(pending || preview)}
                    onClick={() => void translate(from, to)}
                    className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-brand-700 transition-colors hover:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-60"
                  >
                    {pending?.from === from ? (
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Languages className="size-3.5" aria-hidden="true" />
                    )}
                    {pending?.from === from
                      ? t('جارٍ الترجمة…')
                      : to === 'ar'
                        ? t('ترجمة إلى العربية')
                        : t('ترجمة إلى الإنجليزية')}
                  </button>
                )}
              </div>
              {rows ? (
                <Textarea {...input} rows={rows} />
              ) : (
                <Input {...input} list={suggestions ? `${input.id}-suggestions` : undefined} />
              )}
              {suggestions && (
                <datalist id={`${input.id}-suggestions`}>
                  {suggestions[from].map((unit) => (
                    <option key={unit} value={unit} />
                  ))}
                </datalist>
              )}
            </div>
          );
        })}
      </div>
      <p
        id={`${id}-error`}
        role="alert"
        className="mt-1.5 text-xs font-medium text-rose-600 empty:hidden"
      >
        {failure || error}
      </p>
      {preview && (
        <div
          role="group"
          aria-labelledby={`${id}-replace`}
          className="mt-2 rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm"
        >
          <div role="status">
            <p id={`${id}-replace`} className="font-medium text-slate-900">
              {preview.to === 'ar' ? t('استبدال النص العربي؟') : t('استبدال النص الإنجليزي؟')}
            </p>
            <p
              lang={preview.to}
              dir="auto"
              className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words"
            >
              {preview.text}
            </p>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="brand"
              onClick={() => edit(preview.to, preview.text)}
            >
              {t('استخدام الترجمة')}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setPreview(null)}>
              {t('إلغاء')}
            </Button>
          </div>
        </div>
      )}
    </fieldset>
  );
}
