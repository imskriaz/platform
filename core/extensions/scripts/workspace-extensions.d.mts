export type WorkspaceExtensionFamily = 'plugin' | 'theme' | 'language';
export type WorkspaceExtension = Readonly<{
  family: WorkspaceExtensionFamily;
  key: string;
  root: string;
  packageRoot: string;
  manifest: unknown;
}>;

export function discoverWorkspaceExtensions(repositoryRoot?: string): Promise<readonly WorkspaceExtension[]>;
export function resolveWorkspaceExtension(family: WorkspaceExtensionFamily, key: string, repositoryRoot?: string): Promise<string>;
export const WORKSPACE_EXTENSION_FAMILIES: Readonly<Record<WorkspaceExtensionFamily, string>>;
