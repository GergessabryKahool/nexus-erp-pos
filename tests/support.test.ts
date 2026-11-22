import test from 'node:test';
import assert from 'node:assert/strict';
import { canApproveSupportTicket, canTransitionSupportStatus, supportNotificationSeverity, supportSlaHours, supportTicketReference } from '../src/lib/domain/support';
import { permissionCatalog } from '../src/lib/permissions';
import { customerServicePermissions, supportApproverPermissions } from '../src/lib/role-presets';
import sharp from 'sharp';
import { readLimitedFormData } from '../src/lib/server/http';
import { detectSupportFileType, normalizeSupportAttachment } from '../src/lib/server/support-files';

test('support ticket lifecycle allows only intended status transitions', () => {
  assert.equal(canTransitionSupportStatus('OPEN','IN_PROGRESS'), true);
  assert.equal(canTransitionSupportStatus('IN_PROGRESS','RESOLVED'), true);
  assert.equal(canTransitionSupportStatus('RESOLVED','CLOSED'), true);
  assert.equal(canTransitionSupportStatus('CLOSED','OPEN'), true);
  assert.equal(canTransitionSupportStatus('PENDING_APPROVAL','RESOLVED'), false);
  assert.equal(canTransitionSupportStatus('REJECTED','OPEN'), false);
  assert.equal(canTransitionSupportStatus('OPEN','CLOSED'), false);
});

test('ticket importance maps to the visible notification urgency', () => {
  assert.equal(supportNotificationSeverity('NORMAL'), 'INFO');
  assert.equal(supportNotificationSeverity('IMPORTANT'), 'WARNING');
  assert.equal(supportNotificationSeverity('URGENT'), 'WARNING');
  assert.equal(supportNotificationSeverity('CRITICAL'), 'CRITICAL');
});

test('support ticket references are stable, padded SR numbers', () => {
  assert.equal(supportTicketReference('1'), 'SR-000001');
  assert.equal(supportTicketReference('1234567'), 'SR-1234567');
});

test('support response targets scale with ticket priority', () => {
  assert.equal(supportSlaHours('CRITICAL'), 1);
  assert.equal(supportSlaHours('URGENT'), 4);
  assert.equal(supportSlaHours('IMPORTANT'), 24);
  assert.equal(supportSlaHours('NORMAL'), 72);
});

test('ticket creators cannot approve their own approval-required tickets', () => {
  assert.equal(canApproveSupportTicket('user-a','user-a'), false);
  assert.equal(canApproveSupportTicket('user-a','manager-b'), true);
});

test('support actions have individual server permissions', () => {
  for (const code of ['support.view','support.create','support.reply','support.manage','support.approve','support.assign']) {
    assert.ok(permissionCatalog.includes(code as typeof permissionCatalog[number]));
  }
});

test('customer-service and approver presets stay branch-support scoped and separate approval from handling', () => {
  for (const code of ['support.view','support.create','support.reply','support.manage','support.assign','notifications.view']) {
    assert.ok(customerServicePermissions.includes(code as typeof customerServicePermissions[number]));
  }
  assert.equal(customerServicePermissions.includes('support.approve'), false);
  assert.equal(customerServicePermissions.includes('system.admin'), false);
  assert.deepEqual([...supportApproverPermissions].sort(), ['dashboard.view','notifications.view','support.approve','support.view'].sort());
});

test('support file type checks use content signatures and reject active web formats', () => {
  assert.equal(detectSupportFileType(Buffer.from('%PDF-1.7'))?.contentType, 'application/pdf');
  assert.equal(detectSupportFileType(Buffer.from('<svg onload="alert(1)">')), null);
  assert.equal(detectSupportFileType(Buffer.from('<!doctype html>')), null);
});

test('support images are decoded, normalized, and stored without unsafe original paths', async () => {
  const png=await sharp({create:{width:2,height:2,channels:3,background:'#ffffff'}}).png().toBuffer();
  const normalized=await normalizeSupportAttachment('..\\private\\photo.png','image/png',png);
  assert.equal(normalized.contentType,'image/webp');
  assert.match(normalized.name,/^private_photo\.webp$/);
  const detected=detectSupportFileType(normalized.bytes);
  assert.ok(detected);
  assert.equal(detected.contentType,'image/webp');
  await assert.rejects(normalizeSupportAttachment('bad.png','image/jpeg',png),/does not match/);
});

test('multipart parsing stops at the configured byte limit before parsing an upload', async () => {
  const request=new Request('http://localhost/api/support/test',{method:'POST',headers:{'content-type':'multipart/form-data; boundary=untrusted'},body:new Blob([new Uint8Array(256)])});
  await assert.rejects(readLimitedFormData(request,64),/VALIDATION:Uploaded content exceeds/);
});
