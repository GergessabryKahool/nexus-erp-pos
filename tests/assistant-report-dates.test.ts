import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import test from 'node:test';
import { Pool } from 'pg';
import type { Actor } from '../src/lib/server/auth';
import { getLiveSystemStats, getSalesReport } from '../src/lib/server/assistant-reports';

const branchId = '11111111-1111-4111-8111-111111111111';
const otherBranchId = '22222222-2222-4222-8222-222222222222';
const actor: Actor = { id: randomUUID(), branchId, username: 'fixture', displayName: 'Fixture', permissions: ['sales.view'] };
type Statement = { sql: string; values: unknown[] };

test('assistant sales queries use Cairo half-open completion ranges for day, month and exactly seven calendar dates', async () => {
  const originalPool = global.__gergesPool;
  const statements: Statement[] = [];
  global.__gergesPool = {
    async query(sql: string, values: unknown[] = []) {
      statements.push({ sql, values });
      return { rows: [{ count: '0', total: '0', subtotal: '0', tax: '0', discount: '0', name: 'Fixture', qty: '0', revenue: '0', method: 'CARD' }], rowCount: 1 };
    },
  } as unknown as Pool;
  try {
    for (const scenario of [
      { now: '2026-07-31T20:59:59Z', today: '2026-07-31', tomorrow: '2026-08-01', month: '2026-07-01', next: '2026-08-01', week: '2026-07-25' },
      { now: '2026-07-31T21:00:00Z', today: '2026-08-01', tomorrow: '2026-08-02', month: '2026-08-01', next: '2026-09-01', week: '2026-07-26' },
      { now: '2026-12-31T22:00:00Z', today: '2027-01-01', tomorrow: '2027-01-02', month: '2027-01-01', next: '2027-02-01', week: '2026-12-26' },
      { now: '2024-02-29T12:00:00Z', today: '2024-02-29', tomorrow: '2024-03-01', month: '2024-02-01', next: '2024-03-01', week: '2024-02-23' },
    ]) {
      statements.length = 0;
      const now = new Date(scenario.now);
      await getSalesReport(actor, now);
      await getLiveSystemStats(actor, now);
      const sales = statements.filter(statement => /(?:FROM|JOIN) sales s/u.test(statement.sql));
      assert.equal(sales.length, 6);
      assert.deepEqual(sales.map(statement => statement.values), [
        [branchId, scenario.today, scenario.tomorrow], [branchId, scenario.month, scenario.next],
        [branchId, scenario.week, scenario.tomorrow], [branchId, scenario.today, scenario.tomorrow],
        [branchId, scenario.today, scenario.tomorrow], [branchId, scenario.month, scenario.next],
      ]);
      for (const { sql } of sales) {
        assert.match(sql, /s\.status IN \('COMPLETED','RETURNED'\)/u);
        assert.match(sql, /s\.completed_at >= \(\$2::date::timestamp AT TIME ZONE 'Africa\/Cairo'\)/u);
        assert.match(sql, /s\.completed_at < \(\$3::date::timestamp AT TIME ZONE 'Africa\/Cairo'\)/u);
        assert.doesNotMatch(sql, /CURRENT_DATE|created_at|date_trunc/u);
      }
    }
  } finally { global.__gergesPool = originalPool; }
});

test('assistant report clocks preserve permission boundaries and administrator branch scope', async () => {
  const originalPool = global.__gergesPool;
  const valuesSeen: unknown[][] = [];
  global.__gergesPool = { async query(_sql: string, values: unknown[] = []) { valuesSeen.push(values); return { rows: [], rowCount: 0 }; } } as unknown as Pool;
  try {
    await assert.rejects(getSalesReport({ ...actor, permissions: [] }, new Date('2026-07-15T12:00:00Z')));
    assert.equal(valuesSeen.length, 0);
    await getSalesReport({ ...actor, permissions: ['system.admin'] }, new Date('2026-07-15T12:00:00Z'));
    assert.ok(valuesSeen.every(values => values[0] === null));
  } finally { global.__gergesPool = originalPool; }
});

const runDatabaseFixture = process.env.RUN_ASSISTANT_REPORT_DB_TESTS === '1';

test('isolated PostgreSQL executes assistant reports across UTC offsets, Cairo DST boundaries and completed-sale states', { skip: !runDatabaseFixture }, async () => {
  const originalPool = global.__gergesPool;
  const databasePattern = /^assistant_report_audit_\d{13}_[a-f0-9]{12}$/u;
  const databaseName = `assistant_report_audit_${Date.now()}_${randomBytes(6).toString('hex')}`;
  let maintenance: Pool | undefined;
  let fixture: Pool | undefined;
  let created = false;
  let removed = false;
  let assertions = 0;
  const scenarios = [
    { name: 'winter', now: '2026-02-15T12:00:00Z', day: ['2026-02-14T22:00:00Z', '2026-02-15T22:00:00Z'], month: ['2026-01-31T22:00:00Z', '2026-02-28T22:00:00Z'], week: '2026-02-08T22:00:00Z', hours: 24 },
    { name: 'summer', now: '2026-07-15T12:00:00Z', day: ['2026-07-14T21:00:00Z', '2026-07-15T21:00:00Z'], month: ['2026-06-30T21:00:00Z', '2026-07-31T21:00:00Z'], week: '2026-07-08T21:00:00Z', hours: 24 },
    { name: 'spring-23-hour-day', now: '2026-04-24T12:00:00Z', day: ['2026-04-23T22:00:00Z', '2026-04-24T21:00:00Z'], month: ['2026-03-31T22:00:00Z', '2026-04-30T21:00:00Z'], week: '2026-04-17T22:00:00Z', hours: 23 },
    { name: 'autumn-25-hour-day', now: '2026-10-29T12:00:00Z', day: ['2026-10-28T21:00:00Z', '2026-10-29T22:00:00Z'], month: ['2026-09-30T21:00:00Z', '2026-10-31T22:00:00Z'], week: '2026-10-22T21:00:00Z', hours: 25 },
    { name: 'leap-month', now: '2024-02-29T12:00:00Z', day: ['2024-02-28T22:00:00Z', '2024-02-29T22:00:00Z'], month: ['2024-01-31T22:00:00Z', '2024-02-29T22:00:00Z'], week: '2024-02-22T22:00:00Z', hours: 24 },
  ];
  const databaseTimezones = ['UTC', 'Pacific/Honolulu', 'Asia/Tokyo'];
  try {
    process.loadEnvFile('.env.local');
    const source = new URL(process.env.DATABASE_URL || '');
    assert.ok(['postgres:', 'postgresql:'].includes(source.protocol));
    assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(source.hostname));
    assert.match(databaseName, databasePattern);
    const maintenanceUrl = new URL(source);
    maintenanceUrl.pathname = '/postgres'; maintenanceUrl.search = ''; maintenanceUrl.hash = '';
    const fixtureUrl = new URL(maintenanceUrl); fixtureUrl.pathname = `/${databaseName}`;
    assert.notEqual(fixtureUrl.pathname, source.pathname);
    maintenance = new Pool({ connectionString: maintenanceUrl.toString(), connectionTimeoutMillis: 5000, max: 1 });
    await maintenance.query(`CREATE DATABASE "${databaseName}"`);
    created = true;
    fixture = new Pool({ connectionString: fixtureUrl.toString(), connectionTimeoutMillis: 5000, max: 1 });
    assert.equal((await fixture.query('SELECT current_database() AS name')).rows[0].name, databaseName);
    await fixture.query(`CREATE TABLE branches(id uuid PRIMARY KEY,name text,code text,active boolean);
      CREATE TABLE sales(id uuid PRIMARY KEY,branch_id uuid,status text,total numeric,subtotal numeric,tax_total numeric,discount_total numeric,completed_at timestamptz,created_at timestamptz);
      CREATE INDEX assistant_fixture_completed_idx ON sales(completed_at) WHERE status IN ('COMPLETED','RETURNED');
      CREATE TABLE products(id uuid PRIMARY KEY,name text,sku text);
      CREATE TABLE units(id uuid PRIMARY KEY,name text);
      CREATE TABLE sale_items(sale_id uuid,product_id uuid,unit_id uuid,quantity numeric,line_total numeric);
      CREATE TABLE sale_payments(sale_id uuid,method text,amount numeric);`);
    const productId = randomUUID(), unitId = randomUUID();
    await fixture.query("INSERT INTO branches VALUES($1,'Own branch','OWN',true),($2,'Other branch','OTHER',true)", [branchId, otherBranchId]);
    await fixture.query("INSERT INTO products VALUES($1,'Fixture product','REPORT-FIXTURE')", [productId]);
    await fixture.query("INSERT INTO units VALUES($1,'Piece')", [unitId]);
    const captured: Statement[] = [];
    const isolated = fixture;
    global.__gergesPool = { async query(sql: string, values: unknown[] = []) { captured.push({ sql, values }); return isolated.query(sql, values); } } as unknown as Pool;
    for (const scenario of scenarios) {
      await fixture.query('TRUNCATE sales,sale_items,sale_payments');
      const dayStart = Date.parse(scenario.day[0]), dayEnd = Date.parse(scenario.day[1]);
      assert.equal((dayEnd - dayStart) / 3_600_000, scenario.hours);
      const fixtures = [
        { at: dayStart - 1, total: 1, status: 'COMPLETED', branch: branchId },
        { at: dayStart, total: 10, status: 'COMPLETED', branch: branchId },
        { at: dayEnd - 1, total: 20, status: 'RETURNED', branch: branchId },
        { at: dayEnd, total: 30, status: 'COMPLETED', branch: branchId },
        { at: Date.parse(scenario.week), total: 40, status: 'COMPLETED', branch: branchId },
        { at: Date.parse(scenario.week) - 1, total: 50, status: 'COMPLETED', branch: branchId },
        { at: Date.parse(scenario.month[0]), total: 60, status: 'COMPLETED', branch: branchId },
        { at: Date.parse(scenario.month[0]) - 1, total: 70, status: 'COMPLETED', branch: branchId },
        { at: Date.parse(scenario.month[1]), total: 80, status: 'COMPLETED', branch: branchId },
        { at: dayStart, total: 900, status: 'HELD', branch: branchId },
        { at: dayStart, total: 900, status: 'VOID', branch: branchId },
        { at: dayStart, total: 900, status: 'COMPLETED', branch: otherBranchId },
        { at: null, total: 900, status: 'COMPLETED', branch: branchId },
      ];
      for (const row of fixtures) {
        const id = randomUUID();
        await fixture.query("INSERT INTO sales VALUES($1,$2,$3,$4,$4,0,0,$5,'1999-01-01T00:00:00Z')", [id, row.branch, row.status, row.total, row.at === null ? null : new Date(row.at)]);
        await fixture.query('INSERT INTO sale_items VALUES($1,$2,$3,1,$4)', [id, productId, unitId, row.total]);
        await fixture.query("INSERT INTO sale_payments VALUES($1,'CARD',$2)", [id, row.total]);
      }
      const expected = (from: number, to: number) => fixtures.filter(row => row.at !== null && row.at >= from && row.at < to && row.branch === branchId && ['COMPLETED', 'RETURNED'].includes(row.status));
      const sum = (rows: typeof fixtures) => rows.reduce((total, row) => total + row.total, 0);
      const today = expected(dayStart, dayEnd), month = expected(Date.parse(scenario.month[0]), Date.parse(scenario.month[1])), week = expected(Date.parse(scenario.week), dayEnd);
      for (const timezone of databaseTimezones) {
        await fixture.query("SELECT set_config('TimeZone',$1,false)", [timezone]);
        captured.length = 0;
        const report = await getSalesReport(actor, new Date(scenario.now));
        const stats = await getLiveSystemStats(actor, new Date(scenario.now));
        assert.deepEqual(report.today, { count: today.length, total: sum(today), subtotal: sum(today), tax: 0, discount: 0 });
        assert.deepEqual(report.month, { count: month.length, total: sum(month) });
        assert.deepEqual(report.topProducts, [{ name: 'Fixture product', code: 'REPORT-FIXTURE', unit: 'Piece', qty: week.length, revenue: sum(week) }]);
        assert.deepEqual(report.paymentMethods, [{ method: 'CARD', total: sum(today) }]);
        assert.deepEqual(stats.salesToday, { count: today.length, total: sum(today) });
        assert.deepEqual(stats.salesMonth, { count: month.length, total: sum(month) });
        assert.deepEqual(stats.branches.map(branch => branch.id), [branchId]);
        assertions += 7;
        const aggregate = captured.find(statement => statement.sql.includes('COALESCE(sum(subtotal)'))!;
        await fixture.query('SET enable_seqscan=off');
        const plan = (await fixture.query('EXPLAIN (FORMAT JSON) ' + aggregate.sql, aggregate.values)).rows[0]['QUERY PLAN'];
        assert.match(JSON.stringify(plan), /assistant_fixture_completed_idx/u);
        assert.match(JSON.stringify(plan), /Index Cond/u);
        await fixture.query('SET enable_seqscan=on');
        assertions += 2;
      }
    }
  } catch (error) {
    if (error instanceof assert.AssertionError) throw error;
    throw new Error('Isolated assistant report database validation failed.');
  } finally {
    global.__gergesPool = originalPool;
    await fixture?.end();
    if (created) {
      assert.match(databaseName, databasePattern);
      await maintenance!.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
      removed = true;
    }
    await maintenance?.end();
    await writeFile('docs/audit/assistant-report-validation.json', JSON.stringify({
      status: assertions === scenarios.length * databaseTimezones.length * 9 && removed ? 'pass' : 'fail',
      generatedAt: new Date().toISOString(), scenarios: scenarios.map(value => value.name), databaseTimezones,
      assertions, isolatedDatabaseRemoved: removed, sourceApplicationDatabaseAccessed: false,
    }, null, 2));
  }
});
