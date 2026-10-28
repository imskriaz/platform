import { MAX_API_RESPONSE_BYTES } from './transport.ts';

export const formExportPolicy = Object.freeze({
  maximumSubmissions: 5_000,
  maximumAnswers: 100_000,
  maximumBytes: MAX_API_RESPONSE_BYTES,
  batchSize: 256,
  timeoutMs: 120_000,
});
