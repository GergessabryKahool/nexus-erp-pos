type Detection = { rawValue?: string };

/** Chained timeouts keep detection requests sequential and cap camera work. */
export function startBarcodeLoop<Timer>({ detect, ready, visible, onDetected, schedule, cancel }: {
  detect: () => Promise<readonly Detection[]>;
  ready: () => boolean;
  visible: () => boolean;
  onDetected: (value: string) => void;
  schedule: (callback: () => void, delay: number) => Timer;
  cancel: (timer: Timer) => void;
}): () => void {
  let active = true;
  let timer: Timer | undefined;
  const next = () => { if (active) timer = schedule(() => { void scan(); }, visible() ? 100 : 1000); };
  const scan = async () => {
    timer = undefined;
    if (!active) return;
    try {
      if (visible() && ready()) {
        const results = await detect();
        if (!active) return;
        const value = results.find(item => typeof item.rawValue === 'string' && item.rawValue.trim())?.rawValue?.trim();
        if (value) { active = false; onDetected(value); return; }
      }
    } catch { /* A single unreadable frame does not stop scanning. */ }
    next();
  };
  next();
  return () => { active = false; if (timer !== undefined) cancel(timer); };
}
