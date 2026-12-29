import type { Locale } from './locale';

// Keep established category names and trade meanings (e.g. pipe fittings,
// rather than web links) consistent in short labels and lists of products.
const terms = [
  { ar: 'قواطع كهربائية', en: 'Circuit Breakers' },
  { ar: 'كابلات وأسلاك', en: 'Cables & Wires' },
  { ar: 'مفاتيح ومقابس', en: 'Switches & Sockets' },
  { ar: 'إنارة', en: 'Lighting' },
  { ar: 'صحية وسباكة', en: 'Plumbing & Sanitary' },
  { ar: 'أدوات وملحقات', en: 'Tools & Accessories' },
  { ar: 'مقبس كهربائي', en: 'Power socket' },
  { ar: 'قاطع كهربائي', en: 'Circuit breaker' },
  { ar: 'لوحة توزيع', en: 'Distribution board' },
  { ar: 'قاطع تفاضلي', en: 'Residual current device' },
  { ar: 'مفتاح أنابيب', en: 'Pipe wrench' },
  { ar: 'مفتاح أنابيب قابل للتعديل', en: 'Adjustable pipe wrench' },
  { ar: 'صمام كروي', en: 'Ball valve' },
  { ar: 'خلاط مغسلة', en: 'Basin mixer' },
  { ar: 'خلاط دش', en: 'Shower mixer' },
  { ar: 'كابلات', en: 'Cables' },
  { ar: 'أسلاك', en: 'Wires' },
  { ar: 'مفاتيح', en: 'Switches' },
  { ar: 'مقابس', en: 'Sockets' },
  { ar: 'خلاطات', en: 'Mixers' },
  { ar: 'صمامات', en: 'Valves' },
  { ar: 'أنابيب', en: 'Pipes' },
  { ar: 'وصلات', en: 'Fittings' },
];

export function catalogueTranslation(from: Locale, text: string): string | undefined {
  const to = from === 'ar' ? 'en' : 'ar';
  function find(part: string) {
    const key = part.trim().toLowerCase();
    return terms.find((term) => term[from].toLowerCase() === key)?.[to];
  }
  const period = text.endsWith('.') ? '.' : '';
  const value = text.replace(/\.$/, '').replace(/\band\b/gi, '&');
  const exact = find(value);
  if (exact) return exact + period;

  // Only translate a list if every part matches. Otherwise the model needs
  // the complete original sentence for context.
  const parts = value.split(from === 'ar' ? /[,،]\s*|\s+و/u : /,\s*&?\s*|\s+&\s+/);
  if (parts.length < 2) return;
  const translated: string[] = [];
  for (const part of parts) {
    const term = find(part);
    if (!term) return;
    translated.push(translated.length ? term.toLowerCase() : term);
  }
  return new Intl.ListFormat(to === 'en' ? 'en-GB' : 'ar').format(translated) + period;
}
