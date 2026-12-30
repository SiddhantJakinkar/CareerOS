import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AuthFrame } from './AuthFrame';
import { ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { authApi } from '@/services/endpoints';
import { useAuthStore } from '@/store';
import { getErrorMessage } from '@/services/api';
import type { User } from '@/types';

const schema = z.object({
  email: z.string().email('Invalid email'),
  password: z.string().min(1, 'Password required'),
});

const twoFactorSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Enter the six-digit code'),
});

type FormData = z.infer<typeof schema>;
type TwoFactorData = z.infer<typeof twoFactorSchema>;

export default function LoginPage() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [loading, setLoading] = useState(false);
  const [twoFactor, setTwoFactor] = useState<{ token: string; user: User } | null>(null);

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const twoFactorForm = useForm<TwoFactorData>({
    resolver: zodResolver(twoFactorSchema),
  });

  const finishLogin = (user: User, accessToken?: string, csrfToken?: string) => {
    if (!accessToken) {
      toast.error('Login failed — no access token');
      return;
    }
    setAuth(user, accessToken, csrfToken);
    toast.success('Welcome back!');
    navigate(user.onboardingCompleted ? '/dashboard' : '/onboarding');
  };

  const onSubmit = async (data: FormData) => {
    setLoading(true);
    try {
      const res = await authApi.login(data);
      const payload = res.data.data;
      if (payload.requiresTwoFactor && payload.twoFactorToken) {
        setTwoFactor({ token: payload.twoFactorToken, user: payload.user });
        toast.message('Enter your authenticator code');
        return;
      }
      finishLogin(payload.user, payload.accessToken, payload.csrfToken);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const onTwoFactor = async (data: TwoFactorData) => {
    if (!twoFactor) return;
    setLoading(true);
    try {
      const res = await authApi.verifyTwoFactor({
        twoFactorToken: twoFactor.token,
        code: data.code,
      });
      const payload = res.data.data;
      finishLogin(payload.user, payload.accessToken, payload.csrfToken);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      title={twoFactor ? 'Verify your sign-in' : 'Welcome back'}
      description={twoFactor ? 'Enter the six-digit code from your authenticator app.' : 'Sign in to continue your placement prep.'}
    >
      {twoFactor ? (
        <form key="code" onSubmit={twoFactorForm.handleSubmit(onTwoFactor)} className="space-y-5">
          <Input
            label="Authenticator code"
            inputMode="numeric"
            autoComplete="one-time-code"
            className="text-center text-xl tracking-[.4em]"
            maxLength={6}
            error={twoFactorForm.formState.errors.code?.message}
            {...twoFactorForm.register('code')}
          />
          <Button type="submit" className="w-full" loading={loading}>Verify and sign in <ArrowRight size={17} /></Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => setTwoFactor(null)}>Back to sign in</Button>
        </form>
      ) : (
        <form key="login" onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <Input label="Email" type="email" autoComplete="email" placeholder="you@example.com" error={errors.email?.message} {...register('email')} />
          <div>
            <Input label="Password" type="password" autoComplete="current-password" placeholder="Enter your password" error={errors.password?.message} {...register('password')} />
            <div className="mt-2 text-right">
              <Link to="/forgot-password" className="inline-flex min-h-8 items-center text-sm font-semibold text-primary hover:underline">Forgot password?</Link>
            </div>
          </div>
          <Button type="submit" className="w-full" loading={loading}>Sign in <ArrowRight size={17} /></Button>
        </form>
      )}
      <p className="mt-7 text-center text-sm text-text-muted">
        New to CareerOS? <Link to="/register" className="font-bold text-primary hover:underline">Create an account</Link>
      </p>
    </AuthFrame>
  );
}
