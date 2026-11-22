export type ReportRecord = Record<string, unknown>;

export function reportAmountKey(reportId: string, row: ReportRecord = {}): string | undefined {
  if (reportId === 'report-margin') return 'gross_profit';
  if (reportId === 'report-online-profit') return 'netProfit';
  if (reportId === 'report-cash-difference') return 'variance';
  const amounts = ['total', 'amount', 'sales', 'gross_profit', 'netProfit', 'variance', 'line_total'];
  return Object.keys(row).find(key => amounts.includes(key));
}

export function reportCsv(columns: string[], rows: ReportRecord[], label: (key: string) => string) {
  const escape = (value: unknown) => {
    const text = String(value ?? '');
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return '\uFEFF' + [columns.map(label).map(escape).join(','),
    ...rows.map(row => columns.map(key => escape(row[key])).join(','))].join('\n');
}
