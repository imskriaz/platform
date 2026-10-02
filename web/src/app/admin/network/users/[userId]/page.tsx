import { AdminEntry } from '@/components/admin-v2/AdminEntry';

import { useParams } from 'react-router';

export default function NetworkUserPage() {
  const { userId } = useParams();
  if (!userId) throw new Response(null, { status: 404 });
  return <AdminEntry area="network" destination="users" userId={userId} />;
}
