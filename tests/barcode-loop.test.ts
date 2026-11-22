import assert from 'node:assert/strict';
import test from 'node:test';
import { startBarcodeLoop } from '../src/lib/client/barcode-loop';

function clock() {
  let sequence = 0;
  const jobs = new Map<number, { callback: () => void; delay: number }>();
  return {
    jobs,
    schedule(callback: () => void, delay: number) { const id = ++sequence; jobs.set(id, { callback, delay }); return id; },
    cancel(id: number) { jobs.delete(id); },
    run() { const job = jobs.entries().next().value; assert.ok(job); jobs.delete(job[0]); job[1].callback(); },
  };
}
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

test('camera decoding never overlaps and waits at least 100ms between completed frames', async () => {
  const timer = clock();
  let finish!: (value: { rawValue: string }[]) => void;
  let calls = 0;
  const stop = startBarcodeLoop({ ...timer, visible: () => true, ready: () => true,
    detect: () => { calls++; return new Promise(resolve => { finish = resolve; }); }, onDetected: () => assert.fail('Unexpected scan') });
  assert.equal([...timer.jobs.values()][0].delay, 100);
  timer.run();
  assert.equal(calls, 1);
  assert.equal(timer.jobs.size, 0, 'An unresolved decoder does not schedule more work');
  finish([]); await flush();
  assert.equal([...timer.jobs.values()][0].delay, 100);
  stop(); assert.equal(timer.jobs.size, 0);
});

test('a decoded barcode resolving after camera closure cannot reach checkout callbacks', async () => {
  const timer = clock();
  let finish!: (value: { rawValue: string }[]) => void;
  const received: string[] = [];
  const stop = startBarcodeLoop({ ...timer, visible: () => true, ready: () => true,
    detect: () => new Promise(resolve => { finish = resolve; }), onDetected: value => received.push(value) });
  timer.run(); stop(); finish([{ rawValue: '123456789' }]); await flush();
  assert.deepEqual(received, []);
  assert.equal(timer.jobs.size, 0);
});

test('hidden tabs skip decoding and use a slower idle timer, then resume when visible', async () => {
  const timer = clock();
  let visible = false, calls = 0;
  const stop = startBarcodeLoop({ ...timer, visible: () => visible, ready: () => true,
    detect: async () => { calls++; return []; }, onDetected: () => assert.fail('Unexpected scan') });
  assert.equal([...timer.jobs.values()][0].delay, 1000);
  timer.run(); await flush(); assert.equal(calls, 0);
  visible = true; timer.run(); await flush(); assert.equal(calls, 1);
  assert.equal([...timer.jobs.values()][0].delay, 100);
  stop();
});

test('unreadable frames retry, while the first valid barcode emits once and stops', async () => {
  const timer = clock();
  let calls = 0;
  const received: string[] = [];
  startBarcodeLoop({ ...timer, visible: () => true, ready: () => true,
    detect: async () => { if (++calls === 1) throw new Error('Unreadable frame'); return [{ rawValue: ' ' }, { rawValue: ' 987654321 ' }]; },
    onDetected: value => received.push(value) });
  timer.run(); await flush();
  assert.equal(timer.jobs.size, 1);
  timer.run(); await flush();
  assert.deepEqual(received, ['987654321']);
  assert.equal(timer.jobs.size, 0);
});
