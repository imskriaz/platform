import { useParams } from 'react-router';
import { InstalledPluginWorkspace } from '@/extensions/InstalledPluginWorkspace';

export default function ExtensionPage() {
  const { pluginKey } = useParams();
  if (!pluginKey) throw new Response(null, { status: 404 });
  return <InstalledPluginWorkspace key={pluginKey} pluginKey={pluginKey} />;
}
