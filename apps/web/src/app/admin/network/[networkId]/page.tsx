import { AdminShell } from '@/components/admin-v2/AdminShell';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';

export default async function NetworkAdminPage({ params }: { params: Promise<{ networkId: string }> }) {
  const { networkId } = await params;
  return <AdminShell scope="network" scopeId={networkId}><AdminWorkspace scope="network" /></AdminShell>;
}

