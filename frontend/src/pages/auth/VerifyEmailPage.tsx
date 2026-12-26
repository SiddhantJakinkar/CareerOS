import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CheckCircle2, XCircle } from 'lucide-react';
import { authApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Button } from '@/components/ui/button';
import { AuthFrame } from './AuthFrame';

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const verification = useQuery({
    queryKey: ['verify-email', token],
    queryFn: () => authApi.verifyEmail(token!),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  });
  const status = !token || verification.isError ? 'error' : verification.isSuccess ? 'success' : 'loading';

  useEffect(() => {
    if (status === 'success') toast.success('Email verified!');
    if (status === 'error' && token) toast.error(getErrorMessage(new Error('Verification failed')));
  }, [status, token]);

  return (
    <AuthFrame title="Verify your email" description="Confirm the email address on your CareerOS account.">
      <div className="space-y-5 text-center">
          {status === 'loading' && <p className="text-text-muted">Verifying your email…</p>}
          {status === 'success' && (
            <>
              <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
              <p>Your email has been verified. You can sign in now.</p>
              <Button asChild className="w-full">
                <Link to="/login">Go to Sign In</Link>
              </Button>
            </>
          )}
          {status === 'error' && (
            <>
              <XCircle className="mx-auto h-12 w-12 text-error" />
              <p>Invalid or expired verification link.</p>
              <Button asChild variant="secondary" className="w-full">
                <Link to="/login">Back to Sign In</Link>
              </Button>
            </>
          )}
      </div>
    </AuthFrame>
  );
}
