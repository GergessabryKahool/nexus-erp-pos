import pg from 'pg';
process.loadEnvFile('.env.local');
for (const key of ['DATABASE_URL', 'SESSION_SECRET', 'SEED_ADMIN_PASSWORD', 'SEED_ADMIN_EMAIL', 'APP_BASE_URL', 'RESEND_API_KEY', 'PASSWORD_RESET_FROM']) {
  console.log(`${key}: ${process.env[key] ? 'configured' : 'missing'}`);
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
try {
  const result = await pool.query(`SELECT current_database() AS database, current_user AS role,
    (SELECT COUNT(*)::int FROM schema_migrations) AS migrations,
    (SELECT COUNT(*)::int FROM sales) AS sales,
    (SELECT COUNT(*)::int FROM products) AS products,
    (SELECT rolcreatedb FROM pg_roles WHERE rolname = current_user) AS can_create_test_database`);
  console.log(JSON.stringify(result.rows[0]));
} catch (error) { console.log(`Database check failed: ${error.code || error.name}`); process.exitCode = 1; }
finally { await pool.end(); }
try { const response = await fetch('http://localhost:3000/api/health', { signal: AbortSignal.timeout(5000) }); console.log(`HTTP health: ${response.status}`); }
catch { console.log('HTTP health: no server on port 3000'); }
