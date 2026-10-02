import { MemberProfile } from '@/features/profile/MemberProfile';
import { useParams } from 'react-router';

export default function MemberProfilePage() {
  const { memberId } = useParams();
  if (!memberId) throw new Response(null, { status: 404 });
  return <MemberProfile memberId={memberId} />;
}
