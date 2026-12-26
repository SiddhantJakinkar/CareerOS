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

const schema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email'),
  password: z
    .string()
    .min(8, 'Minimum 8 characters')
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])/, 'Add an uppercase letter, a lowercase letter, a number and a symbol from the list below.'),
});

type FormData = z.infer<typeof schema>;

export default function RegisterPage() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [loading, setLoading] = useState(false);

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: FormData) => {
    setLoading(true);
    try {
      const res = await authApi.register(data);
      setAuth(res.data.data.user, res.data.data.accessToken!, res.data.data.csrfToken);
      toast.success('Account created successfully!');
      navigate('/onboarding');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame title="Create your account" description="Get personalized feedback, practice and job matches.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <Input label="Full name" autoComplete="name" placeholder="Your full name" error={errors.name?.message} {...register('name')} />
        <Input label="Email" type="email" autoComplete="email" placeholder="you@example.com" error={errors.email?.message} {...register('email')} />
        <div>
          <Input label="Password" type="password" autoComplete="new-password" placeholder="Create a password"
            aria-describedby="password-guide" error={errors.password?.message} {...register('password')} />
          <p className="mt-2 text-xs leading-relaxed text-text-muted" id="password-guide">
            Use 8 or more characters, including uppercase and lowercase letters, a number and a symbol (@ $ ! % * ? &amp;).
          </p>
        </div>
        <Button type="submit" className="w-full" loading={loading}>Create account <ArrowRight size={17} /></Button>
      </form>
      <p className="mt-7 text-center text-sm text-text-muted">
        Already have an account? <Link to="/login" className="font-bold text-primary hover:underline">Sign in</Link>
      </p>
    </AuthFrame>
  );
}
