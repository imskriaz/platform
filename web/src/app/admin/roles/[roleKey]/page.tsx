import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function SiteRolePage({ params }: { params: Promise<{ roleKey: string }> }) {
  const { roleKey } = await params;
  return <AdminEntry destination="roles" roleKey={roleKey} />;
}
