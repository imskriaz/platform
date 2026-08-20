import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function NetworkUserPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  return <AdminEntry area="network" destination="users" userId={userId} />;
}
