'use client';

import { useAllAdminPlugins } from '@platform/api-client';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, ErrorState, LoadingState, effectiveSiteExtensionRegistry } from '@platform/ui';
import { PlugZap } from 'lucide-react';
import { SiteLink as Link } from '@/components/SitePathProvider';
import { siteExtensionRegistry } from '@/extensions/registry';
import { AdminWorkspace } from './AdminWorkspace';
import { useAdminTranslations } from './adminLocalization';

export function SiteConnectionsWorkspace() {
  const __ = useAdminTranslations();
  const enabledPlugins = useAllAdminPlugins({ scope_type: 'site', state: 'enabled' }, { retry: false });
  const connections = effectiveSiteExtensionRegistry(
    siteExtensionRegistry,
    enabledPlugins.data?.items.map(({ plugin_key }) => plugin_key) ?? [],
  ).connections();
  return (
    <AdminWorkspace
      title={__('Connections')}
      description={__('Connect this Site to external services supplied by active Plugins.')}
      help={__('Each Plugin owns its connection, permissions, and secure credential lifecycle. Core never stores generic provider keys.')}
    >
      {enabledPlugins.isLoading ? <LoadingState message={__('Loading connections…')} /> : enabledPlugins.error ? <ErrorState title={__('Connections unavailable')} onRetry={() => enabledPlugins.refetch()} /> : connections.length === 0 ? (
        <Card className="grid max-w-3xl justify-items-center border-dashed text-center">
          <CardHeader className="items-center">
            <PlugZap aria-hidden="true" className="text-[var(--text-secondary)]" />
            <CardTitle>{__('No connection providers')}</CardTitle>
            <CardDescription>{__('Activate a connection-capable Plugin to configure its provider here.')}</CardDescription>
          </CardHeader>
          <CardContent><Button asChild size="sm" variant="outline"><Link href="/admin/plugins">{__('View Plugins')}</Link></Button></CardContent>
        </Card>
      ) : (
        <div className="grid max-w-5xl gap-3">
          {connections.map(({ key, name, description, render: Connection }) => (
            <Card key={key} aria-labelledby={`connection-${key}`}>
              <CardHeader><CardTitle id={`connection-${key}`}>{__(name)}</CardTitle><CardDescription>{__(description)}</CardDescription></CardHeader>
              <CardContent><Connection /></CardContent>
            </Card>
          ))}
        </div>
      )}
    </AdminWorkspace>
  );
}
