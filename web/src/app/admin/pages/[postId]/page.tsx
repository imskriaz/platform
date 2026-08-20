import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function EditSitePagePage({ params }: { params: Promise<{ postId: string }> }) {
  const { postId } = await params;
  return <AdminEntry destination="pages" contentId={postId} />;
}
