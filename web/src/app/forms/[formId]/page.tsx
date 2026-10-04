import { EmbeddedForm } from '@/features/forms/EmbeddedForm';

import { useParams } from 'react-router';

export default function FormPage() {
  const { formId } = useParams();
  if (!formId) throw new Response(null, { status: 404 });
  return <EmbeddedForm key={formId} formId={formId} />;
}
