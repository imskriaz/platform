import { PublicFormPage } from '@/features/forms/PublicFormPage';

export default async function FormPage({ params }: { params: Promise<{ formSlug: string }> }) {
  const { formSlug } = await params;
  return <PublicFormPage formSlug={formSlug} />;
}
