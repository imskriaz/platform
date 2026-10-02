import { AdminEntry } from '@/components/admin-v2/AdminEntry';

import { useParams } from 'react-router';

export default function FormEditorPage() {
  const { formId } = useParams();
  if (!formId) throw new Response(null, { status: 404 });
  return <AdminEntry destination="forms" formId={formId} />;
}
