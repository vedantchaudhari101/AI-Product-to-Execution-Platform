import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useRegister } from '@/api/hooks';
import { ApiError, errorMessage } from '@/lib/api';
import { AuthLayout } from '@/components/AuthLayout';
import { GoogleButton } from '@/components/GoogleButton';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

// Mirrors the backend rules so users get instant feedback; the backend re-validates.
export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.email('Enter a valid email address'),
  password: z
    .string()
    .min(8, 'Use at least 8 characters')
    .regex(/[A-Za-z]/, 'Include at least one letter')
    .regex(/\d/, 'Include at least one number'),
});
type Values = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const reg = useRegister();
  const navigate = useNavigate();
  const { register, handleSubmit, formState, setError } = useForm<Values>({ resolver: zodResolver(registerSchema) });

  const onSubmit = (v: Values) =>
    reg.mutate(v, {
      onSuccess: () => navigate('/onboarding', { replace: true }),
      onError: (e) => {
        if (e instanceof ApiError && e.status === 409) setError('email', { message: e.message });
        else toast.error(errorMessage(e));
      },
    });

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start turning ideas into plans."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <GoogleButton text="signup_with" />
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        <Field label="Full name" htmlFor="name" error={formState.errors.name?.message}>
          <Input id="name" autoComplete="name" placeholder="Ada Lovelace" aria-invalid={!!formState.errors.name} {...register('name')} />
        </Field>
        <Field label="Work email" htmlFor="email" error={formState.errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" placeholder="you@company.com" aria-invalid={!!formState.errors.email} {...register('email')} />
        </Field>
        <Field label="Password" htmlFor="password" error={formState.errors.password?.message} hint="At least 8 characters, with a letter and a number.">
          <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!formState.errors.password} {...register('password')} />
        </Field>
        <Button type="submit" className="mt-1 w-full" loading={reg.isPending}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
