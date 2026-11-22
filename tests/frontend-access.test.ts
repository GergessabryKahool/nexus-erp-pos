import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import GoogleSignIn from '../src/components/google-sign-in';
import WalletPaymentsPanel from '../src/components/wallet-payments-panel';
import { assistantSupportAccess } from '../src/lib/client/assistant-access';

test('Google sign-in without a public client ID offers credential login instead of a simulated account form', () => {
 const html = renderToStaticMarkup(createElement(GoogleSignIn, { lang: 'en', clientId: '', onCredential: () => {} }));
 assert.match(html, /Google sign-in is unavailable/);
 assert.doesNotMatch(html, /<input|<button|accounts\.google\.com/);
});

test('wallet UI denies absent roles and read-only finance viewers cannot see mutation controls', () => {
 const denied = renderToStaticMarkup(createElement(WalletPaymentsPanel, { lang: 'en', permissions: [] }));
 assert.match(denied, /do not have access to wallet transfers/);
 assert.doesNotMatch(denied, /Transfer Logs|Paste Incoming SMS/);
 const readOnly = renderToStaticMarkup(createElement(WalletPaymentsPanel, { lang: 'en', permissions: ['cash.view'] }));
 assert.match(readOnly, /Transfer Logs/);
 assert.doesNotMatch(readOnly, /Paste Incoming SMS|Match &amp; Confirm/);
});

test('finance reconciliation role can access the bounded manual message form', () => {
 const html = renderToStaticMarkup(createElement(WalletPaymentsPanel, { lang: 'en', permissions: ['accounting.reconcile'] }));
 assert.match(html, /Paste Incoming SMS/);
 assert.match(html, /maxLength="2000"/);
 assert.match(html, /Transfer message/);
});

test('assistant ticket entry points require support permissions and creation is separately restricted', () => {
 assert.deepEqual(assistantSupportAccess([]), { canQuery: false, canCreate: false });
 assert.deepEqual(assistantSupportAccess(['sales.create', 'cash.view']), { canQuery: false, canCreate: false });
 assert.deepEqual(assistantSupportAccess(['support.reply']), { canQuery: true, canCreate: false });
 assert.deepEqual(assistantSupportAccess(['support.create']), { canQuery: true, canCreate: true });
 assert.deepEqual(assistantSupportAccess(['system.admin']), { canQuery: true, canCreate: true });
});
