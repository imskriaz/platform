import { AdminEntry } from '@/components/admin-v2/AdminEntry';

import { useParams } from 'react-router';

export default function PlatformUserPage() {
  const { userId } = useParams();
  if (!userId) throw new Response(null, { status: 404 });
  return <AdminEntry area="platform" destination="users" userId={userId} />;
}
