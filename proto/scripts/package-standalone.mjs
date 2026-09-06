import { cpSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const projectRoot = new URL("../", import.meta.url);
const standalone = new URL(".next/standalone/", projectRoot);

if (!existsSync(new URL("server.js", standalone))) {
  throw new Error("Standalone server is missing. Run the Next.js build before packaging.");
}

cpSync(
  fileURLToPath(new URL(".next/static/", projectRoot)),
  fileURLToPath(new URL(".next/static/", standalone)),
  { recursive: true, force: true },
);

const publicDirectory = new URL("public/", projectRoot);
if (existsSync(publicDirectory)) {
  cpSync(fileURLToPath(publicDirectory), fileURLToPath(new URL("public/", standalone)), {
    recursive: true,
    force: true,
  });
}
