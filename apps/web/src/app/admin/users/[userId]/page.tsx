import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function SiteUserPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  return <AdminEntry destination="users" userId={userId} />;
}
