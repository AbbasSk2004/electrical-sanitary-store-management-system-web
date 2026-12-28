import type { Metadata } from 'next';
import { IBM_Plex_Sans_Arabic, Inter } from 'next/font/google';
import * as React from 'react';

import { Providers } from '@/components/providers';
import { SITE_URL } from '@/lib/env';
import { localeDirection } from '@/lib/i18n/locale';
import { getServerLocale } from '@/lib/i18n/server-locale';

import './globals.css';

/**
 * Root layout.
 *
 * Deliberately almost empty: it sets the font, the language and direction of the
 * document, the metadata base and the client providers, and nothing else. There is no
 * shared navigation or footer here because the storefront and the admin must not share
 * a shell — their chrome is the most visible expression of the boundary the whole
 * application is built around. Each area mounts its own layout.
 *
 * The request selects a language once from the manual choice or device preference.
 * Server pages and the React provider use the same selection for this visitor.
 *
 * ## Two fonts, one stack
 *
 * Inter carries Latin script (product codes, currency symbols, Latin brand names) and
 * IBM Plex Sans Arabic carries Arabic. Inter is first in the stack and has no Arabic
 * glyphs, so Arabic characters fall through to the Arabic face automatically — neither
 * language needs a per-element font override.
 */

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const arabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-arabic',
  display: 'swap',
});

export const metadata: Metadata = {
  // Makes every relative URL in metadata absolute — canonical links, Open Graph
  // images, the sitemap.
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Store Management System',
    template: '%s',
  },
  description: 'Product catalogue and store management — inventory, sales, purchasing and financial reporting.',
  formatDetection: {
    // A phone number in the footer should not become a blue link on iOS.
    telephone: false,
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  // `maximumScale` is deliberately not set: pinch-zoom must keep working, and
  // locking it is an accessibility failure.
  themeColor: '#ffffff',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getServerLocale();

  return (
    /*
     * `data-scroll-behavior="smooth"` is the framework-supported companion to the
     * `scroll-behavior: smooth` that `globals.css` sets on `html`. Next reads it to
     * know the page scrolls smoothly on purpose, so it can suppress that behaviour
     * during a client-side route transition — arriving mid-page on the previous
     * page's scroll offset otherwise animates a long, queued glide instead of
     * landing instantly at the top of the new page. Without the attribute Next warns,
     * because it cannot tell an intentional `smooth` from an accidental one.
     */
    <html
      lang={locale}
      dir={localeDirection(locale)}
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${arabic.variable}`}
    >
      <body className="min-h-dvh">
        <Providers initialLocale={locale}>{children}</Providers>
      </body>
    </html>
  );
}
