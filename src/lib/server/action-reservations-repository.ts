import type { PoolClient } from 'pg';
import type { ActionInput, ActionResult } from '@/lib/domain/action-input';
import { assertActorBranch, type Actor } from '@/lib/server/auth';
export async function runReservationAction(client: PoolClient, action: string, body: ActionInput, actor: Actor): Promise<ActionResult> {
    let id: string;
    if (action === 'reservation-create') {
        const table = (await client.query('SELECT branch_id,seats,status FROM restaurant_tables WHERE id=$1 FOR UPDATE', [body.string('tableId')])).rows[0];
        if (!table || table.status === 'OUT_OF_SERVICE')
            throw new Error('VALIDATION:Table is unavailable.');
        assertActorBranch(actor, table.branch_id);
        if (!Number.isInteger(body.number('partySize')) || body.number('partySize') > table.seats || !Number.isInteger(body.number('duration')) || body.number('duration') > 720)
            throw new Error('VALIDATION:Guest count must fit the table; duration must be 15–720 whole minutes.');
        const endsAt = new Date(Date.parse(body.string('startsAt')) + body.number('duration') * 60000).toISOString();
        if ((await client.query("SELECT 1 FROM reservations WHERE table_id=$1 AND status IN ('PENDING','CONFIRMED','SEATED') AND reserved_at<$3 AND ends_at>$2", [body.string('tableId'), body.string('startsAt'), endsAt])).rowCount)
            throw new Error('VALIDATION:This reservation overlaps another booking.');
        id = (await client.query('INSERT INTO reservations (branch_id,table_id,guest_name,guest_phone,party_size,reserved_at,ends_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [table.branch_id, body.string('tableId'), body.string('guestName'), body.optionalString('guestPhone'), body.number('partySize'), body.string('startsAt'), endsAt])).rows[0].id;
    }
    else if (action === 'reservation-cancel') {
        const nextStatus = body.optionalString('status') || 'CANCELLED';
        const row = (await client.query('SELECT branch_id,status FROM reservations WHERE id=$1 FOR UPDATE', [body.string('id')])).rows[0];
        const allowed = nextStatus === 'CONFIRMED' ? ['PENDING'] : ['PENDING', 'CONFIRMED'];
        if (!row || !allowed.includes(row.status))
            throw new Error('VALIDATION:Open reservation was not found.');
        assertActorBranch(actor, row.branch_id);
        await client.query('UPDATE reservations SET status=$2 WHERE id=$1', [body.string('id'), nextStatus]);
        id = body.string('id');
    }
    else {
        throw new Error('Unknown server action operation.');
    }
    return { id };
}
