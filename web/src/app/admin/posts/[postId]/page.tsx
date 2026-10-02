import { AdminEntry } from '@/components/admin-v2/AdminEntry';

import { useParams, useSearchParams } from 'react-router';

export default function EditSitePostPage() {
  const { postId } = useParams();
  const [searchParams] = useSearchParams();
  const postType = searchParams.get('post_type') ?? undefined;
  if (!postId) throw new Response(null, { status: 404 });
  return <AdminEntry destination="posts" contentId={postId} postType={postType} />;
}
