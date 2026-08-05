import { AdminShell } from '@/components/admin-v2/AdminShell';
import { AdminWorkspace } from '@/components/admin-v2/AdminWorkspace';

export default function PlatformAdminPage() {
  return <AdminShell scope="platform"><AdminWorkspace scope="platform" /></AdminShell>;
}

