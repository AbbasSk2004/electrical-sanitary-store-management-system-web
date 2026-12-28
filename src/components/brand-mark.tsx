import Image from 'next/image';

import { cn } from '@/lib/utils';

/**
 * The application's own mark: an original storefront icon.
 *
 * Used wherever the shop has not uploaded a logo — the storefront header, the admin
 * sidebar, the login page and the browser tab (see `app/icon.svg`). It is a plain
 * locally-stored SVG, so it costs no request to a third party and cannot break.
 */
export const BRAND_MARK_SRC = '/brand/storefront-mark.svg';

export function BrandMark({
  size = 32,
  className,
  /** A dark tile behind the mark, for surfaces where a bare green glyph has low contrast. */
  onDark = false,
}: {
  size?: number;
  className?: string;
  onDark?: boolean;
}) {
  if (onDark) {
    return (
      <span
        className={cn(
          'flex shrink-0 items-center justify-center rounded-lg bg-emerald-800',
          className,
        )}
        style={{ width: size, height: size }}
      >
        <Image
          src={BRAND_MARK_SRC}
          alt=""
          width={size}
          height={size}
          className="h-[70%] w-[70%]"
          priority
        />
      </span>
    );
  }

  return (
    <Image
      src={BRAND_MARK_SRC}
      alt=""
      width={size}
      height={size}
      className={cn('shrink-0', className)}
      style={{ width: size, height: size }}
      priority
    />
  );
}
