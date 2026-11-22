import { NextResponse } from 'next/server';
import { AuthorizationError, requireBackendPermission } from '@/lib/server/auth';
import { assertSameOrigin, jsonError, readJsonObject } from '@/lib/server/http';
import { query } from '@/lib/server/db';
import { createDatabaseBackup, createJsonDatabaseBackup, encryptBackupPayload, pgDumpBinary } from '@/lib/server/backup';
import { enumValue, strictFields } from '@/lib/domain/request-validation';
import { consumeRequestQuota } from '@/lib/server/request-rate-limit';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const actor = await requireBackendPermission('backend.backup');
    if (actor.branchId) throw new AuthorizationError('تصدير قاعدة البيانات كاملة متاح للحسابات ذات النطاق العام فقط.');
    const configured = await pgDumpBinary().then(() => true).catch(() => false);
    const last = (await query("SELECT created_at FROM audit_logs WHERE action='DATABASE_BACKUP_EXPORTED' ORDER BY created_at DESC LIMIT 1")).rows[0];
    return NextResponse.json({ configured, lastExport: last?.created_at || null, maxArchiveMB: 64 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireBackendPermission('backend.backup');
    assertSameOrigin(request);
    if (actor.branchId) throw new AuthorizationError('تصدير قاعدة البيانات كاملة متاح للحسابات ذات النطاق العام فقط.');

    const body = await readJsonObject(request,4096);
    strictFields(body,['format']);
    const url = new URL(request.url);
    for(const key of url.searchParams.keys())if(key!=='format'||url.searchParams.getAll(key).length!==1)throw new Error('VALIDATION:Invalid backup query.');
    const format=enumValue(body.format??url.searchParams.get('format')??'dump',['json','dump'],'Backup format');
    if(body.format&&url.searchParams.has('format')&&body.format!==url.searchParams.get('format'))throw new Error('VALIDATION:Conflicting backup formats.');
    const quota=await consumeRequestQuota('backup.export',actor.id,3,10*60_000);
    if(!quota.allowed)return NextResponse.json({error:'Too many backup requests.'},{status:429,headers:{'Retry-After':'600'}});

    const dateStr = new Date().toISOString().slice(0, 10);

    if (format === 'json') {
      const jsonBackup = await createJsonDatabaseBackup();
      const packaged = encryptBackupPayload(Buffer.from(jsonBackup, 'utf8'));
      await query("INSERT INTO audit_logs (user_id,action,entity_type,after_data) VALUES ($1,'DATABASE_BACKUP_EXPORTED','system',$2)", [
        actor.id,
        JSON.stringify({ format: 'json', encrypted: packaged.encrypted, bytes: packaged.buffer.length })
      ]);

      return new NextResponse(new Uint8Array(packaged.buffer), {
        headers: {
          'Content-Type': packaged.encrypted ? 'application/octet-stream' : 'application/json',
          'Content-Disposition': `attachment; filename="nexus-erp-pos-${dateStr}-snapshot${packaged.encrypted ? '.json.enc' : '.json'}"`,
          'Cache-Control': 'no-store'
        }
      });
    }

    const backup = await createDatabaseBackup();
    const packaged = encryptBackupPayload(backup);
    await query("INSERT INTO audit_logs (user_id,action,entity_type,after_data) VALUES ($1,'DATABASE_BACKUP_EXPORTED','system',$2)", [
      actor.id,
      JSON.stringify({ format: 'dump', encrypted: packaged.encrypted, bytes: packaged.buffer.length })
    ]);

    return new NextResponse(new Uint8Array(packaged.buffer), {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="nexus-erp-pos-${dateStr}${packaged.encrypted ? '.dump.enc' : '.dump'}"`,
        'Cache-Control': 'no-store'
      }
    });
  } catch (error) {
    return jsonError(error);
  }
}
