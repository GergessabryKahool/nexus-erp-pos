import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/lib/security/session';
import { authCookieOptions } from '@/lib/security/cookies';
import { assertSameOrigin, jsonError } from '@/lib/server/http';
import { cookies } from 'next/headers';
import { revokeAuthSession } from '@/lib/server/auth-sessions';
import { actorForSessionToken } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { trustedClientAddress } from '@/lib/security/trusted-client-address';

import { BACKEND_ACCESS_COOKIE } from '@/lib/security/backend-access';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    const actor = await actorForSessionToken(token).catch(() => null);
    await revokeAuthSession(token);
    if (actor) {
      const ip = trustedClientAddress(request.headers.get('x-forwarded-for'), process.env.TRUSTED_PROXY_HOPS);
      await query(
        `INSERT INTO audit_logs(user_id,action,entity_type,entity_id,ip) VALUES($1,'LOGOUT','user',$1,$2::inet)`,
        [actor.id, ip],
      ).catch(() => {});
    }
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, '', authCookieOptions(request, 0));
    response.cookies.set(BACKEND_ACCESS_COOKIE, '', authCookieOptions(request, 0));
    return response;
  } catch (error) { return jsonError(error); }
}
