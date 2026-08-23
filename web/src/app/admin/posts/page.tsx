import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function SitePostsPage({ searchParams }: { searchParams: Promise<{ post_type?: string }> }) {
  const params = await searchParams;
  return <AdminEntry destination="posts" postType={params.post_type} />;
}
