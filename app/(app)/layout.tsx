import { redirect } from 'next/navigation';
import Shell from '@/components/Shell';
import { supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect('/login');
  return <Shell email={data.user.email ?? ''}>{children}</Shell>;
}
