'use client';

import { previewLine, validAmount } from '@/lib/decimal-input';

import { stockWriteError, useStockWrite } from '@/lib/api/admin/use-stock-write';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, Search, Trash2, Truck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/admin/screen';
import { useSettings } from '@/components/settings-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Field } from '@/components/ui/field';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableScroll,
} from '@/components/ui/table';
import { adminApi } from '@/lib/api/admin';
import { invalidateStock } from '@/lib/api/admin/invalidate';
import { dateInputToInstant, formatMoney, formatNumber, todayInputValue } from '@/lib/format';
import type { ProductOption } from '@/types/api';
import { useTranslations } from '@/lib/i18n/client';

/**
 * Record a purchase.
 *
 * ## The one number that matters here
 *
 * A purchase does two things: it increases stock, and it **recalculates the weighted
 * average cost** of the product. That second effect is why the screen shows the effect
 * of each line's unit cost before saving — the cost entered here becomes the basis for
 * the COGS of every future sale of that product, and a typo would quietly distort the
 * margin of everything sold afterwards.
 *
 * ## Totals are the server's job
 *
 * The running total below each line is an estimate for the owner's benefit. The request
 * carries quantities and unit costs; the API computes the line totals, the document
 * total and the new average cost inside one transaction and returns what it did.
 */
interface PurchaseLine {
  key: string;
  productId: string;
  name: string;
  sku: string | null;
  unit: string;
  currentStock: number;
  currentCost: string;
  quantity: string;
  unitCost: string;
}

export default function NewPurchasePage() {
  const { t } = useTranslations();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { currencySymbol } = useSettings();

  const [supplierId, setSupplierId] = React.useState('');
  const [purchaseDate, setPurchaseDate] = React.useState(todayInputValue());
  const [notes, setNotes] = React.useState('');
  const [productSearch, setProductSearch] = React.useState('');
  const [lines, setLines] = React.useState<PurchaseLine[]>([]);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const suppliersQuery = useQuery({
    queryKey: ['admin', 'suppliers', 'options'],
    queryFn: adminApi.suppliers.options,
  });

  const productsQuery = useQuery({
    queryKey: ['admin', 'products', 'options', productSearch, true],
    queryFn: () => adminApi.products.options(productSearch || undefined, true),
    placeholderData: (previous) => previous,
  });

  function addLine(product: ProductOption) {
    if (lines.some((line) => line.productId === product.id)) {
      return;
    }

    setLines((current) => [
      ...current,
      {
        key: `${product.id}-${Date.now()}`,
        productId: product.id,
        name: product.name,
        sku: product.sku,
        unit: product.unit,
        currentStock: product.stockQuantity,
        currentCost: product.costPrice,
        quantity: '1',
        // Pre-filled with what the product cost last time — the most likely value and
        // a strong hint that it is editable.
        unitCost: product.costPrice,
      },
    ]);

    setProductSearch('');
  }

  function updateLine(key: string, patch: Partial<PurchaseLine>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  const estimatedLines = lines.map((line) => {
    const quantity = Number(line.quantity) || 0;
    const unitCost = Number(line.unitCost) || 0;

    // Display-only preview of the weighted average the server will compute.
    const existingQuantity = line.currentStock;
    const existingCost = Number(line.currentCost) || 0;
    const newQuantity = existingQuantity + quantity;
    const projectedCost =
      newQuantity <= 0
        ? unitCost
        : existingQuantity <= 0
          ? unitCost
          : (existingCost * existingQuantity + unitCost * quantity) / newQuantity;

    return {
      ...line,
      quantity,
      quantityText: line.quantity,
      total: previewLine(quantity, line.unitCost, 4),
      projectedCost,
    };
  });

  const estimatedTotal = estimatedLines.reduce((sum, line) => sum + line.total, 0);

  const canSubmit =
    Boolean(supplierId) &&
    lines.length > 0 &&
    Boolean(purchaseDate) &&
    estimatedLines.every((line) => Number.isSafeInteger(line.quantity) && line.quantity > 0 && validAmount(line.unitCost, 4, true));

  const submitStock = useStockWrite();
  const purchaseMutation = useMutation({
    mutationFn: () =>
      submitStock({
        supplierId,
        purchaseDate: dateInputToInstant(purchaseDate, 'end'),
        notes: notes.trim() || undefined,
        items: estimatedLines.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          unitCost: line.unitCost.trim(),
        })),
      }, (body, key) => adminApi.purchases.create(body, key)),
    onSuccess: (result) => {
      toast.success(
        t("تم تسجيل عملية الشراء — {0}", [formatMoney(result.purchase.totalAmount, currencySymbol)]),
      );

      void queryClient.invalidateQueries({ queryKey: ['admin', 'purchases'] });
      invalidateStock(queryClient);

      router.push(`/admin/purchases/${result.purchase.id}`);
    },
    onError: (error) => {
      setSubmitError(stockWriteError(error));
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("تسجيل عملية شراء")}
        description={t("بضاعة داخلة من مورّد. يُعاد حساب متوسط التكلفة المرجّح عند الحفظ.")}
        actions={
          <Button variant="secondary" onClick={() => router.push('/admin/purchases')}>{t("إلغاء")}</Button>
        }
      />

      {submitError ? <Alert tone="error">{submitError}</Alert> : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("إضافة منتجات")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={productSearch}
                onChange={(event) => setProductSearch(event.target.value)}
                placeholder={t("ابحث بالاسم أو الرمز أو العلامة…")}
                aria-label={t("ابحث عن منتجات لإضافتها")}
                className="h-11 w-full rounded-lg border border-slate-300 bg-white ps-9 pe-3 text-base text-slate-900 shadow-sm placeholder:text-slate-400 hover:border-slate-400 focus-visible:border-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/20 sm:h-10 sm:text-sm"
              />
            </div>

            {productsQuery.isPending ? (
              <p className="py-6 text-center text-sm text-slate-500">{t("جارٍ تحميل المنتجات…")}</p>
            ) : (productsQuery.data?.length ?? 0) === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">{t("لا منتجات مطابقة.")}</p>
            ) : (
              <ul className="max-h-[26rem] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {productsQuery.data?.map((product) => {
                  const alreadyAdded = lines.some((line) => line.productId === product.id);

                  return (
                    <li key={product.id}>
                      <button
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() => addLine(product)}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-start transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-800">
                            {product.name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {product.sku ?? t("بدون رمز")} · {formatNumber(product.stockQuantity)}{' '}
                            {product.unit}{t("في المخزون")}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-xs tabular text-slate-500">{t("التكلفة")}{formatMoney(product.costPrice, currencySymbol, { decimals: 4 })}
                          </span>
                          <Plus className="h-4 w-4 text-slate-400" aria-hidden="true" />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5 lg:col-span-3">
          <Card>
            <CardHeader>
              <CardTitle>
                <span className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-slate-400" aria-hidden="true" />{t("بنود الشراء")}{lines.length > 0 ? (
                    <span className="text-sm font-normal text-slate-500">({lines.length})</span>
                  ) : null}
                </span>
              </CardTitle>
            </CardHeader>

            {lines.length === 0 ? (
              <EmptyState
                title={t("لم تُضف أي منتج بعد")}
                description={t("ابحث على الجانب وأضف ما سلّمه المورّد.")}
                className="py-10"
              />
            ) : (
              <TableScroll>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>{t("المنتج")}</TableHeaderCell>
                      <TableHeaderCell numeric className="w-24">{t("الكمية")}</TableHeaderCell>
                      <TableHeaderCell numeric className="w-32">{t("تكلفة الوحدة")}</TableHeaderCell>
                      <TableHeaderCell numeric className="hidden sm:table-cell w-24">{t("الإجمالي")}</TableHeaderCell>
                      <TableHeaderCell className="w-10">
                        <span className="sr-only">{t("إزالة")}</span>
                      </TableHeaderCell>
                    </TableRow>
                  </TableHead>

                  <TableBody>
                    {estimatedLines.map((line) => (
                      <TableRow key={line.key}>
                        <TableCell>
                          <p className="truncate text-sm font-medium text-slate-900">{line.name}</p>
                          <p className="text-xs text-slate-500">
                            {formatNumber(line.currentStock)} {line.unit}{t("متوفرة الآن")}</p>
                          <p className="mt-1 text-xs text-slate-500">{t("متوسط التكلفة بعد هذه العملية:")}{' '}
                            <span className="font-medium tabular text-slate-700">
                              {formatMoney(line.projectedCost, currencySymbol, { decimals: 4 })}
                            </span>
                          </p>
                        </TableCell>

                        <TableCell numeric>
                          <Input
                            inputMode="numeric"
                            value={line.quantityText}
                            aria-label={t("الكمية لـ {0}", [line.name])}
                            onChange={(event) =>
                              updateLine(line.key, {
                                quantity: event.target.value.replace(/[^\d]/g, ''),
                              })
                            }
                            className="ms-auto w-20 text-end"
                          />
                        </TableCell>

                        <TableCell numeric>
                          <Input
                            inputMode="decimal"
                            value={line.unitCost}
                            aria-invalid={!validAmount(line.unitCost, 4, true)}
                            aria-label={t("تكلفة الوحدة لـ {0}", [line.name])}
                            onChange={(event) => updateLine(line.key, { unitCost: event.target.value })}
                            className="ms-auto w-28 text-end"
                          />
                        </TableCell>

                        <TableCell numeric className="hidden sm:table-cell">
                          <span className="text-sm font-medium tabular text-slate-900">
                            {formatMoney(line.total, currencySymbol)}
                          </span>
                        </TableCell>

                        <TableCell>
                          <button
                            type="button"
                            onClick={() =>
                              setLines((current) => current.filter((row) => row.key !== line.key))
                            }
                            className="rounded p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                            aria-label={t("إزالة {0}", [line.name])}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableScroll>
            )}

            {lines.length > 0 ? (
              <CardContent className="border-t border-slate-100">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-slate-600">{t("الإجمالي التقديري")}{' '}
                    <span className="text-xs text-slate-400">{t("(يُعتمد عند الحفظ)")}</span>
                  </span>
                  <span className="text-2xl font-semibold tabular text-slate-900">
                    {formatMoney(estimatedTotal, currencySymbol)}
                  </span>
                </div>
              </CardContent>
            ) : null}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("التفاصيل")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("المورّد")} htmlFor="purchase-supplier" required>
                  <NativeSelect
                    id="purchase-supplier"
                    value={supplierId}
                    onChange={(event) => setSupplierId(event.target.value)}
                  >
                    <option value="">
                      {suppliersQuery.isPending ? t("جارٍ التحميل…") : t("اختر مورّداً")}
                    </option>
                    {suppliersQuery.data?.map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.name}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>

                <Field label={t("تاريخ الشراء")} htmlFor="purchase-date">
                  <Input
                    id="purchase-date"
                    type="date"
                    value={purchaseDate}
                    max={todayInputValue()}
                    onChange={(event) => setPurchaseDate(event.target.value)}
                  />
                </Field>
              </div>

              <Field
                label={t("ملاحظة")}
                htmlFor="purchase-notes"
                hint={t("اختياري. رقم الفاتورة، من سلّمها، أي شيء يستحق التذكّر.")}
              >
                <Textarea
                  id="purchase-notes"
                  rows={2}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder={t("تعزيز مخزون شهري — كهربائيات. دُفع نقداً عند التسليم.")}
                />
              </Field>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">{t("الدفع نقداً. يُسجَّل هذا البضاعة، لا جدول دفعات.")}</p>

            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => router.push('/admin/purchases')}>{t("إلغاء")}</Button>
              <Button
                isLoading={purchaseMutation.isPending}
                disabled={!canSubmit}
                onClick={() => {
                  setSubmitError(null);
                  purchaseMutation.mutate();
                }}
                icon={<Check className="h-4 w-4" />}
              >{t("تسجيل عملية الشراء")}</Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
