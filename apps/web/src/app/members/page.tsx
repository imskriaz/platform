import { redirect } from 'next/navigation';

// Member listing lives in the directory; /members/[slug] is the profile route.
export default function MembersIndexPage() {
  redirect('/directory');
}
