import { AdminEntry } from '@/components/admin-v2/AdminEntry';

import { useParams } from 'react-router';

export default function EditSitePagePage() {
  const { postId } = useParams();
  if (!postId) throw new Response(null, { status: 404 });
  return <AdminEntry destination="pages" contentId={postId} />;
}
