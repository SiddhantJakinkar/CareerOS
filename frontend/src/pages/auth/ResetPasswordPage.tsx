import { useLayoutEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { isAxiosError } from 'axios';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { authApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { useAuthStore } from '@/store';
import { AuthFrame } from './AuthFrame';
import { passwordGuide, passwordSchema } from './passwordRules';

const schema = z.object({
  password: passwordSchema,
  confirm: z.string().min(1, 'Confirm your new password.'),
}).refine(fields => fields.password === fields.confirm, {
  message: 'Passwords do not match.', path: ['confirm'],
});

export default function ResetPasswordPage() {
  const { hash, pathname } = useLocation();
  return <>
    <meta name="referrer" content="no-referrer" />
    <ResetForm key={hash} hash={hash} pathname={pathname} />
  </>;
}

function ResetForm({ hash, pathname }: { hash: string; pathname: string }) {
  const [token, setToken] = useState(() => new URLSearchParams(hash.slice(1)).get('token') ?? '');
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState('');
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
  });

  // Keep the secret in memory only. Opening the email never consumes a link.
  useLayoutEffect(() => {
    if (hash) window.history.replaceState(window.history.state, '', pathname);
  }, [hash, pathname]);

  const submit = handleSubmit(async ({ password }) => {
    setError('');
    try {
      await authApi.resetPassword(token, password);
      reset();
      setToken('');
      setComplete(true);
      if (useAuthStore.getState().isAuthenticated) useAuthStore.getState().logout();
    } catch (err) {
      if (isAxiosError(err) && err.response?.data?.code === 'RESET_LINK_INVALID') {
        reset();
        setToken('');
      } else {
        setError(getErrorMessage(err));
      }
    }
  });

  if (complete) return (
    <AuthFrame title="Password updated" description="Your previous sessions have ended. Sign in with your new password.">
      <div role="status" className="mb-6 flex items-center gap-2 text-sm font-semibold text-success">
        <CheckCircle2 size={19} /> Your new password is ready.
      </div>
      <Button asChild className="w-full"><Link replace to="/login">Sign in <ArrowRight size={17} /></Link></Button>
    </AuthFrame>
  );

  if (!/^[a-f0-9]{64}$/.test(token)) return (
    <AuthFrame title="This link is unavailable" description="The link may have expired or already been used. Open the latest email or request a new link.">
      <Button asChild className="w-full"><Link replace to="/forgot-password">Request a new link</Link></Button>
      <Button asChild variant="ghost" className="mt-3 w-full"><Link to="/login">Back to sign in</Link></Button>
    </AuthFrame>
  );

  return (
    <AuthFrame title="Choose a new password" description="After you reset your password, you’ll need to sign in again on all devices.">
      <form className="space-y-5" noValidate onSubmit={submit}>
        <div>
          <Input label="New password" type="password" autoComplete="new-password" placeholder="Enter a new password"
            aria-describedby="password-guide" error={errors.password?.message} {...register('password')} />
          <p id="password-guide" className="mt-2 text-xs leading-relaxed text-text-muted">{passwordGuide}</p>
        </div>
        <Input label="Confirm new password" type="password" autoComplete="new-password" placeholder="Repeat your password"
          error={errors.confirm?.message} {...register('confirm')} />
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        <Button type="submit" className="w-full" loading={isSubmitting}>Reset password <ArrowRight size={17} /></Button>
      </form>
      <Button asChild variant="ghost" className="mt-3 w-full"><Link replace to="/login">Back to sign in</Link></Button>
    </AuthFrame>
  );
}
