import { redirect } from 'next/navigation';
import LoginForm from '@/components/admin/LoginForm';
import { safeReturnTo, vaultIsRequired } from '@/lib/vaultAuth';

/**
 * Vault is the only door when VAULT_REQUIRE_VAULT is on: this page never
 * renders a password box, it hands straight over to the provider.
 *
 * A failed callback lands here with `?vault=error&reason=…`, and that case must
 * render the banner rather than bounce back into Vault — otherwise the reason
 * is invisible and the browser loops.
 */
function noticeFor(vault: string | undefined, reason: string | undefined): string {
  if (vault === 'unconfigured') return 'Vault sign-in is not configured on this deployment.';
  if (vault !== 'error') return '';
  if (reason === 'no_account') return 'That Vault account is not linked to an admin user.';
  if (reason === 'identity') return 'Vault could not verify that identity.';
  if (reason === 'state') return 'That sign-in link expired — please try again.';
  return 'Vault sign-in failed — please try again.';
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const vault = typeof params.vault === 'string' ? params.vault : undefined;
  const reason = typeof params.reason === 'string' ? params.reason : undefined;
  const required = vaultIsRequired();

  if (required && !vault) {
    const returnTo = safeReturnTo(typeof params.next === 'string' ? params.next : null);
    redirect(returnTo ? `/api/auth/vault?return_to=${encodeURIComponent(returnTo)}` : '/api/auth/vault');
  }

  return (
    <LoginForm
      vaultOnly={required}
      vaultNotice={noticeFor(vault, reason)}
      retryHref="/api/auth/vault"
    />
  );
}
