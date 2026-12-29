import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { z } from 'zod';

import { ApiError, request } from '@/lib/api/api';
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME, SITE_URL } from '@/lib/env';
import { SUPPORTED_LOCALES } from '@/lib/i18n/locale';
import { translateOnServer } from '@/lib/i18n/translate-server';
import type { AdminProfile } from '@/types/api';

export const runtime = 'nodejs';

const bodySchema = z.union([
  z.strictObject({ from: z.enum(SUPPORTED_LOCALES), text: z.string().max(4000).trim().min(1) }),
  z.strictObject({ warmup: z.literal(true) }),
]);
const headers = { 'Cache-Control': 'private, no-store' };

function failure(status: number, message: string) {
  return Response.json(
    {
      success: false,
      statusCode: status,
      message,
      path: '/api/translate',
      timestamp: new Date().toISOString(),
    },
    { status, headers },
  );
}

function isSameOrigin(req: NextRequest) {
  const origin = req.headers.get('origin');
  const site = req.headers.get('sec-fetch-site');
  return (
    (!site || site === 'same-origin') &&
    (origin === req.nextUrl.origin || origin === new URL(SITE_URL).origin)
  );
}

export async function POST(req: NextRequest) {
  const session = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!session) return failure(401, 'Sign in required.');
  const csrfCookie = req.cookies.get(CSRF_COOKIE_NAME)?.value ?? '';
  const csrf = Buffer.from(csrfCookie);
  const token = Buffer.from(req.headers.get('x-csrf-token') ?? '');
  if (
    !isSameOrigin(req) ||
    !csrf.length ||
    csrf.length !== token.length ||
    !timingSafeEqual(csrf, token)
  ) {
    return failure(403, 'Forbidden.');
  }
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return failure(415, 'JSON required.');
  }
  if (Number(req.headers.get('content-length')) > 32_768) return failure(413, 'Request too large.');
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return failure(400, 'Invalid translation request.');

  const input = 'warmup' in body.data ? null : body.data;
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(input ? 1_850 : 5_000)]);
  try {
    // Only the API validates and revokes sessions. Never forward the field text
    // to it, or cache the result of the session check between requests.
    const admin = await request<AdminProfile>('/api/admin/auth/me', {
      cookieHeader: [
        `${SESSION_COOKIE_NAME}=${encodeURIComponent(session)}`,
        `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfCookie)}`,
      ].join('; '),
      next: { revalidate: 0 },
      signal,
    });
    if (!admin?.id) return failure(401, 'Sign in required.');
    signal.throwIfAborted();
    // Also enforce the deadline while the request is queued behind another field.
    const text = await Promise.race([
      translateOnServer(input, signal),
      new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      }),
    ]);
    return Response.json(
      { success: true, message: 'Translation ready.', data: { text } },
      { headers },
    );
  } catch (error) {
    if (signal.aborted) return failure(504, 'Translation timed out.');
    if (error instanceof ApiError && (error.isUnauthorized || error.isForbidden)) {
      return failure(error.status, 'Sign in required.');
    }
    return failure(503, 'Translation unavailable.');
  }
}
