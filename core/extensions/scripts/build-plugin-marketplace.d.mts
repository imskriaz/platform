export function buildPluginReleaseArtifact(options: {
  packageRoot: string;
  outputPath?: string;
  entryPoint?: string;
  uiEntryPoint?: string;
}): Promise<Readonly<{
  outputPath: string;
  bytes: number;
  sha256: string;
  entries: readonly string[];
}>>;
