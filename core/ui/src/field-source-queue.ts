import { fieldSourceLimits, type FieldSourceQueryInput, type FieldSourceQueryResult } from '@platform/field';

type Resolve = (input: FieldSourceQueryInput, signal: AbortSignal) => Promise<FieldSourceQueryResult>;

/** Keep cancelled active work admitted until its transport actually settles. */
export function createFieldSourceQueue(resolve: Resolve): Resolve {
  let active = 0;
  const pending: { start: () => void }[] = [];
  const drain = () => { while (active < fieldSourceLimits.concurrency && pending.length) pending.shift()!.start(); };
  return (input, signal) => new Promise((accept, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    if (pending.length >= fieldSourceLimits.pending) { reject(new Error('The source request queue is full.')); return; }
    const abort = () => {
      const index = pending.indexOf(work);
      if (index >= 0) pending.splice(index, 1);
      reject(signal.reason);
    };
    const work = { start() {
      if (signal.aborted) { signal.removeEventListener('abort', abort); reject(signal.reason); return; }
      active++;
      void Promise.resolve().then(() => resolve(input, signal)).then(accept, reject).finally(() => {
        signal.removeEventListener('abort', abort); active--; drain();
      });
    } };
    signal.addEventListener('abort', abort, { once: true });
    pending.push(work); drain();
  });
}
