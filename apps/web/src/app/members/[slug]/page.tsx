import { MemberProfileView } from '@/components/admin-v2/MemberExperience';

export default async function MemberProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <MemberProfileView slug={slug} />;
}
