import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function NetworkRolePage({ params }: { params: Promise<{ roleKey: string }> }) {
  const { roleKey } = await params;
  return <AdminEntry area="network" destination="roles" roleKey={roleKey} />;
}
