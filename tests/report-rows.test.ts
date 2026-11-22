import assert from 'node:assert/strict';
import test from 'node:test';
import { reportAmountKey, reportCsv } from '../src/lib/report-rows';

test('profit and cash-variance summaries select their financial measure rather than a preceding sales column', () => {
  const rows = [{ total: '900', gross_profit: '120', netProfit: '-30', variance: '-15' }, { total: '100', gross_profit: '20', netProfit: '10', variance: '5' }];
  for (const [reportId, expected] of [['report-margin', 140], ['report-online-profit', -20], ['report-cash-difference', -10], ['report-daily', 1000]] as const) {
    const key = reportAmountKey(reportId, rows[0])!;
    assert.equal(rows.reduce((sum, row) => sum + Number(row[key as keyof typeof row]), 0), expected);
  }
});

test('CSV preserves the same selected rows and column order, escaping Arabic, quotes, newlines and spreadsheet formulas', () => {
  const rows = [{ name: 'صنف، "عربي"\nسطر ثان', total: '12.50', hidden: 'not exported' }, { name: '=1+2', total: null }];
  const csv = reportCsv(['name', 'total'], rows, key => ({ name: 'الاسم', total: 'القيمة' })[key]!);
  assert.equal(csv, '\uFEFF"الاسم","القيمة"\n"صنف، ""عربي""\nسطر ثان","12.50"\n"\'=1+2",""');
  assert.ok(!csv.includes('not exported'));
  assert.ok(!reportCsv(['name'], rows.slice(0, 1), key => key).includes('=1+2'));
});
