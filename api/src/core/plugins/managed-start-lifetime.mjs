/** A start artifact is progress; explicitly owned work keeps the invocation alive. */
export async function runManagedStart(start, signal, deadlineAt, publish) {
  const work = [];
  let accepting = true;
  const context = Object.freeze({ signal, deadlineAt, waitUntil(promise) {
    if (!accepting || signal.aborted || Date.now() >= deadlineAt || work.length >= 8
      || !(promise instanceof Promise)) throw failure('invocation.background_invalid');
    // Observe immediately, including a rejection before start returns its artifact.
    work.push(promise.then(() => ({ ok: true }), (error) => ({ ok: false, error })));
  } });
  let value;
  let error;
  let failed = false;
  try {
    signal.throwIfAborted();
    if (Date.now() >= deadlineAt) throw failure('invocation.timeout');
    value = await start(context);
    accepting = false;
    signal.throwIfAborted();
    if (Date.now() >= deadlineAt) throw failure('invocation.timeout');
    if (publish) await publish(value);
    else if (work.length) throw failure('invocation.progress_unavailable');
  } catch (caught) { failed = true; error = caught; }
  finally { accepting = false; }
  const results = await Promise.all(work);
  if (failed) throw error;
  const rejected = results.find((result) => !result.ok);
  if (rejected) throw rejected.error;
  signal.throwIfAborted();
  if (Date.now() >= deadlineAt) throw failure('invocation.timeout');
  return value;
}

function failure(code) { return Object.assign(new Error('Managed connection execution failed.'), { code }); }
