import Image from 'next/image';

import { hostIsOptimisable } from '@/lib/env';
import { getStoreIcons } from '@/lib/logo-url';
import { cn } from '@/lib/utils';

type LogoProps = { logoUrl: string | undefined };

/** Unknown settings reserve space. Only a confirmed empty value uses the default mark. */
export function StoreLogo({ logoUrl, size = 34 }: LogoProps & { size?: number }) {
  const style = { width: size, height: size };
  if (logoUrl === undefined) return <span aria-hidden="true" style={style} />;

  const url = logoUrl.trim();
  return (
    <Image
      src={url || '/brand/storefront-mark.svg'}
      alt=""
      width={size}
      height={size}
      style={style}
      loading="eager"
      unoptimized={!url || !hostIsOptimisable(url)}
      className={cn(
        'shrink-0 object-contain',
        url && 'rounded-lg border border-slate-200 bg-white p-0.5',
      )}
    />
  );
}

/** React hoists these links to the head and replaces them when the admin saves a logo. */
export function StoreIcons({ logoUrl }: LogoProps) {
  if (logoUrl === undefined) return null;
  const { icon, apple } = getStoreIcons(logoUrl);
  return (
    <>
      <link rel="icon" href={icon} />
      {apple && <link rel="apple-touch-icon" href={apple} />}
    </>
  );
}
