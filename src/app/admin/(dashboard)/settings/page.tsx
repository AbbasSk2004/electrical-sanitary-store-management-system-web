'use client';

import Image from 'next/image';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ImagePlus, Save, Trash2, Upload } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { toast } from 'sonner';

import { BilingualField, translationErrors } from '@/components/admin/bilingual-field';
import { ADMIN_SETTINGS_QUERY_KEY, useAdminSettings } from '@/components/admin/admin-settings-provider';
import { LoadingBlock, PageHeader, QueryError } from '@/components/admin/screen';
import { useSettings } from '@/components/settings-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert } from '@/components/ui/feedback';
import { Field, FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { adminApi } from '@/lib/api/admin';
import { ApiError } from '@/lib/api/api';
import { uploadAndAttach } from '@/lib/image-staging';
import { useObjectUrl } from '@/lib/use-object-url';
import type { AdminStoreSettings } from '@/types/api';
import { useTranslations } from '@/lib/i18n/client';

/**
 * Store settings.
 *
 * ## The WhatsApp number is the important field on this page
 *
 * It is the shop's entire ordering mechanism. Left blank, every "Order via WhatsApp" button
 * on the storefront is replaced with a note telling customers to call instead — which is
 * honest, but it is also lost sales. The page says so, and warns when the field is empty.
 *
 * ## Why the phone number is validated to digits only
 *
 * It is interpolated into a `wa.me/` link, where any punctuation produces a link that
 * opens nothing. A broken link is the worst failure mode here, because the customer
 * believes they contacted the shop.
 *
 * Clearing one language keeps the other. Each pair needs at least one value.
 *
 * ## The logo is uploaded on save, and the one it replaces is deleted
 *
 * Choosing a file stages it; pressing Save uploads it and stores the URL together with
 * the provider's `public_id`. That id is the whole reason the pair is sent: it tells the
 * API which previous asset it owns and may delete once the new one is in place, while a
 * logo that is merely a pasted URL carries no id and is therefore never deleted from
 * anywhere. One logo, one stored asset — never a growing pile of abandoned ones.
 */
export default function SettingsPage() {
  const { t } = useTranslations();
  const queryClient = useQueryClient();

  const settingsQuery = useAdminSettings();

  if (settingsQuery.isPending) {
    return (
      <>
        <PageHeader title={t("الإعدادات")} />
        <Card>
          <LoadingBlock lines={8} />
        </Card>
      </>
    );
  }

  if (settingsQuery.isError) {
    return (
      <>
        <PageHeader title={t("الإعدادات")} />
        <QueryError error={settingsQuery.error} onRetry={() => void settingsQuery.refetch()} />
      </>
    );
  }

  return (
    <SettingsForm
      // Remounts when the cached settings object is replaced, so the form fields start
      // from the server's values rather than from a stale local copy.
      key={settingsQuery.dataUpdatedAt}
      initial={settingsQuery.data}
      onSaved={(saved) => {
        // The response *is* the new state, so it goes straight into the cache. A
        // follow-up refetch would only re-download what we were just handed.
        queryClient.setQueryData(ADMIN_SETTINGS_QUERY_KEY, saved);
      }}
    />
  );
}

/**
 * The settings this page edits, flattened to the strings the inputs hold.
 *
 * Built once from the server's response so the diff below compares like with like:
 * the form's state and its baseline are the same shape, and `defaultMinimumStock`
 * is a digit string on both sides.
 */
function baselineFrom(initial: AdminStoreSettings) {
  return {
    storeName: initial.storeName,
    storeNameAr: initial.storeNameAr ?? '',
    tagline: initial.tagline,
    taglineAr: initial.taglineAr ?? '',
    description: initial.description,
    descriptionAr: initial.descriptionAr ?? '',
    logoUrl: initial.logoUrl,
    // Round-tripped so the API can tell an asset it owns from an external URL.
    logoPublicId: initial.logoPublicId,
    whatsappNumber: initial.whatsappNumber,
    phone: initial.phone,
    email: initial.email,
    address: initial.address,
    addressAr: initial.addressAr ?? '',
    openingHours: initial.openingHours,
    openingHoursAr: initial.openingHoursAr ?? '',
    currencyCode: initial.currencyCode,
    currencySymbol: initial.currencySymbol,
    socialFacebook: initial.social.facebook,
    socialInstagram: initial.social.instagram,
    defaultMinimumStock: String(initial.defaultMinimumStock),
  };
}

type SettingsValues = ReturnType<typeof baselineFrom>;
const BILINGUAL_FIELDS = ['storeName', 'tagline', 'description', 'address', 'openingHours'] as const;

/** Settings stored as written. An empty string here means "clear", not "absent". */
const TEXT_FIELDS = [
  ...BILINGUAL_FIELDS,
  ...BILINGUAL_FIELDS.map((key) => `${key}Ar` as const),
  'whatsappNumber',
  'phone',
  'email',
  'currencyCode',
  'currencySymbol',
  'socialFacebook',
  'socialInstagram',
] as const satisfies ReadonlyArray<keyof SettingsValues>;

/**
 * What changed, in the shape the API accepts.
 *
 * Only differences are included. The form used to send all fifteen fields on every
 * save, which made the server write all fifteen rows — the write amplification that
 * timed out the endpoint. A field whose value is identical is not a change, and an
 * empty string is a value like any other (it clears the setting), so this compares
 * values rather than testing them for truthiness.
 */
function buildSettingsPayload(
  values: SettingsValues,
  baseline: SettingsValues,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};

  for (const field of TEXT_FIELDS) {
    if (values[field] !== baseline[field]) {
      payload[field] = values[field];
    }
  }

  if (values.defaultMinimumStock !== baseline.defaultMinimumStock) {
    payload.defaultMinimumStock = Number(values.defaultMinimumStock) || 0;
  }

  // The logo is a pair. A hand-typed URL is hosted elsewhere and is not ours, so it
  // is sent with an empty id — that is what tells the API to forget the asset it
  // used to own. A staged file replaces both halves after it uploads, below.
  if (values.logoUrl !== baseline.logoUrl) {
    payload.logoUrl = values.logoUrl;
    payload.logoPublicId = '';
  }

  return payload;
}

function SettingsForm({
  initial,
  onSaved,
}: {
  initial: AdminStoreSettings;
  onSaved: (saved: AdminStoreSettings) => void;
}) {
  const { t } = useTranslations();
  const { currencySymbol } = useSettings();

  // The server's values, kept apart from what is being edited so a save can tell
  // which fields actually changed.
  const baseline = React.useMemo(() => baselineFrom(initial), [initial]);
  const [values, setValues] = React.useState<SettingsValues>(() => baselineFrom(initial));

  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  // A logo chosen but not yet saved. It stays in the browser until Save, so picking a
  // file and then navigating away leaves nothing behind on the image host.
  const [logoFile, setLogoFile] = React.useState<File | null>(null);
  const logoFileInputRef = React.useRef<HTMLInputElement>(null);
  const logoPreviewUrl = useObjectUrl(logoFile);

  function set<K extends keyof typeof values>(key: K, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function textPair(key: (typeof BILINGUAL_FIELDS)[number]) {
    const arabic = `${key}Ar` as const;
    return {
      id: key,
      en: { value: values[key], onChange: (value: string) => set(key, value) },
      ar: { value: values[arabic], onChange: (value: string) => set(arabic, value) },
      error: fieldErrors[key]?.[0] ?? fieldErrors[arabic]?.[0],
    };
  }

  /**
   * A hand-typed logo URL replaces whatever was there.
   *
   * It also clears the staged file and the stored `public_id`: the new logo is hosted
   * somewhere this shop does not control, so there is no asset of ours to delete later.
   */
  function setLogoUrl(url: string) {
    setLogoFile(null);
    setValues((current) => ({ ...current, logoUrl: url, logoPublicId: '' }));
  }

  /** Everything the owner could save: a staged logo counts, and so does any edit. */
  const hasChanges =
    logoFile !== null || Object.keys(buildSettingsPayload(values, baseline)).length > 0;

  const mutation = useMutation({
    mutationFn: async () => {
      // Only what changed is sent. The API diffs what it receives against what it
      // stored, so omitting untouched fields also means omitting their writes.
      const payload = buildSettingsPayload(values, baseline);

      if (logoFile) {
        // A staged file is uploaded first, and if the settings write is then refused
        // the freshly uploaded asset is deleted again — the logo would otherwise be
        // orphaned on the image host with no setting pointing at it.
        return uploadAndAttach({ file: logoFile, url: '' }, (source) =>
          adminApi.settings.update({
            ...payload,
            logoUrl: source.imageUrl,
            logoPublicId: source.publicId,
          }),
        );
      }

      return adminApi.settings.update(payload);
    },
    onSuccess: (saved) => {
      toast.success(t("تم حفظ الإعدادات"));
      setLogoFile(null);
      setError(null);
      setFieldErrors({});
      // The parent remounts this form from the saved cache entry (see `key` above),
      // so the baseline is rebuilt from the server's response without a refetch.
      onSaved(saved);
    },
    onError: (caught) => {
      if (caught instanceof ApiError && caught.fieldErrors) {
        setFieldErrors(caught.fieldErrors);
      }
      setError(caught instanceof ApiError ? caught.message : t("تعذّر حفظ الإعدادات."));
    },
  });

  const whatsappMissing = values.whatsappNumber.trim().length === 0;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        // A second Enter press while the first save is in flight would send the same
        // update twice. The button is disabled too; this covers the keyboard path.
        if (mutation.isPending || !hasChanges) {
          return;
        }
        setError(null);
        const errors = translationErrors(t, values, BILINGUAL_FIELDS);
        setFieldErrors(errors);
        const [invalid] = Object.keys(errors);
        if (invalid) {
          document.getElementById(invalid)?.focus();
          return;
        }
        mutation.mutate();
      }}
      noValidate
      className="space-y-5"
    >
      <PageHeader
        title={t("الإعدادات")}
        description={t("ما يراه الزبائن في واجهة المتجر، والرقم الذي يتواصلون عليه.")}
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/" target="_blank" rel="noopener noreferrer">{t("عرض المتجر")}</Link>
            </Button>
            <Button
              type="submit"
              isLoading={mutation.isPending}
              disabled={!hasChanges}
              title={hasChanges ? undefined : t("لا تغييرات للحفظ")}
              icon={<Save className="h-4 w-4" />}
            >{t("حفظ الإعدادات")}</Button>
          </>
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}

      {whatsappMissing ? (
        <Alert tone="warning" title={t("الطلب عبر واتساب متوقف")}>{t("لم يُضبط رقم واتساب، لذا تعرض واجهة المتجر تنبيهاً يطلب من الزبائن الاتصال بدل زر الطلب. أضف الرقم أدناه لإعادة تشغيل الطلب.")}</Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("واجهة المتجر")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-slate-600">
              {t('عند إدخال لغة واحدة، يظهر النص نفسه في اللغتين.')}
            </p>
            <BilingualField
              {...textPair('storeName')}
              label={t('اسم المتجر')}
              maxLength={120}
            />
            <BilingualField
              {...textPair('tagline')}
              label={t('الشعار المختصر')}
              maxLength={160}
            />
            <BilingualField
              {...textPair('description')}
              label={t('الوصف')}
              maxLength={2000}
              rows={3}
              hint={t('يُستخدم في الصفحة الرئيسية وكوصف الموقع في نتائج البحث.')}
            />

            <Field
              label={t("شعار المتجر")}
              htmlFor="logoUrl"
              error={fieldErrors.logoUrl?.[0]}
              hint={t("ارفع صورة أو الصق رابطها. يظهر رمز المتجر الافتراضي فقط عند عدم تحديد شعار.")}
            >
              <div className="space-y-2">
                <input
                  ref={logoFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    if (file) {
                      setLogoFile(file);
                    }
                    // Reset so choosing the same file twice still fires a change event.
                    event.target.value = '';
                  }}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={<Upload className="h-4 w-4" />}
                    onClick={() => logoFileInputRef.current?.click()}
                  >{t("رفع شعار")}</Button>

                  {logoFile ? (
                    <>
                      <span className="text-xs font-medium text-slate-700">{logoFile.name}</span>
                      <button
                        type="button"
                        onClick={() => setLogoFile(null)}
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                        aria-label={t("إلغاء الشعار المختار")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : values.logoUrl ? (
                    <span className="text-xs text-slate-500">
                      {values.logoPublicId
                        ? t("الشعار الحالي مخزَّن على مضيف الصور، وسيُحذف عند استبداله.")
                        : t("الشعار الحالي رابط خارجي — لن يُحذف من أي مكان.")}
                    </span>
                  ) : null}
                </div>

                {/* The staged file previews from the browser (nothing was uploaded);
                    a stored or pasted URL previews from wherever it lives. */}
                {logoPreviewUrl || values.logoUrl ? (
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <Image unoptimized width={160} height={160}
                      src={logoPreviewUrl ?? values.logoUrl}
                      alt={t("معاينة شعار المتجر")}
                      className="h-full w-full object-contain p-1"
                    />
                  </div>
                ) : null}

                <Input
                  id="logoUrl"
                  value={logoFile ? '' : values.logoUrl}
                  onChange={(event) => setLogoUrl(event.target.value)}
                  placeholder="https://…"
                  prefix={<ImagePlus className="h-4 w-4" />}
                />
              </div>
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("التواصل والطلب")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field
              label={t("رقم واتساب")}
              htmlFor="whatsappNumber"
              error={fieldErrors.whatsappNumber?.[0]}
              required
              hint={t("أرقام فقط، مع رمز الدولة وبدون + أو مسافات. مثال: 96170123456")}
            >
              <Input
                id="whatsappNumber"
                value={values.whatsappNumber}
                onChange={(event) => set('whatsappNumber', event.target.value)}
                hasError={Boolean(fieldErrors.whatsappNumber) || whatsappMissing}
                placeholder="96170123456"
                inputMode="tel"
              />
            </Field>

            {whatsappMissing ? (
              <p className="flex items-start gap-1.5 text-xs font-medium text-amber-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{t("بدون هذا الرقم لا يمكن للزبائن الطلب من الموقع.")}</p>
            ) : (
              <p className="text-xs text-slate-500">{t("ستفتح رسائل الطلب محادثة مع")}{' '}
                <span className="font-medium">+{values.whatsappNumber}</span>.
              </p>
            )}

            <Field label={t("الهاتف")} htmlFor="phone" error={fieldErrors.phone?.[0]}>
              <Input
                id="phone"
                type="tel"
                value={values.phone}
                onChange={(event) => set('phone', event.target.value)}
                placeholder="+961 1 234 567"
              />
            </Field>

            <Field label={t("البريد الإلكتروني")} htmlFor="email" error={fieldErrors.email?.[0]}>
              <Input
                id="email"
                type="email"
                value={values.email}
                onChange={(event) => set('email', event.target.value)}
                placeholder="shop@example.com"
              />
            </Field>

            <BilingualField
              {...textPair('address')}
              label={t('العنوان')}
              maxLength={300}
            />
            <BilingualField
              {...textPair('openingHours')}
              label={t('ساعات العمل')}
              maxLength={200}
              hint={t('تُعرض كما هي في الصفحة الرئيسية والتذييل وصفحة التواصل.')}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("العملة والمخزون")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label={t("رمز العملة")}
                  htmlFor="currencyCode"
                  error={fieldErrors.currencyCode?.[0]}
                  hint={t("ثلاثة أحرف، مثل USD.")}
                >
                  <Input
                    id="currencyCode"
                    value={values.currencyCode}
                    onChange={(event) => set('currencyCode', event.target.value.toUpperCase())}
                    maxLength={3}
                    hasError={Boolean(fieldErrors.currencyCode)}
                  />
                </Field>

                <Field
                  label={t("رمز العملة المكتوب")}
                  htmlFor="currencySymbol"
                  error={fieldErrors.currencySymbol?.[0]}
                  hint={t("يظهر قبل كل سعر.")}
                >
                  <Input
                    id="currencySymbol"
                    value={values.currencySymbol}
                    onChange={(event) => set('currencySymbol', event.target.value)}
                    maxLength={5}
                  />
                </Field>
              </div>

              <Field
                label={t("حد إعادة الطلب الافتراضي")}
                htmlFor="defaultMinimumStock"
                error={fieldErrors.defaultMinimumStock?.[0]}
                hint={t("يُملأ تلقائياً عند إضافة منتج جديد. يعتبر المنتج منخفض المخزون عند هذه الكمية أو أقل.")}
                aside={t("تُعرض الأسعار بـ{0}", [currencySymbol])}
              >
                <Input
                  id="defaultMinimumStock"
                  inputMode="numeric"
                  suffix={t("وحدة")}
                  value={values.defaultMinimumStock}
                  onChange={(event) =>
                    set('defaultMinimumStock', event.target.value.replace(/[^\d]/g, ''))
                  }
                />
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("الشبكات الاجتماعية")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field
              label={t("رابط فيسبوك")}
              htmlFor="socialFacebook"
              error={fieldErrors.socialFacebook?.[0]}
              hint={t("اختياري. يظهر في التذييل.")}
            >
              <Input
                id="socialFacebook"
                value={values.socialFacebook}
                onChange={(event) => set('socialFacebook', event.target.value)}
                placeholder="https://facebook.com/…"
              />
            </Field>

            <Field
              label={t("رابط إنستغرام")}
              htmlFor="socialInstagram"
              error={fieldErrors.socialInstagram?.[0]}
              hint={t("اختياري. يظهر في التذييل.")}
            >
              <Input
                id="socialInstagram"
                value={values.socialInstagram}
                onChange={(event) => set('socialInstagram', event.target.value)}
                placeholder="https://instagram.com/…"
              />
            </Field>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
