'use client';

import { useSettings } from '@/components/settings-provider';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow, TableScroll } from '@/components/ui/table';
import { remainingUnits } from '@/lib/decimal-input';
import { formatMoney } from '@/lib/format';
import { useTranslations } from '@/lib/i18n/client';
import type { PurchaseDetail, SaleDetail } from '@/types/api';

/** Both dialogs show only the outstanding units of the original document. */
export function ReturnLines({
  items,
  quantities,
  onChange,
}: {
  items: PurchaseDetail['items'] | SaleDetail['items'];
  quantities: Record<string, string>;
  onChange: (id: string, quantity: string) => void;
}) {
  const { currencySymbol } = useSettings();
  const { t } = useTranslations();
  return (
    <TableScroll>
      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell>{t('المنتج')}</TableHeaderCell>
            <TableHeaderCell numeric>{t('المتاح للإرجاع')}</TableHeaderCell>
            <TableHeaderCell numeric className="w-28">{t('العائد')}</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item) => {
            const available = remainingUnits(item);
            const price = 'unitCost' in item
              ? formatMoney(item.unitCost, currencySymbol, { decimals: 4 })
              : formatMoney(item.unitPrice, currencySymbol);
            return (
              <TableRow key={item.id}>
                <TableCell>
                  <p className="text-sm font-medium text-slate-900">{item.productName}</p>
                  <p className="text-xs text-slate-500">{price} {t('للوحدة').trim()}</p>
                </TableCell>
                <TableCell numeric>
                  <span className="text-sm tabular text-slate-700">{available}</span>
                </TableCell>
                <TableCell numeric>
                  <Input
                    inputMode="numeric"
                    value={quantities[item.id] ?? ''}
                    disabled={available === 0}
                    placeholder="0"
                    aria-label={t('الكمية العائدة لـ {0}', [item.productName])}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (/^\d*$/.test(value)) {
                        onChange(item.id, value === '' ? '' : String(Math.min(Number(value), available)));
                      }
                    }}
                    className="ms-auto w-20 text-end"
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableScroll>
  );
}
