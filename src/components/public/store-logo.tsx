import Image from 'next/image';

import { BrandMark } from '@/components/brand-mark';
import { IMAGE_OPTIMISER_HOSTS } from '@/lib/env';

/**
 * The shop's logo, or the application's own storefront mark when none is set.
 *
 * A missing logo must not leave a hole in the header: a store that has just been set
 * up would show an empty box until the owner uploaded one. The fallback is the original
 * brand mark (see `BrandMark`), never a letter monogram.
 */
export function StoreLogo({
  logoUrl,
  size = 34,
}: {
  logoUrl: string;
  storeName: string;
  size?: number;
}) {
  const optimisable = (() => {
    if (!logoUrl) return false;
    try {
      const { hostname, protocol } = new URL(logoUrl);
      return protocol === 'https:' && IMAGE_OPTIMISER_HOSTS.includes(hostname);
    } catch {
      return false;
    }
  })();

  if (logoUrl && optimisable) {
    return (
      <span
        className="relative shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white"
        style={{ width: size, height: size }}
      >
        <Image src={logoUrl} alt="" fill sizes={`${size}px`} className="object-contain p-0.5" />
      </span>
    );
  }

  if (logoUrl) {
    return (
      <span
        className="shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white"
        style={{ width: size, height: size }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- unlisted host */}
        <img src={logoUrl} alt="" className="h-full w-full object-contain p-0.5" />
      </span>
    );
  }

  return <BrandMark size={size} />;
}
