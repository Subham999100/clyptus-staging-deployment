// ============================================================
// Organisation portal — sign in & accept invitation
// ============================================================

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Briefcase, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import '../org.css';
import { api, errorMessage } from '../lib/api';
import { label } from '../lib/format';
import { getToken, login, useOrgSessionStatus } from '../lib/session';
import { Button, Card, Field, Input } from '../ui/ui';
import loginBackground from '@/assets/recruiterlogin.webp';
import './org-login.css';

function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="org-auth flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-50 via-white to-sky-50 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Briefcase className="h-5 w-5" />
          </span>
          <span className="text-lg font-semibold text-slate-800">Clyptus Hiring</span>
        </div>
        <Card className="p-6">
          <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </Card>
      </div>
    </div>
  );
}

// "Remember me" only pre-fills the work email in this browser; the session itself is unchanged.
const REMEMBERED_EMAIL_KEY = 'clyptus_org_login_email';
function readRememberedEmail() {
  try {
    return localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
}
function saveRememberedEmail(email: string | null) {
  try {
    if (email) localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
    else localStorage.removeItem(REMEMBERED_EMAIL_KEY);
  } catch {
    // Storage may be unavailable
  }
}

const loginSchema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
});

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const sessionStatus = useOrgSessionStatus();
  const state = location.state as { from?: string; message?: string } | null;
  const [error, setError] = useState<string | null>(state?.message ?? null);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberedEmail] = useState(readRememberedEmail);
  const [remember, setRemember] = useState(!!rememberedEmail);
  const [showResetHelp, setShowResetHelp] = useState(false);
  const { register, handleSubmit, formState } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: rememberedEmail },
  });

  // A restorable session (page reload) is resolved before showing the form.
  if (sessionStatus === 'initializing') return null;
  if (getToken() && !state?.message) return <Navigate to="/org" replace />;

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      const res = await login(values.email, values.password);
      saveRememberedEmail(remember ? values.email : null);
      qc.clear();
      if (res?.requiresPasswordChange) {
        navigate('/org/change-password', { replace: true });
      } else {
        navigate(state?.from && state.from.startsWith('/org') && !state.from.startsWith('/org/change-password') ? state.from : '/org', { replace: true });
      }
    } catch (e) {
      setError(errorMessage(e, 'Could not sign in'));
    }
  });

  return (
    <div className="org-auth org-login" style={{ backgroundImage: `url(${loginBackground})` }}>
      <div className="org-login-aside" aria-hidden="true">
        <span className="org-login-rule" />
        <ul>
          <li>PEOPLE</li>
          <li>PLATFORMS</li>
          <li>POSSIBILITIES</li>
        </ul>
      </div>

      <main className="org-login-main">
        <div className="org-login-brand">
          <span className="org-login-brand-icon">
            <Briefcase strokeWidth={2.3} />
          </span>
          <span className="org-login-brand-name">
            Clyptus <span>Hiring</span>
          </span>
        </div>
        <p className="org-login-tagline">One platform. Endless possibilities.</p>
        <p className="org-login-subtitle">Sign in to your workspace.</p>

        <div className="org-login-card">
          <h1>
            Welcome <span>back</span>
          </h1>
          <p className="org-login-card-subtitle">Sign in to continue to your workspace.</p>

          <form onSubmit={onSubmit} className="org-login-form" noValidate>
            {error && (
              <div className="org-login-error" role="alert">
                {error}
              </div>
            )}
            <div className="org-login-field">
              <label htmlFor="org-login-email">Work email</label>
              <div className="org-login-input">
                <Mail className="org-login-input-icon" strokeWidth={1.8} />
                <input
                  id="org-login-email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  placeholder="you@company.com"
                  aria-invalid={!!formState.errors.email}
                  {...register('email')}
                />
              </div>
              {formState.errors.email?.message && <span className="org-login-field-error">{formState.errors.email.message}</span>}
            </div>
            <div className="org-login-field">
              <label htmlFor="org-login-password">Password</label>
              <div className="org-login-input">
                <Lock className="org-login-input-icon" strokeWidth={1.8} />
                <input
                  id="org-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  aria-invalid={!!formState.errors.password}
                  {...register('password')}
                />
                <button
                  type="button"
                  className="org-login-eye"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff strokeWidth={1.8} /> : <Eye strokeWidth={1.8} />}
                </button>
              </div>
              {formState.errors.password?.message && <span className="org-login-field-error">{formState.errors.password.message}</span>}
            </div>
            <div className="org-login-options">
              <label className="org-login-remember">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                <span>Remember me</span>
              </label>
              <button
                type="button"
                className="org-login-forgot"
                onClick={() => setShowResetHelp((v) => !v)}
                aria-expanded={showResetHelp}
              >
                Forgot password?
              </button>
            </div>
            {showResetHelp && (
              <p className="org-login-reset-help" role="status">
                Ask your organisation admin to reset your password.
              </p>
            )}
            <button type="submit" className="org-login-submit" disabled={formState.isSubmitting}>
              {formState.isSubmitting && <Loader2 className="org-login-spin" />}
              Sign in
              {!formState.isSubmitting && <ArrowRight strokeWidth={2} />}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z
      .string()
      .min(10, 'At least 10 characters')
      .regex(/[A-Za-z]/, 'Include a letter')
      .regex(/\d/, 'Include a number'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    path: ['newPassword'],
    message: 'New password must be different from current password',
  });

export function ChangePasswordPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const sessionStatus = useOrgSessionStatus();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.infer<typeof changePasswordSchema>>({
    resolver: zodResolver(changePasswordSchema),
  });

  if (sessionStatus === 'initializing') return null;
  if (!getToken()) return <Navigate to="/org/login" replace />;

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      await api.post('/org/auth/change-password', {
        currentPassword: v.currentPassword,
        newPassword: v.newPassword,
        confirmPassword: v.confirmPassword,
      });
      await qc.invalidateQueries();
      navigate('/org', { replace: true });
    } catch (e) {
      setError(errorMessage(e, 'Could not change password'));
    }
  });

  return (
    <AuthLayout
      title="Change Your Password"
      subtitle="For security, you must change your password before accessing your workspace."
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
        <Field label="Current Password" error={formState.errors.currentPassword?.message}>
          <Input type="password" autoComplete="current-password" autoFocus {...register('currentPassword')} />
        </Field>
        <Field
          label="New Password"
          error={formState.errors.newPassword?.message}
          hint="10+ characters with letters and numbers"
        >
          <Input type="password" autoComplete="new-password" {...register('newPassword')} />
        </Field>
        <Field label="Confirm New Password" error={formState.errors.confirmPassword?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirmPassword')} />
        </Field>
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>
          Change Password
        </Button>
      </form>
    </AuthLayout>
  );
}

const acceptSchema = z
  .object({
    firstName: z.string().trim().min(1, 'Required').max(80),
    lastName: z.string().trim().min(1, 'Required').max(80),
    password: z
      .string()
      .min(10, 'At least 10 characters')
      .regex(/[A-Za-z]/, 'Include a letter')
      .regex(/\d/, 'Include a number'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export function AcceptInvitePage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const preview = useQuery({
    queryKey: ['org', 'invite-preview', token],
    queryFn: () => api.get<{ email: string; role: string; organisationName: string; expiresAt: string }>('/org/invitations/preview', { token }),
    enabled: !!token,
    retry: false,
  });
  const { register, handleSubmit, formState } = useForm<z.infer<typeof acceptSchema>>({ resolver: zodResolver(acceptSchema) });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      await api.post('/org/invitations/accept', { token, firstName: v.firstName, lastName: v.lastName, password: v.password });
      await login(preview.data.email, v.password);
      navigate('/org', { replace: true });
    } catch (e) {
      setError(errorMessage(e, 'Could not accept the invitation'));
    }
  });

  if (!token || preview.isError) {
    return (
      <AuthLayout title="Invitation unavailable" subtitle={errorMessage(preview.error, 'This invitation link is invalid.')}>
        <Link to="/org/login" className="text-sm font-medium text-indigo-600 hover:underline">
          Go to sign in
        </Link>
      </AuthLayout>
    );
  }
  if (preview.isLoading) {
    return (
      <AuthLayout title="Checking your invitation…">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={`Join ${preview.data.organisationName}`} subtitle={`You were invited as ${label(preview.data.role)} (${preview.data.email}).`}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name" error={formState.errors.firstName?.message}>
            <Input autoFocus {...register('firstName')} />
          </Field>
          <Field label="Last name" error={formState.errors.lastName?.message}>
            <Input {...register('lastName')} />
          </Field>
        </div>
        <Field label="Password" error={formState.errors.password?.message} hint="10+ characters with letters and numbers">
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label="Confirm password" error={formState.errors.confirm?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirm')} />
        </Field>
        <Button type="submit" className="w-full" loading={formState.isSubmitting}>
          Create account & join
        </Button>
      </form>
    </AuthLayout>
  );
}
