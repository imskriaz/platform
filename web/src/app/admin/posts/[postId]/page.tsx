import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function EditSitePostPage({
  params,
  searchParams,
}: {
  params: Promise<{ postId: string }>;
  searchParams: Promise<{ post_type?: string }>;
}) {
  const { postId } = await params;
  const { post_type: postType } = await searchParams;
  return <AdminEntry destination="posts" contentId={postId} postType={postType} />;
}
