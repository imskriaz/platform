import { AdminEntry } from '@/components/admin-v2/AdminEntry';

export default async function FormSubmissionsPage({ params }: { params: Promise<{ formId: string }> }) {
  const { formId } = await params;
  return <AdminEntry destination="forms" formId={formId} formsSection="submissions" />;
}
