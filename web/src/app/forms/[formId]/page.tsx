import { EmbeddedForm } from '@/features/forms/EmbeddedForm';

export default async function FormPage({ params }: { params: Promise<{ formId: string }> }) {
  const { formId } = await params;
  return <EmbeddedForm formId={formId} />;
}
