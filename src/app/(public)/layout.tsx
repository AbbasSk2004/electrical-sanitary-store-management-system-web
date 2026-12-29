import type { Metadata } from 'next';
import * as React from 'react';

import { SiteFooter } from '@/components/public/site-footer';
import { SiteHeader } from '@/components/public/site-header';
import { WhatsAppIcon } from '@/components/public/social-icons';
import { generalEnquiryMessage, whatsappLink } from '@/lib/whatsapp';
import { SettingsProvider } from '@/components/settings-provider';
import { settingsApi } from '@/lib/api/public';
import { getSocialImageUrl, getStoreIcons } from '@/lib/logo-url';
import { getServerTranslations } from '@/lib/i18n/server-locale';

/**
 * The storefront shell.
 *
 * ## Why this is a route group and not a path prefix
 *
 * `(public)` adds no URL segment, so the catalogue lives at `/products` rather than
 * `/public/products`. The grouping exists purely to give the storefront its own
 * layout — header, footer, settings provider — and to keep it structurally separate
 * from `/admin`, which mounts a completely different shell.
 *
 * ## Server-rendered, with one client boundary
 *
 * Settings are fetched here, on the server, and passed down. The only client
 * component in the shell is the header, and only because it needs the active path and
 * a mobile menu. Everything else — the footer, the pages — renders on the server.
 *
 * ## Caching
 *
 * `settingsApi` and its neighbours set a revalidation window per resource (see
 * `lib/api/public/`). The practical effect: the storefront serves from cache and a
 * change made in the admin appears immediately — the admin's own write expires the
 * tag (see `lib/cache/public-cache.ts`) — without every customer's page view waiting
 * on the database.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerTranslations();
  const settings = await settingsApi.get();

  const title = settings.tagline
    ? `${settings.storeName} — ${settings.tagline}`
    : settings.storeName;

  const socialImageUrl = getSocialImageUrl(settings.logoUrl);

  return {
    title: {
      default: title,
      template: `%s · ${settings.storeName}`,
    },
    description:
      settings.description ||
      t("تصفّح كتالوج المنتجات في {0} واطلب عبر واتساب.", [settings.storeName]),
    icons: getStoreIcons(settings.logoUrl),
    // The storefront is meant to be found. `/admin` overrides this to `noindex`.
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website',
      siteName: settings.storeName,
      title,
      description: settings.description || undefined,
      images: socialImageUrl
        ? [{ url: socialImageUrl, width: 1200, height: 630, alt: settings.storeName }]
        : undefined,
    },
    twitter: {
      card: 'summary',
      title,
      description: settings.description || undefined,
      images: socialImageUrl ? [socialImageUrl] : undefined,
    },
    alternates: {
      canonical: '/',
    },
  };
}

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const { t } = await getServerTranslations();
  const settings = await settingsApi.get();

  return (
    <SettingsProvider settings={settings}>
      <div className="flex min-h-dvh flex-col bg-canvas">
        {/* Keyboard users land here first and can jump straight to the content. */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-lg"
        >{t("تخطَّ إلى المحتوى")}</a>

        <SiteHeader />

        <main id="main" className="flex-1">
          {children}
        </main>

        <SiteFooter settings={settings} />

        {settings.whatsappNumber.trim() && (
          <a
            href={whatsappLink(settings.whatsappNumber, generalEnquiryMessage(t, settings.storeName))}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('راسلنا على واتساب')}
            className="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex size-13 items-center justify-center rounded-full bg-whatsapp text-white shadow-lg shadow-emerald-950/25 ring-2 ring-white transition hover:bg-whatsapp-dark focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800 active:scale-95 motion-safe:hover:-translate-y-0.5 sm:right-[max(1.5rem,env(safe-area-inset-right))] sm:bottom-[max(1.5rem,env(safe-area-inset-bottom))] sm:size-14 print:hidden"
          >
            <WhatsAppIcon className="size-8 sm:size-9" />
          </a>
        )}
      </div>
    </SettingsProvider>
  );
}
