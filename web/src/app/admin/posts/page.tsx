import { AdminEntry } from '@/components/admin-v2/AdminEntry';

import { useSearchParams } from 'react-router';

export default function SitePostsPage() {
  const [params] = useSearchParams();
  return <AdminEntry destination="posts" postType={params.get('post_type') ?? undefined} />;
}
