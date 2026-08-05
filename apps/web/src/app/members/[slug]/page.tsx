import { MemberProfile } from '@/components/admin-v2/MemberExperience';

export default async function MemberProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  await params;
  return <MemberProfile />;
}

