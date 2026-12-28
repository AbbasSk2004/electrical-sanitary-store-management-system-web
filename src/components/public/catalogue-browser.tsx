import { PackageSearch } from 'lucide-react';
import Link from 'next/link';

import { CatalogueFilters } from '@/components/public/catalogue-filters';
import { ProductCard } from '@/components/public/product-card';
import { EmptyState } from '@/components/ui/feedback';
import type { Paginated, PublicCategory, PublicProductListItem } from '@/types/api';
import { getServerTranslations } from '@/lib/i18n/server-locale';

/**
 * The catalogue browser, shared by `/products` and `/categories/[slug]`.
 *
 * It is a server component: the grid ships as HTML, and the only client code on the
 * page is the small filter form. That is what makes a 48-product catalogue usable on
 * a phone over a slow connection.
 *
 * Pagination is rendered as real links (not buttons that call a router), so each page
 * is a distinct, crawlable, shareable URL — which is also what makes the catalogue
 * indexable.
 */

export interface CatalogueBrowserProps {
  action: string;
  products: Paginated<PublicProductListItem>;
  categories: PublicCategory[];
  currencySymbol: string;
  whatsappNumber: string;
  current: { search?: string; categorySlug?: string; sort?: string };
  hideCategoryFilter?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}

function buildPageHref(
  action: string,
  current: CatalogueBrowserProps['current'],
  page: number,
): string {
  const params = new URLSearchParams();

  if (current.search) params.set('search', current.search);
  if (current.categorySlug) params.set('categorySlug', current.categorySlug);
  if (current.sort) params.set('sort', current.sort);
  if (page > 1) params.set('page', String(page));

  const query = params.toString();
  return query ? `${action}?${query}` : action;
}

export async function CatalogueBrowser({
  action,
  products,
  categories,
  currencySymbol,
  whatsappNumber,
  current,
  hideCategoryFilter = false,
  emptyTitle: providedEmptyTitle,
  emptyDescription: providedEmptyDescription,
}: CatalogueBrowserProps) {
  const { t, countLabel } = await getServerTranslations();
  const emptyTitle = providedEmptyTitle ?? t("لا نتائج مطابقة");
  const emptyDescription = providedEmptyDescription ?? t("جرّب كلمة أخرى، أو امسح عوامل التصفية لعرض كل ما هو متوفر.");
  const { meta } = products;
  const first = meta.total === 0 ? 0 : (meta.page - 1) * meta.pageSize + 1;
  const last = Math.min(meta.page * meta.pageSize, meta.total);

  return (
    <div className="space-y-6">
      <CatalogueFilters
        action={action}
        categories={categories}
        current={current}
        hideCategoryFilter={hideCategoryFilter}
        summary={
          meta.total > 0 ? (
            <span>
              {t('عرض {0}–{1} من {2}', [first, last, countLabel('products', meta.total)])}
            </span>
          ) : null
        }
      />

      {products.items.length === 0 ? (
        <div className="rounded-[var(--radius-card)] border border-slate-200 bg-white">
          <EmptyState
            icon={<PackageSearch className="h-5 w-5" />}
            title={emptyTitle}
            description={emptyDescription}
            action={
              current.search || current.categorySlug ? (
                <Link
                  href={action}
                  className="text-sm font-medium text-brand-700 underline-offset-4 hover:underline"
                >{t("عرض كل المنتجات")}</Link>
              ) : null
            }
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.items.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                currencySymbol={currencySymbol}
                whatsappNumber={whatsappNumber}
                priority={index < 4}
              />
            ))}
          </div>

          {meta.totalPages > 1 ? (
            <nav
              className="flex items-center justify-center gap-2 pt-2"
              aria-label={t("صفحات الكتالوج")}
            >
              {meta.hasPreviousPage ? (
                <Link
                  href={buildPageHref(action, current, meta.page - 1)}
                  className="flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                  rel="prev"
                >{t("السابق")}</Link>
              ) : (
                <span className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-4 text-sm text-slate-400">{t("السابق")}</span>
              )}

              <span className="px-2 text-sm text-slate-500 tabular">
                {t('صفحة {0} من {1}', [meta.page, meta.totalPages])}
              </span>

              {meta.hasNextPage ? (
                <Link
                  href={buildPageHref(action, current, meta.page + 1)}
                  className="flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                  rel="next"
                >{t("التالي")}</Link>
              ) : (
                <span className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-4 text-sm text-slate-400">{t("التالي")}</span>
              )}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
