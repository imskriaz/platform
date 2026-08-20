import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default function SiteTagsPage() {
  return <AdminEntry destination="posts" taxonomy="tag" />;
}
