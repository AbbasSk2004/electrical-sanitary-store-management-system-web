'use client';

import Image from 'next/image';
import { moneyPattern } from '@/lib/decimal-input';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, RefreshCw, Star, Trash2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';

import { ConfirmDialog, useConfirmAction } from '@/components/admin/confirm-dialog';
import { PageHeader } from '@/components/admin/screen';
import { ProductImage as ProductImageThumb } from '@/components/public/product-image';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Alert, Skeleton } from '@/components/ui/feedback';
import { Field, FormErrorSummary } from '@/components/ui/field';
import { Checkbox, Input, NativeSelect, Textarea } from '@/components/ui/input';
import { useSettings } from '@/components/settings-provider';
import { adminApi } from '@/lib/api/admin';
import { invalidateStock } from '@/lib/api/admin/invalidate';
import { ApiError } from '@/lib/api/api';
import { formatMoney } from '@/lib/format';
import {
  EMPTY_STAGED_IMAGE,
  hasStagedImage,
  StagedImage,
  uploadAndAttach,
} from '@/lib/image-staging';
import { useObjectUrl } from '@/lib/use-object-url';
import { useTranslations } from '@/lib/i18n/client';
import type { Translator } from '@/lib/i18n';
import type { CategoryOption, ProductDetail, ProductImage } from '@/types/api';

/**
 * Create and edit a product.
 *
 * ## Why the validation is duplicated here
 *
 * The server validates authoritatively — this cannot be turned off and is not the
 * security boundary. But a form that only finds out a price is malformed after a round
 * trip makes the owner wait, lose their place and re-read an error. The Zod schema
 * below mirrors the server's rules so the same problem is caught as it is typed, and
 * anything the client misses is still refused server-side.
 *
 * ## Why money is handled as strings
 *
 * Every amount is a `string` from the first keystroke to the request body. `1.1 + 2.2`
 * is a fine thing for a browser to compute and a terrible thing for a price to be. The
 * inputs accept a decimal string, the schema checks its shape, and the server does the
 * arithmetic.
 *
 * ## The form is grouped, not one long column
 *
 * Basics, then pricing, then stock, then presentation. A single intimidating list of
 * twelve fields is how a form gets abandoned halfway; four labelled sections of three
 * fields each is the same content, arranged so it can be filled in without reading
 * twice.
 *
 * ## There is exactly one action area
 *
 * The Save/Cancel pair lives in the `PageHeader`, which is where every other admin
 * screen puts its primary action. Nothing repeats it at the foot of the form: two
 * submit buttons on one page is two places for a double submission and two places to
 * keep in step when a label changes.
 *
 * ## A new product's image is chosen here but uploaded on save
 *
 * The owner can pick a file, or paste a URL, while creating the product — but nothing
 * is sent to the image host until the product itself has been created. Selecting a file
 * only stages it, so abandoning the form costs nothing: no orphaned asset in
 * Cloudinary, and no half-finished product. See `onSubmit` below for what happens when
 * the product saves but the image does not.
 */


/**
 * Counts are validated as digit strings rather than `z.coerce.number()`.
 *
 * `z.coerce.number()` gives the schema an *input* type of `unknown` in Zod 4, which
 * makes the whole resolver incompatible with React Hook Form's typing. Text inputs
 * produce strings anyway, so validating the string and converting once at submit is
 * both simpler and honest about what the field actually holds.
 */
const integerPattern = /^\d+$/;

/**
 * Built per render, not at module load: every message goes through `t()`, which
 * reads the active locale. A module-level schema would freeze its messages in
 * whatever language the module happened to be imported in.
 */
function buildProductFormSchema(t: Translator) {
  return z.object({
    name: z
      .string()
      .trim()
      .min(1, t('المنتج بحاجة إلى اسم'))
      .max(200, t('اجعل الاسم أقل من 200 حرف')),

    categoryId: z.string().min(1, t('اختر تصنيفاً')),

    sku: z
      .string()
      .trim()
      .max(60, t('اجعل الرمز أقل من 60 حرفاً'))
      .optional(),

    brand: z.string().trim().max(100, t('اجعل العلامة التجارية أقل من 100 حرف')).optional(),

    nameAr: z.string().trim().max(200),
    unitAr: z.string().trim().max(20),
    descriptionAr: z.string().trim().max(4000),
    unit: z.string().trim().min(1, t('حدّد وحدة، مثل: قطعة أو متر')).max(20),

    description: z.string().trim().max(4000, t('اجعل الوصف أقل من 4000 حرف')).optional(),

    // The cost basis keeps four decimals, matching the column and the server.
    costPrice: z
      .string()
      .trim()
      .regex(moneyPattern(4), t('استخدم رقماً بأربع خانات عشرية كحد أقصى، مثل 4.2500')),

    sellingPrice: z
      .string()
      .trim()
      .regex(moneyPattern(2), t('استخدم رقماً بخانتين عشريتين كحد أقصى، مثل 7.50'))
      .refine((value) => Number(value) > 0, t('يجب أن يكون سعر البيع أكبر من صفر')),

    minimumStock: z.string().trim().regex(integerPattern, t('استخدم عدداً صحيحاً، مثل 10')),

    isActive: z.boolean(),

    openingStockQuantity: z.string().trim().regex(integerPattern, t('استخدم عدداً صحيحاً، مثل 50')),
  });
}

type ProductFormSchema = ReturnType<typeof buildProductFormSchema>;
type ProductFormValues = z.infer<ProductFormSchema>;

/** Unit suggestions are translation keys — rendered through `t(...)`. */
const UNIT_SUGGESTIONS = [
  'قطعة',
  'متر',
  'لفّة',
  'علبة',
  'حزمة',
  'طقم',
  'طول',
  'كغ',
  'ليتر',
];

export function ProductForm({ product }: { product?: ProductDetail }) {
  const { t } = useTranslations();
  const isEditing = Boolean(product);
  // A background refresh must not replace the cost the user actually saw.
  const [originalCost] = React.useState(product?.costPrice);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { currencySymbol, defaultMinimumStock } = useSettings();

  // Rebuilt each render so validation messages follow the active locale.
  const productFormSchema = React.useMemo(() => buildProductFormSchema(t), [t]);

  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [unmappedErrors, setUnmappedErrors] = React.useState<string[]>([]);
  const [stagedImage, setStagedImage] = React.useState<StagedImage>(EMPTY_STAGED_IMAGE);
  const stagedFileInputRef = React.useRef<HTMLInputElement>(null);

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'categories', 'options'],
    queryFn: adminApi.categories.options,
    staleTime: 5 * 60_000,
  });

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      nameAr: product?.nameAr ?? '',
      unitAr: product?.unitAr ?? '',
      descriptionAr: product?.descriptionAr ?? '',
      name: product?.nameEn ?? '',
      categoryId: product?.category?.id ?? '',
      sku: product?.sku ?? '',
      brand: product?.brand ?? '',
      unit: product?.unitEn ?? 'piece',
      description: product?.descriptionEn ?? '',
      costPrice: product?.costPrice ?? '',
      sellingPrice: product?.sellingPrice ?? '',
      minimumStock: String(product?.minimumStock ?? defaultMinimumStock),
      isActive: product?.isActive ?? true,
      // Opening stock only exists while creating; an edit must go through an
      // adjustment so the ledger keeps a reason for the change.
      openingStockQuantity: '0',
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = form;

  const createMutation = useMutation({
    mutationFn: (values: ProductFormValues) =>
      adminApi.products.create({
        nameAr: values.nameAr,
        unitAr: values.unitAr,
        descriptionAr: values.descriptionAr,
        name: values.name,
        categoryId: values.categoryId,
        sku: values.sku || undefined,
        brand: values.brand || undefined,
        unit: values.unit,
        description: values.description || undefined,
        costPrice: values.costPrice,
        sellingPrice: values.sellingPrice,
        minimumStock: Number(values.minimumStock),
        isActive: values.isActive,
        openingStockQuantity: Number(values.openingStockQuantity) || undefined,
      }),
  });

  const updateMutation = useMutation({
    mutationFn: (values: ProductFormValues) =>
      adminApi.products.update(product!.id, {
        nameAr: values.nameAr,
        unitAr: values.unitAr,
        descriptionAr: values.descriptionAr,
        name: values.name,
        categoryId: values.categoryId,
        sku: values.sku || undefined,
        brand: values.brand || undefined,
        unit: values.unit,
        description: values.description || undefined,
        ...(values.costPrice === originalCost ? {} : {
          costPrice: values.costPrice,
          expectedCostPrice: originalCost,
        }),
        sellingPrice: values.sellingPrice,
        minimumStock: Number(values.minimumStock),
        isActive: values.isActive,
      }),
  });

  /**
   * Map the server's field errors onto the inputs they belong to.
   *
   * The API returns `{ "name": ["name is required"] }` keyed by request path, which is
   * exactly what `setError` wants. Anything that does not correspond to a field — a
   * duplicate SKU, a stale category — is collected and shown as a summary, so no
   * refusal happens silently.
   */
  function applyServerErrors(error: unknown) {
    if (error instanceof ApiError && error.fieldErrors) {
      const known = Object.keys(productFormSchema.shape);
      const remaining: string[] = [];

      for (const [path, messages] of Object.entries(error.fieldErrors)) {
        const field = path.split('.')[0];
        if (known.includes(field)) {
          setError(field as keyof ProductFormValues, { type: 'server', message: messages[0] });
        } else {
          remaining.push(...messages);
        }
      }

      setUnmappedErrors(remaining);
      setSubmitError(remaining.length === 0 ? error.message : null);
      return;
    }

    setUnmappedErrors([]);
    setSubmitError(
      error instanceof ApiError
        ? error.message
        : t('تعذّر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى.'),
    );
  }

  /**
   * Save the product, then — only if the product exists — attach its image.
   *
   * The order is the whole design, and the three outcomes are deliberately different:
   *
   *   1. **Product fails.** Nothing was uploaded. The staged file never left the
   *      browser, and the form reports the server's errors as usual.
   *   2. **Product saves, image saves.** The normal path.
   *   3. **Product saves, image fails.** The product is *kept*. Rolling it back would
   *      mean deleting the row the owner just filled in because of a failure in a
   *      different system, and there is no transaction that spans Clicking Save and
   *      Cloudinary worth building for a one-owner shop. Instead the failure is said
   *      out loud and the owner lands on the product's page, where the image can be
   *      attached again — the staged file is the only thing lost.
   */
  async function onSubmit(values: ProductFormValues) {
    setSubmitError(null);
    setUnmappedErrors([]);

    if (isEditing) {
      try {
        await updateMutation.mutateAsync(values);
        toast.success(t('تم حفظ المنتج'));
        invalidateStock(queryClient);
        router.push('/admin/products');
      } catch (error) {
        applyServerErrors(error);
      }
      return;
    }

    let created;
    try {
      created = await createMutation.mutateAsync(values);
    } catch (error) {
      applyServerErrors(error);
      return;
    }

    invalidateStock(queryClient);

    const imageWasRequested = hasStagedImage(stagedImage);

    if (imageWasRequested) {
      try {
        // If the upload succeeds but attaching it is refused, the freshly uploaded
        // asset is deleted again — there is no product row that will ever point at
        // it, and leaving it would grow the image account with every failed save.
        await uploadAndAttach(stagedImage, (source) =>
          adminApi.products.addImage(created.id, source),
        );
      } catch (error) {
        toast.error(
          error instanceof ApiError
            ? t('تم إنشاء المنتج، لكن تعذّر إضافة الصورة: {0}', [error.message])
            : t('تم إنشاء المنتج، لكن تعذّر رفع الصورة. أضفها من صفحة المنتج.'),
        );
        router.push(`/admin/products/${created.id}`);
        return;
      }
    }

    toast.success(
      imageWasRequested
        ? t('تم إنشاء المنتج وإضافة الصورة')
        : t('تم إنشاء المنتج'),
    );

    // Straight into the edit view, where the rest of the images can be managed.
    router.push(`/admin/products/${created.id}`);
  }

  const [openingStock, costPrice, sellingPrice, unit] = useWatch({
    control: form.control,
    name: ['openingStockQuantity', 'costPrice', 'sellingPrice', 'unit'],
  });

  // A live margin hint: the owner is pricing this while they look at it, and the
  // computation is a display convenience only — the server never uses it.
  const marginHint = React.useMemo(() => {
    const cost = Number(costPrice);
    const price = Number(sellingPrice);

    if (!Number.isFinite(cost) || !Number.isFinite(price) || price <= 0) {
      return null;
    }

    const margin = price - cost;
    const percent = price === 0 ? 0 : (margin / price) * 100;

    return t('{0} لكل {1} ({2}%)', [
      formatMoney(margin, currencySymbol),
      unit || t('وحدة'),
      percent.toFixed(1),
    ]);
  }, [costPrice, sellingPrice, currencySymbol, unit, t]);

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      <PageHeader
        title={isEditing ? t('تعديل منتج') : t('منتج جديد')}
        description={
          isEditing
            ? t('لا يُعدَّل المخزون من هنا — استخدم تسوية مخزون ليكون للتغيير سبب في السجل.')
            : t('أضف منتجاً إلى الكتالوج. يمكنك إدخال مخزونه الافتتاحي وصورته الآن.')
        }
        actions={
          <>
            <Button type="button" variant="secondary" onClick={() => router.back()}>
              {t('إلغاء')}
            </Button>
            <Button type="submit" isLoading={isSubmitting}>
              {isEditing ? t('حفظ التعديلات') : t('إنشاء المنتج')}
            </Button>
          </>
        }
      />

      {submitError ? <Alert tone="error">{submitError}</Alert> : null}
      {unmappedErrors.length > 0 ? <FormErrorSummary messages={unmappedErrors} /> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        {/* ── Left: the fields ──────────────────────────────────────────────── */}
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{t('الأساسيات')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field label={t('اسم المنتج بالإنجليزية')} htmlFor="name" error={errors.name?.message} required>
                <Input
                  id="name" dir="ltr" lang="en"
                  hasError={Boolean(errors.name)}
                  placeholder={t('مثال: قاطع شنايدر أحادي القطب 16 أمبير')}
                  {...register('name')}
                />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label={t('التصنيف')}
                  htmlFor="categoryId"
                  error={errors.categoryId?.message}
                  required
                  hint={t('أين يظهر هذا المنتج في واجهة المتجر.')}
                >
                  <NativeSelect
                    id="categoryId"
                    hasError={Boolean(errors.categoryId)}
                    disabled={categoriesQuery.isPending}
                    {...register('categoryId')}
                  >
                    <option value="">
                      {categoriesQuery.isPending ? t('جارٍ التحميل…') : t('اختر تصنيفاً')}
                    </option>
                    {categoriesQuery.data?.map((category: CategoryOption) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                        {category.isActive ? '' : ` (${t('غير فعّال')})`}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>

                <Field
                  label={t('رمز المنتج')}
                  htmlFor="sku"
                  error={errors.sku?.message}
                  hint={t('يظهر في رسالة واتساب. اختياري.')}
                >
                  <Input
                    id="sku"
                    hasError={Boolean(errors.sku)}
                    placeholder="SCH-16A-1P"
                    {...register('sku')}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('العلامة التجارية')} htmlFor="brand" error={errors.brand?.message}>
                  <Input
                    id="brand"
                    hasError={Boolean(errors.brand)}
                    placeholder="Schneider"
                    {...register('brand')}
                  />
                </Field>

                <Field
                  label={t('وحدة البيع بالإنجليزية')}
                  htmlFor="unit"
                  error={errors.unit?.message}
                  required
                  hint={t('الوحدة التي يراها الزبون، مثل قطعة أو متر.')}
                >
                  <Input
                    id="unit" dir="ltr" lang="en"
                    list="unit-suggestions"
                    hasError={Boolean(errors.unit)}
                    {...register('unit')}
                  />
                  <datalist id="unit-suggestions">
                    {UNIT_SUGGESTIONS.map((unit) => (
                      <option key={unit} value={t(unit)} />
                    ))}
                  </datalist>
                </Field>
              </div>

              <Field
                label={t('الوصف بالإنجليزية')}
                htmlFor="description"
                error={errors.description?.message}
                hint={t('المواصفات التي يسأل عنها الزبائن: المقاس، القدرة، المعيار.')}
              >
                <Textarea
                  id="description" dir="ltr" lang="en"
                  rows={5}
                  hasError={Boolean(errors.description)}
                  placeholder={t('قاطع أحادي القطب، 16 أمبير، قدرة قطع 6 كيلو أمبير.')}
                  {...register('description')}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('الاسم بالعربية')} htmlFor="nameAr" error={errors.nameAr?.message}>
                  <Input id="nameAr" dir="rtl" lang="ar" maxLength={200} {...register('nameAr')} />
                </Field>
                <Field label={t('الوحدة بالعربية')} htmlFor="unitAr" error={errors.unitAr?.message}>
                  <Input id="unitAr" dir="rtl" lang="ar" maxLength={20} {...register('unitAr')} />
                </Field>
              </div>
              <Field label={t('الوصف بالعربية')} htmlFor="descriptionAr" error={errors.descriptionAr?.message}>
                <Textarea id="descriptionAr" lang="ar" dir="rtl" maxLength={4000} rows={3} {...register('descriptionAr')} />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('الصور')}</CardTitle>
            </CardHeader>
            <CardContent>
              {isEditing && product ? (
                <ProductImagesPanel product={product} />
              ) : (
                <StagedImageFields
                  image={stagedImage}
                  onChange={setStagedImage}
                  fileInputRef={stagedFileInputRef}
                />
              )}
            </CardContent>
          </Card>
        </div>

        {/* ── Right: pricing, stock, visibility ─────────────────────────────── */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>{t('التسعير')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field
                label={t('سعر التكلفة')}
                htmlFor="costPrice"
                error={errors.costPrice?.message}
                required
                aside={t('ما تدفعه')}
                hint={t('حتى أربع خانات عشرية. تُحدّثه المشتريات تلقائياً.')}
              >
                <Input
                  id="costPrice"
                  inputMode="decimal"
                  prefix={currencySymbol}
                  hasError={Boolean(errors.costPrice)}
                  placeholder="4.2500"
                  {...register('costPrice')}
                />
              </Field>

              <Field
                label={t('سعر البيع')}
                htmlFor="sellingPrice"
                error={errors.sellingPrice?.message}
                required
                aside={t('ما يدفعه الزبون')}
              >
                <Input
                  id="sellingPrice"
                  inputMode="decimal"
                  prefix={currencySymbol}
                  hasError={Boolean(errors.sellingPrice)}
                  placeholder="7.50"
                  {...register('sellingPrice')}
                />
              </Field>

              {marginHint ? (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  {t('الهامش:')} <span className="font-medium tabular">{marginHint}</span>
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('المخزون')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {isEditing && product ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    {t('المتوفر')}
                  </p>
                  <p className="mt-0.5 text-2xl font-semibold tabular text-slate-900">
                    {product.stockQuantity}
                    <span className="ms-1 text-sm font-normal text-slate-500">{product.unit}</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {t('يتغيّر عبر المشتريات والمبيعات والتسويات فقط.')}
                  </p>
                </div>
              ) : (
                <Field
                  label={t('المخزون الافتتاحي')}
                  htmlFor="openingStockQuantity"
                  error={errors.openingStockQuantity?.message}
                  hint={t('ما هو موجود على الرف الآن. يُسجَّل كحركة رصيد افتتاحي.')}
                  aside={
                    Number(openingStock) > 0
                      ? t('بقيمة {0}', [
                          formatMoney(
                            Number(costPrice || 0) * Number(openingStock || 0),
                            currencySymbol,
                          ),
                        ])
                      : undefined
                  }
                >
                  <Input
                    id="openingStockQuantity"
                    inputMode="numeric"
                    suffix={t('وحدة')}
                    hasError={Boolean(errors.openingStockQuantity)}
                    {...register('openingStockQuantity')}
                  />
                </Field>
              )}

              <Field
                label={t('حد إعادة الطلب')}
                htmlFor="minimumStock"
                error={errors.minimumStock?.message}
                hint={t('يُعتبر المنتج منخفض المخزون عند هذه الكمية أو أقل.')}
              >
                <Input
                  id="minimumStock"
                  inputMode="numeric"
                  suffix={t('وحدة')}
                  hasError={Boolean(errors.minimumStock)}
                  {...register('minimumStock')}
                />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('الظهور')}</CardTitle>
            </CardHeader>
            <CardContent>
              <Checkbox
                label={t('إظهار في واجهة المتجر')}
                {...register('isActive')}
              />
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                {t('المنتج المخفي يبقى في تقاريرك وسجلك، لكن لا يمكن بيعه أو طلبه، ويختفي من الكتالوج العام.')}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}

/**
 * Choose an image — a file from the device, or a ready URL — without uploading it.
 *
 * Deliberately *staging* rather than uploading: the file stays in the browser until the
 * product is saved, so selecting an image and then abandoning the form leaves nothing
 * behind. Picking a file clears a pasted URL and vice versa, so it is always obvious
 * which one will be used.
 */
function StagedImageFields({
  image,
  onChange,
  fileInputRef,
}: {
  image: StagedImage;
  onChange: (image: StagedImage) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const { t } = useTranslations();
  const previewUrl = useObjectUrl(image.file);

  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed text-slate-600">
        {t('اختر صورة الآن إن أردت — لن تُرفع قبل أن تُحفظ المنتج. يمكنك أيضاً تركها وإضافتها لاحقاً من صفحة المنتج.')}
      </p>

      {previewUrl ? (
        <div className="relative h-40 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {/* A local, not-yet-uploaded file: the preview comes from the browser, not
              from the network. */}
          <Image unoptimized width={160} height={160} src={previewUrl} alt={t('معاينة الصورة المختارة')} className="h-full w-full object-contain p-2" />
        </div>
      ) : null}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          if (file) {
            onChange({ file, url: '' });
          }
          // Reset so choosing the same file twice still fires a change event.
          event.target.value = '';
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => fileInputRef.current?.click()}
          icon={<Upload className="h-4 w-4" />}
        >
          {t('اختيار صورة من الجهاز')}
        </Button>

        {image.file ? (
          <>
            <span className="text-xs font-medium text-slate-700">{image.file.name}</span>
            <button
              type="button"
              onClick={() => onChange(EMPTY_STAGED_IMAGE)}
              className="rounded p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
              aria-label={t('إلغاء اختيار الصورة')}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <span className="text-xs text-slate-500">
            {t('JPEG أو PNG أو WebP أو AVIF · حتى 5 ميغابايت')}
          </span>
        )}
      </div>

      <Input
        value={image.url}
        onChange={(event) => onChange({ file: null, url: event.target.value })}
        placeholder={t('…أو الصق رابط صورة مستضافة')}
        aria-label={t('رابط الصورة')}
        prefix={<ImagePlus className="h-4 w-4" />}
      />
    </div>
  );
}

/**
 * Image management for an existing product.
 *
 * Uploads are optional by design: when the image host is not configured the API answers
 * 503 with an explanation, and the owner can still attach an image by URL. That is why
 * the URL field is always present rather than hidden behind a successful upload.
 *
 * Replacing an image keeps the image's slot — its position and whether it is the
 * primary one — and deletes the file it superseded, so the provider account does not
 * accumulate assets the shop no longer references.
 *
 * ## Selecting an image never uploads it
 *
 * Each image operation here (add, replace, remove) has its own explicit save action:
 * the add button, the replace dialog's confirm button, the removal dialog. Choosing a
 * file only stages it for a local preview; the file leaves the browser when — and only
 * when — that operation's save action is pressed. There is deliberately no intermediate
 * "upload" step: the save action is what uploads and persists.
 */
function ProductImagesPanel({ product }: { product: ProductDetail }) {
  const { t } = useTranslations();
  const queryClient = useQueryClient();
  const [imageUrl, setImageUrl] = React.useState('');
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const confirm = useConfirmAction();
  const [pendingRemoval, setPendingRemoval] = React.useState<ProductImage | null>(null);

  // Replacement state, held while the dialog is open.
  const [replacing, setReplacing] = React.useState<ProductImage | null>(null);
  const [replacement, setReplacement] = React.useState<StagedImage>(EMPTY_STAGED_IMAGE);
  const [replaceError, setReplaceError] = React.useState<string | null>(null);
  const replaceFileInputRef = React.useRef<HTMLInputElement>(null);
  const replacementPreviewUrl = useObjectUrl(replacement.file);

  // A file the owner has chosen but not yet added. It stays in the browser until
  // they press "إضافة الصورة" — the save action for this image. Picking the wrong
  // file from their device must not create an asset nobody asked for, and picking a
  // different one before adding simply replaces the staged file.
  const [pendingFile, setPendingFile] = React.useState<File | null>(null);
  const pendingPreviewUrl = useObjectUrl(pendingFile);

  const images: ProductImage[] = product.images;

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });
  }

  function closeReplaceDialog() {
    setReplacing(null);
    setReplacement(EMPTY_STAGED_IMAGE);
    setReplaceError(null);
  }

  const uploadMutation = useMutation({
    mutationFn: (file: File) =>
      uploadAndAttach({ file, url: '' }, (source) =>
        adminApi.products.addImage(product.id, source),
      ),
    onSuccess: () => {
      toast.success(t('تمت إضافة الصورة'));
      setUploadError(null);
      setPendingFile(null);
      refresh();
    },
    onError: (error) => {
      setUploadError(
        error instanceof ApiError
          ? error.message
          : t('تعذّر رفع الصورة. يمكنك إضافتها عبر رابط بدلاً من ذلك.'),
      );
    },
  });

  const addByUrlMutation = useMutation({
    mutationFn: (url: string) => adminApi.products.addImage(product.id, { imageUrl: url }),
    onSuccess: () => {
      toast.success(t('تمت إضافة الصورة'));
      setImageUrl('');
      refresh();
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : t('تعذّر إضافة هذا الرابط.'));
    },
  });

  const setPrimaryMutation = useMutation({
    mutationFn: (imageId: string) =>
      adminApi.products.updateImage(product.id, imageId, { isPrimary: true }),
    onSuccess: () => {
      refresh();
    },
    onError: () => toast.error(t('تعذّر تعيين الصورة الرئيسية.')),
  });

  const replaceMutation = useMutation({
    mutationFn: (imageId: string) =>
      uploadAndAttach(replacement, (source) =>
        adminApi.products.replaceImage(product.id, imageId, source),
      ),
    onSuccess: () => {
      toast.success(t('تم استبدال الصورة'));
      closeReplaceDialog();
      refresh();
    },
    onError: (error) => {
      // The dialog stays open so the owner can retry without reselecting the file.
      setReplaceError(
        error instanceof ApiError ? error.message : t('تعذّر استبدال الصورة. حاول مرة أخرى.'),
      );
    },
  });

  const removeMutation = useMutation({
    mutationFn: (imageId: string) => adminApi.products.removeImage(product.id, imageId),
    onSuccess: () => {
      toast.success(t('تمت إزالة الصورة'));
      confirm.close();
      setPendingRemoval(null);
      refresh();
    },
    onError: (error) => {
      confirm.setError(error instanceof ApiError ? error.message : t('تعذّر إزالة الصورة.'));
    },
  });

  return (
    <div className="space-y-4">
      {images.length === 0 ? (
        <p className="text-sm text-slate-500">{t('لا صور بعد.')}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {images.map((image) => (
            <li
              key={image.id}
              className="group relative overflow-hidden rounded-lg border border-slate-200 bg-white"
            >
              <div className="relative aspect-square">
                <ProductImageThumb
                  src={image.imageUrl}
                  alt=""
                  sizes="(max-width: 640px) 50vw, 200px"
                  fit="contain"
                  className="p-2"
                />
              </div>

              {image.isPrimary ? (
                <span className="absolute start-2 top-2 rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white">
                  {t('رئيسية')}
                </span>
              ) : null}

              <div className="flex items-center justify-between border-t border-slate-100 px-2 py-1.5">
                {image.isPrimary ? (
                  <span className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Star className="h-3 w-3" aria-hidden="true" />
                    {t('تظهر أولاً')}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPrimaryMutation.mutate(image.id)}
                    className="text-[11px] font-medium text-brand-700 hover:underline"
                  >
                    {t('اجعلها الرئيسية')}
                  </button>
                )}

                <span className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setReplaceError(null);
                      setReplacement(EMPTY_STAGED_IMAGE);
                      setReplacing(image);
                    }}
                    className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    aria-label={t('استبدال الصورة')}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPendingRemoval(image);
                      confirm.request();
                    }}
                    className="rounded p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                    aria-label={t('إزالة الصورة')}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3 border-t border-slate-100 pt-4">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              setUploadError(null);
              // Staged, not uploaded: the file leaves the browser only when the
              // owner presses "إضافة الصورة" below, so a mis-click costs nothing.
              setPendingFile(file);
            }
            // Reset so choosing the same file twice still fires a change event.
            event.target.value = '';
          }}
        />

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
            icon={<Upload className="h-4 w-4" />}
          >
            {pendingFile ? t('اختيار صورة أخرى') : t('اختيار صورة من الجهاز')}
          </Button>
          <p className="self-center text-xs text-slate-500">
            {t('JPEG أو PNG أو WebP أو AVIF · حتى 5 ميغابايت')}
          </p>
        </div>

        {pendingFile && pendingPreviewUrl ? (
          <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-white">
              <Image unoptimized width={160} height={160}
                src={pendingPreviewUrl}
                alt={t('معاينة الصورة المختارة')}
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-700">{pendingFile.name}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {t('لم تُرفع بعد — تُرفع وتُضاف عند الضغط على «إضافة الصورة».')}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  isLoading={uploadMutation.isPending}
                  icon={<Upload className="h-4 w-4" />}
                  onClick={() => uploadMutation.mutate(pendingFile)}
                >
                  {t('إضافة الصورة')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={uploadMutation.isPending}
                  onClick={() => setPendingFile(null)}
                >
                  {t('إلغاء')}
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        {uploadError ? <Alert tone="warning">{uploadError}</Alert> : null}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={imageUrl}
            onChange={(event) => setImageUrl(event.target.value)}
            placeholder={t('…أو الصق رابط صورة')}
            aria-label={t('رابط الصورة')}
            prefix={<ImagePlus className="h-4 w-4" />}
          />
          <Button
            type="button"
            variant="secondary"
            className="shrink-0"
            disabled={imageUrl.trim().length === 0 || addByUrlMutation.isPending}
            isLoading={addByUrlMutation.isPending}
            onClick={() => addByUrlMutation.mutate(imageUrl.trim())}
          >
            {t('إضافة عبر رابط')}
          </Button>
        </div>
      </div>

      <Dialog
        open={Boolean(replacing)}
        onOpenChange={(open) => {
          if (!open) {
            closeReplaceDialog();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('استبدال الصورة')}</DialogTitle>
            <DialogDescription>
              {t('تُستبدل الصورة في مكانها نفسه، ويُحذف الملف القديم من مضيف الصور بعد نجاح الاستبدال.')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <input
              ref={replaceFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                if (file) {
                  setReplacement({ file, url: '' });
                }
                event.target.value = '';
              }}
            />

            {replacementPreviewUrl ? (
              <div className="relative h-32 w-32 overflow-hidden rounded-lg border border-slate-200 bg-white">
                <Image unoptimized width={160} height={160}
                  src={replacementPreviewUrl}
                  alt={t('معاينة الصورة البديلة')}
                  className="h-full w-full object-contain p-2"
                />
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => replaceFileInputRef.current?.click()}
                icon={<Upload className="h-4 w-4" />}
              >
                {t('اختيار صورة من الجهاز')}
              </Button>
              {replacement.file ? (
                <>
                  <span className="text-xs font-medium text-slate-700">{replacement.file.name}</span>
                  <button
                    type="button"
                    onClick={() => setReplacement(EMPTY_STAGED_IMAGE)}
                    className="rounded p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                    aria-label={t('إلغاء اختيار الصورة')}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : null}
            </div>

            <Input
              value={replacement.url}
              onChange={(event) => setReplacement({ file: null, url: event.target.value })}
              placeholder={t('…أو الصق رابط صورة مستضافة')}
              aria-label={t('رابط الصورة البديلة')}
              prefix={<ImagePlus className="h-4 w-4" />}
            />

            {replaceError ? <Alert tone="error">{replaceError}</Alert> : null}
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={closeReplaceDialog}>
              {t('إلغاء')}
            </Button>
            <Button
              type="button"
              isLoading={replaceMutation.isPending}
              disabled={!hasStagedImage(replacement)}
              onClick={() => {
                if (replacing) {
                  replaceMutation.mutate(replacing.id);
                }
              }}
            >
              {t('استبدال الصورة')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirm.open}
        onOpenChange={(open) => {
          if (!open) {
            confirm.close();
            setPendingRemoval(null);
          }
        }}
        title={t('إزالة هذه الصورة؟')}
        description={t('تُحذف الصورة من المنتج ومن مضيف الصور.')}
        confirmLabel={t('إزالة الصورة')}
        isPending={removeMutation.isPending}
        error={confirm.error}
        onConfirm={() => {
          if (pendingRemoval) {
            removeMutation.mutate(pendingRemoval.id);
          }
        }}
      />
    </div>
  );
}

/** Skeleton shown while an existing product loads into the form. */
export function ProductFormSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Skeleton className="h-80 w-full rounded-[var(--radius-card)]" />
          <Skeleton className="h-40 w-full rounded-[var(--radius-card)]" />
        </div>
        <div className="space-y-5">
          <Skeleton className="h-56 w-full rounded-[var(--radius-card)]" />
          <Skeleton className="h-56 w-full rounded-[var(--radius-card)]" />
        </div>
      </div>
    </div>
  );
}
