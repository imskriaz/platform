import { setTimeout as delay } from 'node:timers/promises';

export async function waitForReady({
  url = process.env.PLATFORM_READY_URL ?? 'http://127.0.0.1:3000/ready',
  timeoutMs = Number(process.env.PLATFORM_READY_TIMEOUT_MS ?? 180_000),
  intervalMs = 250,
  fetchImpl = fetch,
} = {}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1) throw new Error('Readiness timeout must be a positive number.');
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no response';
  while (Date.now() < deadline) {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(Math.min(2_000, timeoutMs)) });
      const body = await response.json().catch(() => undefined);
      if (response.ok && body?.status === 'ready') return body;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await delay(Math.min(intervalMs, Math.max(1, deadline - Date.now())));
  }
  throw new Error(`Node monolith did not become ready within ${timeoutMs} ms (${lastError}).`);
}

if (process.argv[1]?.endsWith('wait-for-ready.mjs')) {
  await waitForReady();
  console.log('Node monolith is ready.');
}
