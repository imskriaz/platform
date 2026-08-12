import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function PlatformRolePage({ params }: { params: Promise<{ roleKey: string }> }) {
  const { roleKey } = await params;
  return <AdminEntry area="platform" destination="roles" roleKey={roleKey} />;
}
