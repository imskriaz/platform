import { existsSync } from "node:fs";

const server = new URL("../.next/standalone/server.js", import.meta.url);
if (!existsSync(server)) {
  throw new Error("Standalone server is missing. Run npm run build before starting.");
}

process.env.NODE_ENV = "production";
await import(server.href);
