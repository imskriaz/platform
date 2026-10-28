import { createContext, useContext, type AnchorHTMLAttributes, type ComponentPropsWithoutRef, type ComponentType, type Key, type ReactElement, type ReactNode } from 'react';
import type { FieldSchemaDefinition } from '@platform/field';

export type MessageTranslator = (message: string, values?: Readonly<Record<string, string | number>>, options?: Readonly<{ context?: string; count?: number; plural?: string }>) => string;
export type AdminListColumn<Item> = {
  key: string; header: ReactNode; render: (item: Item) => ReactNode;
  className?: string | ((item: Item) => string | undefined); headerClassName?: string;
  primary?: boolean; align?: 'start' | 'center' | 'end'; kind?: 'text' | 'image' | 'number' | 'status' | 'actions';
};
type TableProps<Item> = {
  listId: string; caption: ReactNode; items: readonly Item[]; getRowKey: (item: Item) => Key; columns: readonly AdminListColumn<Item>[];
  className?: string; rowClassName?: string | ((item: Item) => string | undefined);
  selection?: { selectedKeys: readonly Key[]; onSelectionChange: (keys: Key[]) => void; getLabel: (item: Item) => string };
};
type WorkspaceProps = {
  title: string; description: string; help?: ReactNode; screenOptions?: ReactNode; searchControls?: ReactNode;
  filterControls?: ReactNode; listControls?: ReactNode; action?: ReactNode; header?: ReactNode; hidePageHeader?: boolean; children: ReactNode;
};

/** Host hooks retain the owning router, language and navigation-guard contexts. */
export type FormsHost = Readonly<{
  useAdminTranslations: () => MessageTranslator;
  usePublicLocalization: () => { locale: string; translate: MessageTranslator };
  useSiteBasePath: () => string;
  useSiteHref: () => (path: string) => string;
  useCustomiserFrameMode: () => 'pending' | 'preview' | 'public';
  useUnsavedChanges: (enabled: boolean | (() => boolean), message?: string, includeSearchChanges?: boolean) => void;
  localizeAdminSchema: (schema: FieldSchemaDefinition, translate: MessageTranslator) => FieldSchemaDefinition;
  SiteLink: ComponentType<AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;
  AdminWorkspace: ComponentType<WorkspaceProps>;
  AdminListTable: <Item>(props: TableProps<Item>) => ReactNode;
  AdminListEmpty: ComponentType<{ title: string; description: string; action?: { label: string; onClick: () => void } }>;
  AdminListFilters: ComponentType<{ label: string; children: ReactNode }>;
  AdminListBottomControls: ComponentType<{ actions?: ReactNode; children: ReactNode }>;
  AdminListPagination: ComponentType<{ label: string; limit: number; offset: number; total: number; onOffsetChange: (offset: number) => void; embedded?: boolean; maximumOffset?: number; disabled?: boolean }>;
  AdminListPrimaryAction: ComponentType<{ children: ReactElement<{ className?: string }>; className?: string }>;
  AdminListPrimaryLine: ComponentType<ComponentPropsWithoutRef<'div'>>;
  AdminListRowActions: ComponentType<ComponentPropsWithoutRef<'div'>>;
  AdminListSearch: ComponentType<{ id?: string; label: string; value: string; onChange: (value: string) => void; onSearch: () => void; maxLength?: number }>;
  AdminListStatus: ComponentType<{ children: ReactNode; tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger' }>;
  AdminListToolbar: ComponentType<{ actions?: ReactNode; extensions?: ReactNode; label: string; total?: number }>;
}>;

const FormsHostContext = createContext<FormsHost | null>(null);

export function FormsHostProvider({ value, children }: { value: FormsHost; children: ReactNode }) {
  return <FormsHostContext.Provider value={value}>{children}</FormsHostContext.Provider>;
}

export function useFormsHost(): FormsHost {
  const host = useContext(FormsHostContext);
  if (!host) throw new Error('FormsHostProvider is required.');
  return host;
}

export function useAdminTranslations() { return useFormsHost().useAdminTranslations(); }
export function usePublicLocalization() { return useFormsHost().usePublicLocalization(); }
export function useSiteBasePath() { return useFormsHost().useSiteBasePath(); }
export function useSiteHref() { return useFormsHost().useSiteHref(); }
export function useCustomiserFrameMode() { return useFormsHost().useCustomiserFrameMode(); }
export function useUnsavedChanges(enabled: boolean | (() => boolean), message?: string, includeSearchChanges?: boolean) {
  useFormsHost().useUnsavedChanges(enabled, message, includeSearchChanges);
}
export function SiteLink(props: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const Link = useFormsHost().SiteLink;
  return <Link {...props} />;
}
