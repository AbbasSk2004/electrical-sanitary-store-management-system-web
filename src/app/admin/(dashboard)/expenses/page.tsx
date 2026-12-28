'use client';

import { validAmount } from '@/lib/decimal-input';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreVertical, Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';

import { ConfirmDialog, useConfirmAction } from '@/components/admin/confirm-dialog';
import {
  LoadingRows,
  PageHeader,
  QueryError,
  SearchInput,
  TableEmptyState,
} from '@/components/admin/screen';
import { useSettings } from '@/components/settings-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Alert, Skeleton } from '@/components/ui/feedback';
import { Field } from '@/components/ui/field';
import { Input, NativeSelect } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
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
import { invalidateReports } from '@/lib/api/admin/invalidate';
import { ApiError } from '@/lib/api/api';
import { useListDates } from '@/lib/use-list-dates';
import {
  dateInputToInstant,
  formatDate,
  formatMoney,
  formatNumber,
  todayInputValue,
  toDateInputValue,
} from '@/lib/format';
import type { Expense } from '@/types/api';
import { useTranslations } from '@/lib/i18n/client';

/**
 * Expenses.
 *
 * The simplest module in the system — a category, an amount, a description and a date —
 * and the one the profit report subtracts. Unlike purchases and sales, an expense **can**
 * be corrected or deleted: it has no effect on stock and no document was derived from it,
 * so a typo'd rent payment is a typo rather than a financial event.
 */
export default function ExpensesPage() {
  const { t } = useTranslations();
  const { currencySymbol } = useSettings();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [categoryId, setCategoryId] = React.useState('');
  const { from, to, setFrom, setTo, range } = useListDates('this_month');
  const [page, setPage] = React.useState(1);

  const [editing, setEditing] = React.useState<Expense | null>(null);
  const [isCreating, setIsCreating] = React.useState(false);
  const [categoryDialogOpen, setCategoryDialogOpen] = React.useState(false);
  const [pendingDelete, setPendingDelete] = React.useState<Expense | null>(null);
  const confirm = useConfirmAction();

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'expenses', 'categories'],
    queryFn: adminApi.expenses.categories,
    staleTime: 5 * 60_000,
  });

  const expensesQuery = useQuery({
    queryKey: ['admin', 'expenses', { search, categoryId, from, to, page }],
    queryFn: () =>
      adminApi.expenses.list({
        search: search || undefined,
        expenseCategoryId: categoryId || undefined,
        ...range,
        page,
        pageSize: 10,
      }),
  });

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'expenses'] });
    invalidateReports(queryClient);
  }

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.expenses.remove(id),
    onSuccess: () => {
      toast.success(t("تم حذف المصروف"));
      confirm.close();
      setPendingDelete(null);
      refresh();
    },
    onError: (error) => {
      confirm.setError(error instanceof ApiError ? error.message : t("تعذّر حذف المصروف."));
    },
  });

  const expenses = expensesQuery.data;
  const pageTotal = expenses?.items.reduce((total, row) => total + Number(row.amount), 0) ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("المصاريف")}
        description={t("تكاليف التشغيل — الإيجار، الفواتير، النقل. تُخصَم من الربح الإجمالي للحصول على الربح الصافي.")}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => setCategoryDialogOpen(true)}
              icon={<Receipt className="h-4 w-4" />}
            >{t("التصنيفات")}</Button>
            <Button
              icon={<Plus className="h-4 w-4" />}
              onClick={() => {
                setEditing(null);
                setIsCreating(true);
              }}
            >{t("إضافة مصروف")}</Button>
          </>
        }
      />

      <Card>
        <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 px-5 py-3">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder={t("ابحث في الوصف…")}
            className="w-full sm:max-w-xs"
          />

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-500">{t("التصنيف")}<NativeSelect
              value={categoryId}
              onChange={(event) => {
                setCategoryId(event.target.value);
                setPage(1);
              }}
              className="w-44"
            >
              <option value="">{t("كل التصنيفات")}</option>
              {categoriesQuery.data?.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </NativeSelect>
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-500">{t("من تاريخ")}<Input
              type="date"
              value={from}
              max={to}
              onChange={(event) => {
                setFrom(event.target.value);
                setPage(1);
              }}
              className="w-40"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-500">{t("إلى تاريخ")}<Input
              type="date"
              value={to}
              min={from}
              onChange={(event) => {
                setTo(event.target.value);
                setPage(1);
              }}
              className="w-40"
            />
          </label>
        </div>

        {expensesQuery.isError ? (
          <div className="p-5">
            <QueryError error={expensesQuery.error} onRetry={() => void expensesQuery.refetch()} />
          </div>
        ) : (
          <TableScroll>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>{t("التاريخ")}</TableHeaderCell>
                  <TableHeaderCell>{t("الوصف")}</TableHeaderCell>
                  <TableHeaderCell className="hidden md:table-cell">{t("التصنيف")}</TableHeaderCell>
                  <TableHeaderCell numeric>{t("المبلغ")}</TableHeaderCell>
                  <TableHeaderCell className="w-12">
                    <span className="sr-only">{t("إجراءات")}</span>
                  </TableHeaderCell>
                </TableRow>
              </TableHead>

              <TableBody>
                {expensesQuery.isPending ? (
                  <LoadingRows rows={8} columns={5} />
                ) : (expenses?.items.length ?? 0) === 0 ? (
                  <TableEmptyState
                    colSpan={5}
                    title={t("لا مصاريف في هذه الفترة")}
                    description={t("وسّع نطاق التاريخ، أو سجّل أول مصروف.")}
                    action={
                      <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setIsCreating(true)}>{t("إضافة مصروف")}</Button>
                    }
                  />
                ) : (
                  expenses?.items.map((expense) => (
                    <TableRow key={expense.id} interactive>
                      <TableCell>
                        <span className="text-sm text-slate-700">
                          {formatDate(expense.expenseDate)}
                        </span>
                      </TableCell>

                      <TableCell>
                        <span className="block max-w-[28rem] truncate text-sm font-medium text-slate-900">
                          {expense.description}
                        </span>
                      </TableCell>

                      <TableCell className="hidden md:table-cell">
                        <span className="text-sm text-slate-600">
                          {expense.expenseCategory?.name ?? '—'}
                        </span>
                      </TableCell>

                      <TableCell numeric>
                        <span className="text-sm font-medium tabular text-slate-900">
                          {formatMoney(expense.amount, currencySymbol)}
                        </span>
                      </TableCell>

                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("إجراءات {0}", [expense.description])}
                            >
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem onSelect={() => setEditing(expense)}>
                              <Pencil className="h-4 w-4" aria-hidden="true" />{t("تعديل")}</DropdownMenuItem>
                            <DropdownMenuItem
                              destructive
                              onSelect={() => {
                                setPendingDelete(expense);
                                confirm.request();
                              }}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />{t("حذف")}</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableScroll>
        )}

        {expenses && expenses.items.length > 0 ? (
          <CardContent className="flex items-center justify-between border-t border-slate-100 py-3">
            <span className="text-xs text-slate-500">
              {t('إجمالي هذه الصفحة ({0} من {1})', [
                formatNumber(expenses.items.length),
                formatNumber(expenses.meta.total),
              ])}
            </span>
            <span className="text-sm font-semibold tabular text-slate-900">
              {formatMoney(pageTotal.toFixed(2), currencySymbol)}
            </span>
          </CardContent>
        ) : null}

        {expenses ? (
          <Pagination meta={expenses.meta} onPageChange={setPage} isFetching={expensesQuery.isFetching} />
        ) : null}
      </Card>

      <ExpenseDialog
        key={editing?.id ?? (isCreating ? "new" : "closed")}
        open={isCreating || editing !== null}
        expense={editing}
        categories={categoriesQuery.data ?? []}
        onClose={() => {
          setIsCreating(false);
          setEditing(null);
        }}
        onSaved={refresh}
      />

      <ExpenseCategoriesDialog
        key={categoryDialogOpen ? 'open' : 'closed'}
        open={categoryDialogOpen}
        onClose={() => setCategoryDialogOpen(false)}
        onChanged={refresh}
      />

      <ConfirmDialog
        open={confirm.open}
        onOpenChange={(open) => {
          if (!open) {
            confirm.close();
            setPendingDelete(null);
          }
        }}
        title={pendingDelete ? t("حذف «{0}»؟", [pendingDelete.description]) : t("حذف المصروف؟")}
        description={t("يُزيل هذا المصروف من تقاريرك. على خلاف البيع أو الشراء، لا يؤثّر المصروف على المخزون، لذا حذفه آمن — لكن أرقام الربح للفترة ستتغيّر.")}
        confirmLabel={t("حذف المصروف")}
        isPending={deleteMutation.isPending}
        error={confirm.error}
        onConfirm={() => {
          if (pendingDelete) {
            deleteMutation.mutate(pendingDelete.id);
          }
        }}
      />
    </div>
  );
}

function ExpenseDialog({
  open,
  expense,
  categories,
  onClose,
  onSaved,
}: {
  open: boolean;
  expense: Expense | null;
  categories: Array<{ id: string; name: string }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslations();
  const { currencySymbol } = useSettings();
  const isEditing = Boolean(expense);

  const [categoryId, setCategoryId] = React.useState(expense?.expenseCategory?.id ?? categories[0]?.id ?? '');
  const [amount, setAmount] = React.useState(expense?.amount ?? '');
  const [descriptionAr, setDescriptionAr] = React.useState(expense?.descriptionAr ?? '');
  const [description, setDescription] = React.useState(expense?.descriptionEn ?? '');
  const [date, setDate] = React.useState(expense ? toDateInputValue(expense.expenseDate) : todayInputValue());
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  const mutation = useMutation({
    mutationFn: () => {
      const body = {
        expenseCategoryId: categoryId,
        amount: amount.trim(),
        descriptionAr: descriptionAr.trim(),
        description: description.trim(),
        expenseDate: dateInputToInstant(date, 'end'),
      };

      return isEditing
        ? adminApi.expenses.update(expense!.id, body)
        : adminApi.expenses.create(body);
    },
    onSuccess: () => {
      toast.success(isEditing ? t("تم حفظ المصروف") : t("تم تسجيل المصروف"));
      onSaved();
      onClose();
    },
    onError: (caught) => {
      if (caught instanceof ApiError && caught.fieldErrors) {
        setFieldErrors(caught.fieldErrors);
      }
      setError(caught instanceof ApiError ? caught.message : t("تعذّر حفظ المصروف."));
    },
  });

  return (
    <Dialog open={open} onOpenChange={(next) => (!next && !mutation.isPending ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEditing ? t("تعديل مصروف") : t("مصروف جديد")}</DialogTitle>
          <DialogDescription>{t("كل المصاريف تُدفع نقداً. سجّل سببها وتاريخها.")}</DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            if (!validAmount(amount, 2)) {
              setFieldErrors({ amount: [t('أدخل مبلغاً موجباً بخانتين عشريتين كحد أقصى.')] });
              return;
            }
            setFieldErrors({});
            mutation.mutate();
          }}
          className="space-y-4"
          noValidate
        >
          {error ? <Alert tone="error">{error}</Alert> : null}

          <Field
            label={t("المبلغ")}
            htmlFor="expense-amount"
            required
            error={fieldErrors.amount?.[0]}
            hint={t("ما دفعته.")}
          >
            <Input
              id="expense-amount"
              inputMode="decimal"
              prefix={currencySymbol}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              hasError={Boolean(fieldErrors.amount)}
              placeholder="450.00"
              autoFocus
            />
          </Field>

          <Field
            label={t("الوصف بالإنجليزية")}
            htmlFor="expense-description"
            required
            error={fieldErrors.description?.[0]}
          >
            <Input
              id="expense-description"
              lang="en"
              dir="ltr"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              hasError={Boolean(fieldErrors.description)}
              placeholder={t("إيجار المتجر — الشهر الحالي")}
            />
          </Field>

          <Field label={t("الوصف بالعربية")} htmlFor="expense-description-ar" error={fieldErrors.descriptionAr?.[0]}>
            <Input id="expense-description-ar" lang="ar" dir="rtl" value={descriptionAr} onChange={(event) => setDescriptionAr(event.target.value)} />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t("التصنيف")}
              htmlFor="expense-category"
              required
              error={fieldErrors.expenseCategoryId?.[0]}
              hint={t("أدر التصنيفات من الزر أعلاه.")}
            >
              <NativeSelect
                id="expense-category"
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                hasError={Boolean(fieldErrors.expenseCategoryId)}
              >
                <option value="">{t("اختر تصنيفاً")}</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>

            <Field label={t("التاريخ")} htmlFor="expense-date" required error={fieldErrors.expenseDate?.[0]}>
              <Input
                id="expense-date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </Field>
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>{t("إلغاء")}</Button>
            <Button type="submit" isLoading={mutation.isPending}>
              {isEditing ? t("حفظ التعديلات") : t("تسجيل المصروف")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Create and delete expense categories. Deleting is allowed only while unused. */
function ExpenseCategoriesDialog({
  open,
  onClose,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t, countLabel } = useTranslations();
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const [nameAr, setNameAr] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  function clearForm() {
    setEditingId(null);
    setName('');
    setNameAr('');
    setError(null);
  }

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'expenses', 'categories'],
    queryFn: adminApi.expenses.categories,
    enabled: open,
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), nameAr: nameAr.trim() };
      return editingId
        ? adminApi.expenses.updateCategory(editingId, body)
        : adminApi.expenses.createCategory(body);
    },
    onSuccess: () => {
      toast.success(editingId ? t("تم حفظ التصنيف") : t("تمت إضافة التصنيف"));
      clearForm();
      onChanged();
    },
    onError: (caught) => {
      setError(caught instanceof ApiError ? caught.message : t("تعذّر حفظ التصنيف."));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.expenses.removeCategory(id),
    onSuccess: () => {
      toast.success(t("تم حذف التصنيف"));
      setError(null);
      onChanged();
    },
    onError: (caught) => {
      setError(caught instanceof ApiError ? caught.message : t("تعذّر حذف التصنيف."));
    },
  });

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("تصنيفات المصاريف")}</DialogTitle>
          <DialogDescription>{t("الإيجار، الكهرباء، النقل — هذه تجمّع مصاريفك في التقرير.")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {error ? <Alert tone="error">{error}</Alert> : null}

          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim().length >= 2 && !saveMutation.isPending) saveMutation.mutate();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("الاسم بالإنجليزية")} htmlFor="expense-category-name" required>
                <Input
                  id="expense-category-name"
                  lang="en"
                  dir="ltr"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </Field>
              <Field label={t("الاسم بالعربية")} htmlFor="expense-category-name-ar">
                <Input
                  id="expense-category-name-ar"
                  lang="ar"
                  dir="rtl"
                  maxLength={100}
                  value={nameAr}
                  onChange={(event) => setNameAr(event.target.value)}
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              {editingId && (
                <Button type="button" variant="secondary" disabled={saveMutation.isPending} onClick={clearForm}>
                  {t("إلغاء")}
                </Button>
              )}
              <Button type="submit" disabled={name.trim().length < 2} isLoading={saveMutation.isPending}>
                {editingId ? t("حفظ التعديلات") : t("إضافة")}
              </Button>
            </div>
          </form>

          {categoriesQuery.isPending ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-9 w-full" />
              ))}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {categoriesQuery.data?.map((category) => (
                <li
                  key={category.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-slate-800">{category.name}</p>
                    <p className="text-xs text-slate-500">{countLabel('expenses', category.expenseCount)}</p>
                  </div>
                  <button
                    type="button"
                    disabled={saveMutation.isPending || deleteMutation.isPending}
                    aria-label={t("تعديل {0}", [category.name])}
                    className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                    onClick={() => {
                      setEditingId(category.id);
                      setName(category.nameEn);
                      setNameAr(category.nameAr ?? '');
                      setError(null);
                      document.getElementById('expense-category-name')?.focus();
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={category.expenseCount > 0 || deleteMutation.isPending || editingId === category.id}
                    onClick={() => deleteMutation.mutate(category.id)}
                    className="rounded p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label={t("حذف {0}", [category.name])}
                    title={
                      category.expenseCount > 0
                        ? t("هذا التصنيف مستخدم ولا يمكن حذفه")
                        : t("حذف التصنيف")
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>{t("تم")}</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
