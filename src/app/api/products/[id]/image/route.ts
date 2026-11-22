import { createHash } from 'node:crypto';
import { requirePermission } from '@/lib/server/auth';
import { query } from '@/lib/server/db';
import { jsonError, requiredUuid } from '@/lib/server/http';

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  try {
    await requirePermission('products.view');
    const { id } = await context.params;
    const row = (await query<{ data: Buffer; contentType: string }>(
      'SELECT image_data AS data,image_content_type AS "contentType" FROM products WHERE id=$1',
      [requiredUuid(id, 'Product')]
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
      'X-Content-Type-Options': 'nosniff',
    } });
  } catch (error) { return jsonError(error); }
}
