import { redirect } from 'next/navigation';
import { isAdminAuthenticated } from '../../../lib/adminSession';
import { LoginForm } from './LoginForm';

type Props = { searchParams: Promise<{ from?: string }> };

export default async function AdminLoginPage({ searchParams }: Props) {
  // Already signed in? Skip the form.
  if (await isAdminAuthenticated()) {
    redirect('/admin');
  }
  const { from } = await searchParams;
  return <LoginForm from={from ?? '/admin'} />;
}
