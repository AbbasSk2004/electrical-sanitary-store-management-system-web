/** The input owns an unmodified string, even while it contains only "10.". */
export function moneyPattern(scale: 2 | 4): RegExp {
  return new RegExp(`^0*\\d{1,${12 - scale}}(?:\\.\\d{1,${scale}})?$`);
}

export function validAmount(value: string, scale: 2 | 4, allowZero = false): boolean {
  return moneyPattern(scale).test(value.trim()) && (allowZero || /[1-9]/.test(value));
}

function lineCents(quantity: number, value: string, scale: 2 | 4): number {
  if (!Number.isSafeInteger(quantity) || quantity < 0 || !validAmount(value, scale, true)) return 0;
  const [whole, fraction = ''] = value.trim().split('.');
  const scaled = BigInt(whole + fraction.padEnd(4, '0')) * BigInt(quantity);
  return Number((scaled + BigInt(50)) / BigInt(100));
}

/** Display preview only. Round a whole line to cents, as the API does. */
export function previewLine(quantity: number, value: string, scale: 2 | 4): number {
  return lineCents(quantity, value, scale) / 100;
}

interface ReturnableLine {
  quantity: number;
  lineTotal: string;
  returnedQuantity: number;
  returnedAmount: string;
}

export function remainingUnits(item: ReturnableLine): number {
  return Math.max(0, item.quantity - item.returnedQuantity);
}

/** The original booked line caps the credit. Round cumulatively so the second
 * 0.335 unit of a three-unit purchase previews 0.33 after a 0.34 credit. */
export function previewReturn(
  rows: Array<{ item: ReturnableLine & ({ unitCost: string } | { unitPrice: string }); quantity: number }>,
): number {
  let cents = 0;
  for (const { item, quantity } of rows) {
    const cumulative = item.returnedQuantity + quantity;
    const booked = lineCents(1, item.lineTotal, 2);
    const target = cumulative >= item.quantity
      ? booked
      : 'unitCost' in item
        ? lineCents(cumulative, item.unitCost, 4)
        : lineCents(cumulative, item.unitPrice, 2);
    cents += Math.max(0, Math.min(target, booked) - lineCents(1, item.returnedAmount, 2));
  }
  return cents / 100;
}
