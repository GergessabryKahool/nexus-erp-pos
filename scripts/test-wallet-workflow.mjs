// Compatibility entry point for the former live-wallet smoke test. The security
// suite creates its own actors, credentials, transfers and disposable database.
console.log('Running the isolated wallet/authorization security suite.');
await import('./test-audit-security.mjs');
