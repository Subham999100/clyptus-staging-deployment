import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Calendar, Loader2 } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { qk } from '../lib/queryKeys';
import { toast } from '../ui/toast';
import { PageSkeleton } from '../ui/ui';

interface RecruiterProfileData {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  title: string | null;
  timezone: string;
  joinedAt?: string;
}

export function RecruiterProfileView() {
  const qc = useQueryClient();
  const { data: profile, isLoading } = useQuery({
    queryKey: qk.profile,
    queryFn: () => api.get<RecruiterProfileData>('/org/profile'),
  });

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [title, setTitle] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (profile) {
      setFirstName(profile.firstName || '');
      setLastName(profile.lastName || '');
      setTitle(profile.title || '');
    }
  }, [profile]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const cleanFirst = firstName.trim();
      const cleanLast = lastName.trim();
      if (!cleanFirst) throw new Error('First name is required');
      if (!cleanLast) throw new Error('Last name is required');

      return api.patch<RecruiterProfileData>('/org/profile', {
        firstName: cleanFirst,
        lastName: cleanLast,
        title: title.trim() || undefined,
      });
    },
    onSuccess: (data) => {
      toast.success('Profile saved successfully');
      setValidationError('');
      qc.invalidateQueries({ queryKey: qk.profile });
      qc.invalidateQueries({ queryKey: qk.me });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : errorMessage(err);
      toast.error(msg);
      setValidationError(msg);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (saveMutation.isPending) return;

    if (!firstName.trim() || !lastName.trim()) {
      setValidationError('Please enter both your first and last name.');
      return;
    }
    setValidationError('');
    saveMutation.mutate();
  };

  if (isLoading || !profile) {
    return <PageSkeleton />;
  }

  const initials = `${(profile.firstName?.[0] || '').toUpperCase()}${(profile.lastName?.[0] || '').toUpperCase()}` || 'R';
  const fullName = `${profile.firstName || ''} ${profile.lastName || ''}`.trim() || 'Recruiter';
  const displayTitle = profile.title || 'Technical Recruiter';

  let formattedDate = 'Joined recently';
  if (profile.joinedAt) {
    try {
      const d = new Date(profile.joinedAt);
      formattedDate = `Joined ${d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;
    } catch {
      // keep default
    }
  }

  return (
    <div className="w-full">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Profile information</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Update your personal details and view your account information.
        </p>
      </div>

      {/* Two-card layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Profile Summary Card */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E5DFD7] p-6 shadow-sm">
          <div className="flex flex-col items-center text-center">
            <div
              className="h-24 w-24 rounded-full bg-[#FFF7ED] border-2 border-[#FED7AA] text-[#E8630A] flex items-center justify-center text-2xl font-bold tracking-wider mb-4 shadow-sm"
              aria-hidden="true"
            >
              {initials}
            </div>
            <h2 className="text-lg font-bold text-[#0F172A]">{fullName}</h2>
            <p className="text-sm font-medium text-[#64748B] mt-0.5">{displayTitle}</p>
          </div>

          <div className="mt-6 pt-6 border-t border-[#F1ECE6] space-y-3.5 text-sm text-[#475569]">
            <div className="flex items-center gap-3">
              <Mail className="h-4 w-4 text-[#94A3B8] shrink-0" />
              <span className="truncate text-slate-700 font-normal">{profile.email}</span>
            </div>
            <div className="flex items-center gap-3">
              <Calendar className="h-4 w-4 text-[#94A3B8] shrink-0" />
              <span className="text-slate-700 font-normal">{formattedDate}</span>
            </div>
          </div>
        </div>

        {/* Right Personal Details Card */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E5DFD7] p-6 shadow-sm">
          <div className="border-b border-[#F1ECE6] pb-4 mb-5">
            <h2 className="text-base font-bold text-[#0F172A]">Personal details</h2>
            <p className="text-xs text-[#64748B] mt-1">Update your personal information.</p>
          </div>

          {validationError && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl" role="alert">
              {validationError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label htmlFor="recruiter-firstName" className="block text-xs font-semibold text-[#334155] mb-1.5">
                  First name <span className="text-red-500">*</span>
                </label>
                <input
                  id="recruiter-firstName"
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="e.g. Priya"
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#E8630A] focus:outline-none focus:ring-1 focus:ring-[#E8630A] transition"
                />
              </div>

              <div>
                <label htmlFor="recruiter-lastName" className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Last name <span className="text-red-500">*</span>
                </label>
                <input
                  id="recruiter-lastName"
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="e.g. Sharma"
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#E8630A] focus:outline-none focus:ring-1 focus:ring-[#E8630A] transition"
                />
              </div>
            </div>

            <div className="mb-6">
              <label htmlFor="recruiter-jobTitle" className="block text-xs font-semibold text-[#334155] mb-1.5">
                Job title
              </label>
              <input
                id="recruiter-jobTitle"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Senior Tech Recruiter"
                className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#E8630A] focus:outline-none focus:ring-1 focus:ring-[#E8630A] transition"
              />
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E8630A] hover:bg-[#CF5400] text-white px-6 py-2.5 text-sm font-semibold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-[#E8630A] focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {saveMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving changes…</span>
                  </>
                ) : (
                  <span>Save changes</span>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

