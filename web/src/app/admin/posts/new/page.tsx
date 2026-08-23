import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function AddSitePostPage({ searchParams }: { searchParams: Promise<{ post_type?: string }> }) {
  const params = await searchParams;
  return <AdminEntry destination="posts" createContent postType={params.post_type} />;
}
