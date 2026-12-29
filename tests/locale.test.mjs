import assert from 'node:assert/strict';
import test from 'node:test';

import { catalogueTranslation } from '../src/lib/i18n/catalogue-terms.ts';
import { EN_DICTIONARY } from '../src/lib/i18n/dictionary.ts';
import { resolveWebsiteLocale } from '../src/lib/i18n/locale.ts';

test('English interface strings preserve every Arabic template placeholder', () => {
  const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [source, translation] of Object.entries(EN_DICTIONARY)) {
    assert.ok(translation.trim(), source);
    assert.deepEqual(placeholders(translation), placeholders(source), source);
  }
});

test('Arabic as the preferred UI language opens Arabic on first visit', () => {
  for (const header of ['ar', 'AR-lb, en;q=0.7', 'ar_EG', 'en;q=0.5,ar-SA;q=1', 'ar,fr']) {
    assert.equal(resolveWebsiteLocale(null, header), 'ar');
  }
});

test('other primary languages, missing preferences and disallowed Arabic open English', () => {
  for (const header of [null, '', '*', 'de-DE,ar;q=0.7', 'fr, ar', 'en-GB', 'ar;q=0', 'ar;q=2', 'ar;q=x', 'art']) {
    assert.equal(resolveWebsiteLocale(null, header), 'en');
  }
});

test('explicit language overrides the device until changed', () => {
  assert.equal(resolveWebsiteLocale('en', 'ar-LB'), 'en');
  assert.equal(resolveWebsiteLocale('ar', 'fr'), 'ar');
  assert.equal(resolveWebsiteLocale('invalid', 'ar'), 'ar');
  assert.equal(resolveWebsiteLocale('%', 'en'), 'en');
});

test('catalogue terms work in both directions and preserve the context of unknown sentences', () => {
  assert.equal(catalogueTranslation('ar', 'صحية وسباكة'), 'Plumbing & Sanitary');
  assert.equal(catalogueTranslation('en', 'Plumbing and sanitary'), 'صحية وسباكة');
  assert.equal(catalogueTranslation('ar', 'خلاطات وصمامات وأنابيب ووصلات.'), 'Mixers, valves, pipes and fittings.');
  assert.equal(catalogueTranslation('en', 'Mixers, valves, pipes and fittings.'), 'خلاطات وصمامات وأنابيب ووصلات.');
  assert.equal(catalogueTranslation('en', 'Switches & sockets'), 'مفاتيح ومقابس');
  assert.equal(catalogueTranslation('en', 'Pipes and mounting brackets'), undefined);
  assert.equal(catalogueTranslation('ar', 'مقبس كهربائي مع غطاء للحماية'), undefined);
});
