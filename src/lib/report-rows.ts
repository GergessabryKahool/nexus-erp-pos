export type ReportRecord = Record<string, unknown>;

export function reportAmountKey(reportId: string, row: ReportRecord = {}): string | undefined {
  if (reportId === 'report-margin') return 'gross_profit';
  if (reportId === 'report-online-profit') return 'netProfit';
  if (reportId === 'report-cash-difference') return 'variance';
  const amounts = ['total', 'amount', 'sales', 'gross_profit', 'netProfit', 'variance', 'line_total'];
  return Object.keys(row).find(key => amounts.includes(key));
}

const CSV_FORMULA_PREFIX = /^(?:[\t\r\n\v\f ]*[=+\-@]|[\t\r\n])/;

export function escapeCsvCell(value: unknown): string {
  const text = String(value ?? '');
  const safe = CSV_FORMULA_PREFIX.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function reportCsv(columns: string[], rows: ReportRecord[], label: (key: string) => string) {
  return '\uFEFF' + [columns.map(label).map(escapeCsvCell).join(','),
    ...rows.map(row => columns.map(key => escapeCsvCell(row[key])).join(','))].join('\n');
}
