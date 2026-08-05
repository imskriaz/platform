import { AdminShell } from '@/components/admin-v2/AdminShell';
import { DatabaseWorkspace } from '@/components/admin-v2/DatabaseWorkspace';

export default function PlatformDatabasePage() {
  return <AdminShell scope="platform"><DatabaseWorkspace /></AdminShell>;
}
