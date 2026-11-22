const cairoDateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function defaultReportDates(now = new Date()): { from: string; to: string } {
  const parts = cairoDateFormat.formatToParts(now);
  const part = (type: string) => parts.find(value => value.type === type)!.value;
  const to = `${part('year')}-${part('month')}-${part('day')}`;
  // Subtract calendar days so daylight-saving changes do not shift the date.
  const start = new Date(`${to}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 30);
  return { from: start.toISOString().slice(0, 10), to };
}
