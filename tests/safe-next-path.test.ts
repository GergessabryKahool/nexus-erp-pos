import test from 'node:test';
import assert from 'node:assert/strict';
import { safeNextPath } from '../src/lib/client/safe-next-path';

test('safeNextPath keeps same-origin application paths with query and hash', () => {
  assert.equal(safeNextPath('/operations'), '/operations');
  assert.equal(safeNextPath('/?tab=report-daily#top'), '/?tab=report-daily#top');
  assert.equal(safeNextPath('/manage/customer-reviews'), '/manage/customer-reviews');
});

test('safeNextPath rejects open redirects, schemes, control characters and auth/API loops', () => {
  for (const value of [null, undefined, '', '   ', 'https://evil.example', '//evil.example', '/\\evil.example', '\\\\evil', 'javascript:alert(1)', '/ok\u0000x', '/a\nb', '/login', '/LOGIN?next=/x', '/register', '/api/auth/logout', 'operations', '/' + 'a'.repeat(600)]) {
    assert.equal(safeNextPath(value as string | null | undefined), '/', `expected fallback for ${JSON.stringify(value)}`);
  }
  assert.equal(safeNextPath('//evil', '/backend'), '/backend');
});
