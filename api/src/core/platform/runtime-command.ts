import { open } from 'node:fs/promises';

const MAX_RUNTIME_COMMAND_BYTES = 1024;

/** Commands belong to the launcher's current identity; old/partial markers fail closed. */
export async function readRuntimeCommand(filename: string | undefined, identity: string | undefined): Promise<boolean> {
  if (!filename || !identity || Buffer.byteLength(identity) > MAX_RUNTIME_COMMAND_BYTES || identity.trim() !== identity) return false;
  let file: Awaited<ReturnType<typeof open>> | undefined;
  try {
    file = await open(filename, 'r');
    const metadata = await file.stat();
    if (!metadata.isFile() || metadata.size > MAX_RUNTIME_COMMAND_BYTES) return false;
    const bytes = Buffer.alloc(MAX_RUNTIME_COMMAND_BYTES + 1);
    let size = 0;
    while (size < bytes.byteLength) {
      const result = await file.read(bytes, size, bytes.byteLength - size, size);
      if (!result.bytesRead) break;
      size += result.bytesRead;
    }
    return size <= MAX_RUNTIME_COMMAND_BYTES && new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)).trim() === identity;
  } catch { return false; }
  finally { await file?.close().catch(() => {}); }
}
