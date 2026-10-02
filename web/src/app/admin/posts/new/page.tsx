import { AdminEntry } from '@/components/admin-v2/AdminEntry';

import { useSearchParams } from 'react-router';

export default function AddSitePostPage() {
  const [params] = useSearchParams();
  return <AdminEntry destination="posts" createContent postType={params.get('post_type') ?? undefined} />;
}
