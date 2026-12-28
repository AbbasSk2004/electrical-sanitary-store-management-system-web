const forms = {
  sales: ['sale', 'sales', 'عملية بيع', 'عمليتا بيع', 'عمليات بيع'],
  purchases: ['purchase', 'purchases', 'عملية شراء', 'عمليتا شراء', 'عمليات شراء'],
  products: ['product', 'products', 'منتج', 'منتجان', 'منتجات'],
  units: ['unit', 'units', 'وحدة', 'وحدتان', 'وحدات'],
  lines: ['line', 'lines', 'بند', 'بندان', 'بنود'],
  returns: ['return', 'returns', 'مرتجع', 'مرتجعان', 'مرتجعات'],
  expenses: ['expense', 'expenses', 'مصروف', 'مصروفان', 'مصاريف'],
} as const;
export type CountNoun = keyof typeof forms;
const plurals = { en: new Intl.PluralRules('en'), ar: new Intl.PluralRules('ar') };

export function countText(locale: 'en' | 'ar', noun: CountNoun, count: number) {
  const [singular, plural, base, dual, few] = forms[noun];
  const rule = plurals[locale].select(count);
  const value = count.toLocaleString('en-US');
  if (locale === 'en') return value + ' ' + (rule === 'one' ? singular : plural);
  if (rule === 'two' && count === 2) return dual;
  return value + ' ' + (rule === 'few' ? few : base);
}
