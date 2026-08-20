import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function EditSitePostPage({ params }: { params: Promise<{ postId: string }> }) {
  const { postId } = await params;
  return <AdminEntry destination="posts" contentId={postId} />;
}
