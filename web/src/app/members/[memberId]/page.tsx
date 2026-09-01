import { MemberProfile } from '@/features/profile/MemberProfile';

export default async function MemberProfilePage({ params }: { params: Promise<{ memberId: string }> }) {
  const { memberId } = await params;
  return <MemberProfile memberId={memberId} />;
}
