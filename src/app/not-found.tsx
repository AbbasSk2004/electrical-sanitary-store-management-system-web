import Link from 'next/link';
import type { Metadata } from 'next';

import { Button } from '@/components/ui/button';
import { getServerTranslations } from '@/lib/i18n/server-locale';

/**
 * The application's fallback for a URL that matches nothing at all.
 *
 * Kept neutral rather than storefront-branded: it also catches a mistyped `/admin/…`
 * path, and it must render without any settings (it is reached precisely when a page
 * failed to load).
 */
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslations();
  return { title: t("الصفحة غير موجودة"), robots: { index: false, follow: false } };
}

export default async function NotFound() {
  const { t } = await getServerTranslations();
  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="max-w-md space-y-4 text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-brand-600">404</p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t("هذه الصفحة غير موجودة")}</h1>
        <p className="text-sm leading-relaxed text-slate-600">{t("قد يكون الرابط قديماً أو مكتوباً بشكل خاطئ.")}</p>
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          <Button asChild>
            <Link href="/">{t("الانتقال إلى المتجر")}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/admin">{t("دخول الإدارة")}</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
