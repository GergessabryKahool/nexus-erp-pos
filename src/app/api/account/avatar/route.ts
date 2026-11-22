import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireActor } from '@/lib/server/auth';
import { query, transaction } from '@/lib/server/db';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { normalizeImageDataUrl } from '@/lib/server/images';

export async function GET(request: Request) {
  try {
    const actor = await requireActor();
    const row = (await query<{ data: Buffer; contentType: string }>(
      'SELECT avatar_data AS data, avatar_content_type AS "contentType" FROM users WHERE id=$1 AND active=true', [actor.id]
    )).rows[0];
    if (!row?.data) return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });

    const etag = `"${createHash('md5').update(row.data).digest('hex')}"`;
    if (request.headers.get('if-none-match') === etag) {
      return new Response(null, {
        status: 304,
        headers: {
          'ETag': etag,
          'Cache-Control': 'private, no-store',
        },
      });
    }

    return new Response(new Uint8Array(row.data), { headers: {
      'Content-Type': row.contentType,
      'Cache-Control': 'private, no-store',
      'ETag': etag,
      'X-Content-Type-Options': 'nosniff'
    } });
  } catch (error) { return jsonError(error); }
}

export async function HEAD() {
  try {
    const actor = await requireActor();
    const row = (await query<{ hasAvatar: boolean }>(
      'SELECT avatar_data IS NOT NULL AS "hasAvatar" FROM users WHERE id=$1 AND active=true', [actor.id]
    )).rows[0];
    return new Response(null, { status: row?.hasAvatar ? 204 : 404, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requireActor();
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    const image = await normalizeImageDataUrl(body.imageDataUrl, 1_000_000);
    await transaction(async client => {
      await client.query('UPDATE users SET avatar_data=$2,avatar_content_type=$3,avatar_updated_at=now(),updated_at=now() WHERE id=$1 AND active=true', [actor.id, image.data, image.contentType]);
      await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id) VALUES($1,'ACCOUNT_AVATAR_UPDATED','user',$1)", [actor.id]);
    });
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}

export async function DELETE(request: Request) {
  try {
    const actor = await requireActor();
    assertSameOrigin(request);
    await transaction(async client => {
      await client.query('UPDATE users SET avatar_data=NULL,avatar_content_type=NULL,avatar_updated_at=NULL,updated_at=now() WHERE id=$1 AND active=true', [actor.id]);
      await client.query("INSERT INTO audit_logs(user_id,action,entity_type,entity_id) VALUES($1,'ACCOUNT_AVATAR_REMOVED','user',$1)", [actor.id]);
    });
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return jsonError(error); }
}
