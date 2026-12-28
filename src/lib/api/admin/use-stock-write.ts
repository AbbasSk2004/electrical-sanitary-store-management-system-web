'use client';

import { useRef } from 'react';

import { t } from '@/lib/i18n';
import { ApiError } from '../api';

export function stockWriteError(error: unknown) {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408) {
    return error.message;
  }
  return t("تعذّر تأكيد الحفظ. أعد المحاولة من هذا النموذج دون تغيير البيانات، أو تحقّق من السجلّ قبل البدء من جديد.");
}

/** A retry of an uncertain request reuses its key. A new payload or a new
 * confirmed operation gets a new key, even if the next sale looks identical. */
export function useStockWrite() {
  const pending = useRef<{ body: string; key: string } | null>(null);

  return async function submit<T extends object, R>(
    payload: T,
    send: (body: T, key: string) => Promise<R>,
  ): Promise<R> {
    const body = JSON.stringify(payload);
    if (!pending.current || pending.current.body !== body) {
      pending.current = { body, key: crypto.randomUUID() };
    }
    const request = pending.current;
    const result = await send(payload, request.key);
    // A truncated or empty response gives no confirmation of the write.
    if (result == null) throw new Error('Missing stock write response');
    if (pending.current === request) pending.current = null;
    return result;
  };
}
