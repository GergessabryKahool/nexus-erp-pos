import { readJsonObject } from '@/lib/server/http';
import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { requireAnyPermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, requiredUuid } from '@/lib/server/http';

export async function GET() {
  try {
    const actor = await requireAnyPermission('notifications.view','support.view','support.create','support.reply','support.manage','support.approve','support.assign');
    const globalNotifications = actor.permissions.includes('system.admin') || actor.permissions.includes('notifications.view');
    const notifications = await query(`SELECT n.id, n.severity, n.title, n.body, n.entity_type AS "entityType", n.entity_id AS "entityId", COALESCE(r.read_at, n.read_at) AS "readAt", n.created_at AS "createdAt" FROM notifications n LEFT JOIN notification_reads r ON r.notification_id=n.id AND r.user_id=$1 WHERE n.user_id = $1 OR ($2::boolean AND n.user_id IS NULL) ORDER BY n.created_at DESC LIMIT 100`, [actor.id, globalNotifications]);
    return NextResponse.json({ notifications: notifications.rows });
  } catch (error) { return jsonError(error); }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireAnyPermission('notifications.view','support.view','support.create','support.reply','support.manage','support.approve','support.assign');
    const globalNotifications = actor.permissions.includes('system.admin') || actor.permissions.includes('notifications.view');
    assertSameOrigin(request);
    const body = await readJsonObject(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('VALIDATION:Invalid notification update.');
    if (body.all === true) {
      const result = await query(`INSERT INTO notification_reads (notification_id,user_id)
        SELECT id,$1 FROM notifications WHERE read_at IS NULL AND (user_id=$1 OR ($2::boolean AND user_id IS NULL))
        ON CONFLICT DO NOTHING RETURNING notification_id`, [actor.id, globalNotifications]);
      await query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL', [actor.id]);
      return NextResponse.json({ ok: true, changed: result.rowCount || 0 });
    }
    const id = requiredUuid(body.id, 'Notification');
    const result = await query(`INSERT INTO notification_reads (notification_id,user_id) SELECT id,$2 FROM notifications WHERE id=$1 AND read_at IS NULL AND (user_id=$2 OR ($3::boolean AND user_id IS NULL)) ON CONFLICT DO NOTHING RETURNING notification_id`, [id, actor.id, globalNotifications]);
    await query('UPDATE notifications SET read_at=now() WHERE id=$1 AND user_id=$2 AND read_at IS NULL', [id, actor.id]);
    return NextResponse.json({ ok: true, changed: Boolean(result.rowCount) });
  } catch (error) { return jsonError(error); }
}
