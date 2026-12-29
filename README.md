# Store Management System — Frontend

A bilingual storefront and retail management console built with Next.js, React, and TypeScript.

Customers search the catalogue in English or Arabic, check availability, and start a WhatsApp order with the product details already filled in. The management console brings stock receipts, sales, returns, and profit reports together around the same catalogue.

[Storefront](#storefront) · [Retail operations](#retail-operations) · [Architecture](#architecture) · [Local setup](#local-setup) · [Tests](#tests)

## Storefront

A customer looking for a circuit breaker can search by product name, brand, or SKU, compare prices, and open a product page with images, specifications, and related items. Filters, sorting, and pagination are reflected in the URL so the customer can share a particular view.

| Page | Customer experience |
| --- | --- |
| `/` | Search the catalogue, explore categories, and discover recently added products |
| `/products` | Filter by category, sort results, and compare prices and availability |
| `/products/[slug]` | Inspect photos and specifications, browse related products, and start an order |
| `/categories` and `/categories/[slug]` | Explore product groups and the active catalogue within each category |
| `/contact` | Find opening hours and the store address, call the shop, or start a WhatsApp conversation |

### WhatsApp ordering

**Order via WhatsApp** opens a conversation in the customer's selected language. The [message builder](src/lib/whatsapp.ts) includes the product name, formatted price, and SKU when available. Orders started on a product detail page also include a link to the item.

The store confirms the order with the customer. Recording the sale in the management console updates inventory and financial reports. This keeps stock movements tied to confirmed transactions.

Configure the destination in **Settings** using the international number with country code and digits only. The storefront also supports telephone enquiries.

Public pages show a WhatsApp icon at the bottom right in both languages when a number is configured. It starts a general enquiry. Telephone links remain on the contact page and in the footer. The navigation bar contains neither action.

### English and Arabic

| Preference | Interface | Direction |
| --- | --- | --- |
| Arabic is the browser's preferred language, including regional variants | العربية | Right to left |
| English, another primary language, or an unspecified preference | English | Left to right |
| A language chosen with the site switch | Selected language | Matches the selection |

The [locale resolver](src/lib/i18n/locale.ts) ranks browser preferences by quality weight. The language switch on the storefront, sign-in page, and admin navigation saves the selection in a one-year `store_locale` cookie. Clearing the preference restores browser detection.

The root layout sets `lang` and `dir` for each request. Server Components and the client context use the same locale. The API receives it through `Accept-Language`. Each bilingual field accepts Arabic, English, or both. When one language is missing, both views display the supplied text. The editor keeps the missing input empty.

**Translate to Arabic** and **Translate to English** work in either interface language. If both inputs contain the same Arabic or English text, the editor offers the direction that matches it. An empty destination fills automatically. For an existing value, each field offers its own **Use translation** and **Cancel** actions. Editing either input or closing the form cancels the pending result. Review names, measurements and model numbers before saving.

Known product units and [catalogue terms](src/lib/i18n/catalogue-terms.ts) translate in the browser. For other text, clicking the button sends only the selected field and source language to the store's [Next.js translation route](src/app/api/translate/route.ts). Opening a bilingual editor can warm up the engine without sending field content. The route checks the origin and CSRF token and verifies the session with the NestJS API. The text stays within the store's web application. Translation results are private and saved only through the form's normal Save action.

The editor stops waiting within two seconds. A slow connection, cold server, busy worker or very long input can prevent a result in time. A timeout, failed request or translation longer than the destination allows leaves both values intact.

The [server engine](src/lib/i18n/translate-server.ts) runs [Bergamot](https://github.com/browsermt/bergamot-translator) and the [Firefox Translations models](https://github.com/mozilla/firefox-translations-models) (MPL-2.0) in Node.js worker threads. The two directions can run concurrently. Long descriptions can use both threads. Workers shut down after five idle minutes. Allow 2 GB of memory for the web function. No external translation service or API key is needed.

Use `npm run build` as the deployment build command. Both `npm run dev` and `npm run build` run the [preparation script](scripts/prepare-translator.mjs). A clean build downloads about 73 MB from `firefox-settings-attachments.cdn.mozilla.net` and verifies each language file against its pinned SHA-256 hash. GitHub Actions and Vercel reuse the files in `.next/cache/translation`. Local builds reuse `translation-runtime/`. Next.js includes this private directory in the output trace for `/api/translate`. Include the directory beside `package.json` when packaging a server manually.

The configured logo supplies the public header, login screen, admin navigation and browser icons. Removing it restores the default mark. Categories display text and product counts. Product images have their own editor.

The [translation dictionary](src/lib/i18n/dictionary.ts) covers navigation, validation, and notifications. [Plural forms](src/lib/i18n/counts.ts) use `Intl.PluralRules`. Logical CSS properties support both reading directions, while numeric fields retain Latin digits.

## Retail operations

| Workflow | Routes | What the operator can do |
| --- | --- | --- |
| Daily overview | `/admin` | Review net sales, net purchases, expenses, net profit, stock, recent activity, and 30-day trends |
| Catalogue | `/admin/products`, `/admin/categories` | Manage bilingual content, prices, photos, opening balances, and visibility |
| Purchasing | `/admin/purchases`, `/admin/suppliers` | Receive goods, preview weighted average cost, review supplier history, and record supplier credits |
| Sales | `/admin/sales` | Find products, check stock, enter quantities and prices, and issue customer returns |
| Inventory | `/admin/inventory`, `/admin/inventory/adjustments` | Compare quantities and valuation, enter a physical count with a reason, and inspect movements |
| Financial reporting | `/admin/expenses`, `/admin/reports` | Categorize expenses and analyze profit, sales, purchases, inventory, and operating costs |
| Store profile | `/admin/settings` | Manage branding, contact details, currency, and default reorder levels |

The sales and purchasing sections each provide a list, a creation form at `/new`, a document view at `/[id]`, and a return history at `/returns` relative to the section.

### Prices and partial returns

The editor keeps amounts as strings, preserving intermediate input such as `10.` and completed values such as `10.20`. Costs support four decimal places. Selling prices and expenses support two. The [decimal helpers](src/lib/decimal-input.ts) use scaled integers for line and credit previews. The API calculates the final amounts and validates stock at save time.

The [return form](src/components/admin/return-lines.tsx) uses the original line total, returned quantity, and amount already credited. Consider three units purchased at `0.3350` each. The posted line totals `1.01`.

| Supplier return | Units still eligible | Credit | Total credited |
| --- | ---: | ---: | ---: |
| First unit | 2 | 0.34 | 0.34 |
| Second unit | 1 | 0.33 | 0.67 |
| Final unit | 0 | 0.34 | 1.01 |

The final credit reconciles to the original invoice. When an operator edits a product cost, the form also submits `expectedCostPrice` so a concurrent purchase can be detected before the edit is saved.

### Confirming a save

Sales, purchases, returns, and inventory adjustments use a [shared submission hook](src/lib/api/admin/use-stock-write.ts). Each operation receives an `Idempotency-Key`. The submit control stays disabled while the request runs.

If a connection drops after saving, retry the unchanged form to retrieve the original result. The key belongs to that form instance. Before reloading, editing the request, or starting a new operation, check the document history for an earlier save.

### Reports and dates

The dashboard shows today's figures alongside a longer trend. Date filters use the browser's local calendar and send inclusive time bounds. Daily charts use the IANA time zone to place transactions on the correct date across daylight-saving changes.

- Net sales and net purchases include credits on their return dates.
- Gross profit uses the cost recorded at sale, adjusted for returns. Net profit deducts operating expenses.
- Inventory valuation reflects current active stock. Date filters apply to its movement summary.
- [SVG charts](src/components/admin/charts.tsx) include text equivalents for screen readers.

## Architecture

The Next.js App Router separates the public catalogue, sign-in page, and authenticated workspace. Server Components produce localized HTML for each page. Client Components handle search controls, galleries, dialogs, and transactional forms.

| Responsibility | Implementation |
| --- | --- |
| Public pages | [Storefront routes](src/app/%28public%29) and [catalogue requests](src/lib/api/public) |
| Admin screens | [Dashboard routes](src/app/admin/%28dashboard%29) and [admin components](src/components/admin) |
| HTTP and data contracts | [Request client](src/lib/api/api.ts), [response types](src/types/api.ts), and [same-origin proxy](src/proxy.ts) |
| Server state | [TanStack Query provider](src/components/providers.tsx) and [query invalidation](src/lib/api/admin/invalidate.ts) |
| Forms | React Hook Form and Zod in the [product editor](src/components/admin/product-form.tsx), shared field and feedback components |
| Interface | [Tailwind CSS theme](src/app/globals.css), [shared components](src/components/ui), Radix UI, and Lucide icons |
| Internationalization | [Request locale](src/lib/i18n/server-locale.ts), [client translations](src/lib/i18n/client.tsx), and [language switch](src/components/language-toggle.tsx) |

### Sessions and API requests

1. The sign-in page at `/admin/login` submits credentials through the same-origin proxy. The API sets the HttpOnly `admin_session` cookie and a readable `admin_csrf` cookie.
2. The [session hook](src/lib/auth/use-session.ts) reads `GET /api/admin/auth/me`. The admin shell displays a loading state during verification and directs expired sessions to sign-in.
3. The request client sends `X-CSRF-Token` on protected writes and maps API validation errors to the relevant fields. The API enforces authorization on each protected request.
4. A successful stock change refreshes the affected documents, products, inventory, dashboard, and reports. Signing out clears the server session cookies and local admin queries.

The proxy forwards public reads without session credentials. Server-only origins and the revalidation secret remain outside the browser bundle.

### Catalogue freshness and search visibility

Public reads use [cache tags](src/lib/cache/public-cache.ts) shared across both languages. Successful API writes notify `POST /api/revalidate` with the affected tags and `X-Revalidate-Secret`. The next read refreshes the relevant content. Time-based revalidation provides a 24-hour fallback.

| Change | Tags | Content refreshed |
| --- | --- | --- |
| Store profile | `settings` | Navigation, contact information, and metadata |
| Product or category | `products`, `categories` | Search results, detail pages, category counts, and sitemap data |
| Sale, purchase, return, or adjustment | `products` | Availability and product listings |

Product pages provide canonical URLs, Open Graph metadata, and Product JSON-LD. The [sitemap](src/app/sitemap.ts) uses current product and category slugs. Filtered views point search engines toward the canonical catalogue. Admin routes use private navigation and `noindex` metadata.

## Local setup

Use Node.js 24 and npm. Start the NestJS API with a migrated local database and sample catalogue. Install the frontend dependencies from this repository.

```sh
npm ci
```

### Environment variables

Create a private `.env.local` using the variable names in [.env.example](.env.example). Use the same local API origin for both server settings. Keep the backend's allowed frontend origin aligned with the site URL.

| Variable | Purpose |
| --- | --- |
| `API_URL` | Server-side catalogue reads and translation session checks, using the API origin without a path |
| `BACKEND_URL` | Server-side proxy destination for browser requests |
| `NEXT_PUBLIC_SITE_URL` | Storefront origin used for links, metadata, and the sitemap |
| `NEXT_PUBLIC_AUTH_API_URL` | Leave empty for the same-origin admin proxy |
| `NEXT_PUBLIC_IMAGE_HOSTS` | Optional image optimization hosts |
| `REVALIDATE_SECRET` | Shared server-only value for targeted cache invalidation |

Use `npm run dev` for development. Open `/` for the storefront and `/admin/login` for the management console. To check the optimized build locally, run `npm run build` followed by `npm run start`. A clean build uses `next/font` to load Inter and IBM Plex Sans Arabic.

## Tests

[Frontend CI](.github/workflows/ci.yml) installs locked dependencies, runs the following checks, and builds the application on pushes and pull requests targeting `main`.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The [unit tests](tests) cover decimal entry, cumulative credits, language preferences, catalogue terms, dictionary placeholders, and plural forms.

### Browser tests

The [Chromium suite](tests/browser-smoke.mjs) exercises public and authenticated routes in both languages, mobile navigation, simultaneous language requests, date filters, decimal entry, retries after a lost response, and partial returns. Translation checks include both directions, session checks, field replacement, cancellation and late responses. On product pages it checks the WhatsApp link, product name, localized price label, and product URL without opening a chat or changing store settings.

1. Use a dedicated loopback PostgreSQL 18.7 database ending in `_test`. Apply the backend migrations and seed synthetic data. Verify the running API points to that database. The suite creates transactions.
2. Start both applications on loopback origins. Set `STORE_TEST_SITE`, `STORE_TEST_DATABASE`, `BACKEND_URL`, `STORE_TEST_LOGIN`, and `STORE_TEST_PASSWORD` for the test process. Use a synthetic administrator and allow enough sign-ins for the test contexts.
3. Install a compatible Chromium executable, set `STORE_TEST_CHROMIUM` if needed, and run `npm run test:browser`. Browser requests to third-party sites are blocked during these tests.
