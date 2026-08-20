import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function PlatformUserPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  return <AdminEntry area="platform" destination="users" userId={userId} />;
}
