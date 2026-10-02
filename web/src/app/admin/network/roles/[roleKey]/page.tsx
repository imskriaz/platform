import { AdminEntry } from '@/components/admin-v2/AdminEntry';

import { useParams } from 'react-router';

export default function NetworkRolePage() {
  const { roleKey } = useParams();
  if (!roleKey) throw new Response(null, { status: 404 });
  return <AdminEntry area="network" destination="roles" roleKey={roleKey} />;
}
