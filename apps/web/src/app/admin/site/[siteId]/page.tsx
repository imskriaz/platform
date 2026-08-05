import { AdminShell } from '@/components/admin-v2/AdminShell';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';

export default async function SiteAdminPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  return <AdminShell scope="site" scopeId={siteId}><AdminWorkspace scope="site" /></AdminShell>;
}

