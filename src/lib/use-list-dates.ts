'use client';

import { useState } from 'react';

import { resolvePreset } from './dates';
import { dateInputToInstant, todayInputValue, toDateInputValue } from './format';

/** Keep date inputs on the browser's calendar, including around UTC midnight.
 * Clearing either bound removes that filter from the request. */
export function useListDates(preset: 'last30' | 'this_month') {
  const [from, setFrom] = useState(() => toDateInputValue(resolvePreset(preset).from));
  const [to, setTo] = useState(todayInputValue);
  const range = {
    from: from ? dateInputToInstant(from, 'start') : undefined,
    to: to ? dateInputToInstant(to, 'end') : undefined,
  };

  return { from, to, setFrom, setTo, range };
}
