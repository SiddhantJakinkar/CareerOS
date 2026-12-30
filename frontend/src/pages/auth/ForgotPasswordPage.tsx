import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, ArrowRight, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { authApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { AuthFrame } from './AuthFrame';

const schema = z.object({ email: z.string().trim().email('Enter a valid email address.').max(254) });

export default function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState('');
  const [delivery, setDelivery] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    if (!delivery) return;
    const retryAt = Date.now() + 60_000;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setSeconds(left);
      if (!left) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [delivery]);

  const requestLink = async ({ email }: z.infer<typeof schema>) => {
    if (sentTo && seconds) return;
    setError('');
    try {
      await authApi.forgotPassword(email);
      setSentTo(email);
      setSeconds(60);
      setDelivery(count => count + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <AuthFrame title={sentTo ? 'Check your inbox' : 'Forgot your password?'}
      description={sentTo ? 'Use the latest link in your email. It expires in 15 minutes.'
        : 'Enter the email you use for CareerOS and we’ll send you a password reset link.'}>
      <form className="space-y-5" noValidate onSubmit={handleSubmit(requestLink)}>
        {sentTo ? (
          <>
            <div role="status" className="flex items-start gap-3 rounded-2xl border border-border bg-background p-4 text-sm leading-relaxed">
              <MailCheck aria-hidden="true" className="mt-0.5 shrink-0 text-primary" size={20} />
              <p className="min-w-0 wrap-anywhere">If <strong>{sentTo}</strong> belongs to a password account, a link is on its way. Check your spam folder too.</p>
            </div>
            <Button type="submit" variant="secondary" className="w-full" loading={isSubmitting} disabled={seconds > 0}>
              {seconds ? 'Resend in ' + seconds + 's' : 'Resend reset link'}
            </Button>
            <button type="button" disabled={isSubmitting} className="w-full py-2 text-sm font-semibold text-primary hover:underline"
              onClick={() => { setSentTo(''); setError(''); }}>
              Use a different email
            </button>
          </>
        ) : (
          <>
            <Input label="Email" type="email" autoComplete="email" placeholder="you@example.com"
              error={errors.email?.message} {...register('email')} />
            <Button type="submit" className="w-full" loading={isSubmitting}>
              Send reset link <ArrowRight size={17} />
            </Button>
          </>
        )}
        {error && <p className="text-sm text-error" role="alert">{error}</p>}
      </form>
      <div className="mt-6 text-center">
        <Link to="/login" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft size={16} /> Back to sign in
        </Link>
      </div>
    </AuthFrame>
  );
}
