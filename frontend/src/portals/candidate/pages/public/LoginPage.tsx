// ============================================================
// Clyptus Job Portal - Candidate Portal
// Page: LoginPage (Candidate Authentication)
// Pixel-accurate reproduction of Clyptus candidate login reference design
// ============================================================

import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useCandidateAuth } from '../../lib/session';
import { candidateApi } from '../../lib/api';
import { candidateQueryKeys } from '../../lib/queryKeys';
import { OnboardingStatusResponse } from '../../lib/types';
import { sanitizeNextUrl } from '../../lib/url';
import {
  Lock,
  Mail,
  AlertCircle,
  Eye,
  EyeOff,
  ArrowRight,
  FileText,
  Bell,
  Info,
} from 'lucide-react';
import candidateLoginBg from '@/assets/candidate-login-bg.webp';

// Custom clean 3-bar ascending chart icon matching the reference design exactly
const ChartBarsIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="3" y="14" width="4.5" height="7" rx="1.5" />
    <rect x="9.75" y="9" width="4.5" height="12" rx="1.5" />
    <rect x="16.5" y="4" width="4.5" height="17" rx="1.5" />
  </svg>
);

export const LoginPage: React.FC = () => {
  const { login } = useCandidateAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const rawNext = new URLSearchParams(location.search).get('next') || (location.state as any)?.from;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);

    try {
      await login({ email, password });

      // Check onboarding completion on server (authoritative source of truth)
      const onboardingStatus = await queryClient.fetchQuery({
        queryKey: candidateQueryKeys.onboarding,
        queryFn: () => candidateApi.get<OnboardingStatusResponse>('/candidate/onboarding/status'),
      });

      if (!onboardingStatus || onboardingStatus.onboardingStatus !== 'COMPLETE') {
        // If incomplete, resume at onboarding wizard
        navigate('/onboarding', { replace: true });
      } else {
        // If complete, redirect to /candidate/profile (or validated ?next= preventing open redirects)
        const target = sanitizeNextUrl(rawNext, '/candidate/profile');
        navigate(target, { replace: true });
      }
    } catch (err: any) {
      setError(err?.message || 'Invalid candidate email or password');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = () => {
    setError(null);
    setInfoMessage(null);
    if (!email.trim()) {
      setError('Please enter your email address to receive password recovery assistance.');
    } else {
      setInfoMessage('Automated password reset is currently unavailable. Please contact support@clyptus.com for account recovery.');
    }
  };

  const handleGoogleSignIn = () => {
    setInfoMessage(null);
    setError('Google Sign-In is not currently available. Please sign in with your email and password.');
  };

  return (
    <div className="candidate-login-view relative flex-1 flex flex-col justify-start bg-slate-50 pt-[84px] sm:pt-[92px] md:pt-[100px] pb-6 sm:pb-8 md:pb-10 lg:pb-12">
      {/* Background Architectural & Office Environment Image */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-[center_top] pointer-events-none select-none"
        style={{ backgroundImage: `url(${candidateLoginBg})` }}
        aria-hidden="true"
      />

      {/* Subtle Responsive Legibility Layer (protects contrast on smaller displays) */}
      <div
        className="absolute inset-0 z-[1] pointer-events-none bg-gradient-to-r from-white/95 via-white/80 to-transparent lg:from-white/30 lg:via-transparent lg:to-transparent"
        aria-hidden="true"
      />

      {/* Main Content Area - Aligned precisely to the same max-w-6xl grid as the navbar */}
      <div className="relative z-10 w-full px-3 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto pt-2 sm:pt-4 md:pt-3 pb-0 flex flex-col md:flex-row items-center md:items-start justify-between gap-6 md:gap-8 lg:gap-10">
          {/* Left Column: Career Introduction - Hidden on mobile (< md), shown on tablet and desktop (>= md) */}
          <div className="candidate-animate-intro hidden md:block w-full md:w-[50%] lg:w-[52%] max-w-[460px] lg:max-w-[500px] xl:max-w-[520px] text-left">
            {/* Welcome Back Accent & Overline */}
            <div className="flex items-center gap-2.5 mb-2 sm:mb-2.5">
              <span className="w-7 h-[3px] rounded-full bg-[#FF5500]" aria-hidden="true" />
              <span className="text-[11.5px] sm:text-[12px] font-bold tracking-[0.16em] uppercase text-slate-500 select-none">
                WELCOME BACK
              </span>
            </div>

            {/* Large Bold Headline */}
            <h1 className="text-[32px] sm:text-[38px] md:text-[40px] lg:text-[46px] xl:text-[50px] font-extrabold tracking-[-0.035em] leading-[1.05] text-[#0F172A] mb-2.5 sm:mb-3">
              Same
              <br />
              opportunities.
              <br />
              <span className="text-[#FF5500]">
                A brighter
                <br />
                tomorrow.
              </span>
            </h1>

            {/* Supporting Text */}
            <p className="text-slate-500 text-[13.5px] sm:text-[14.5px] leading-[1.5] max-w-[400px] mb-4 sm:mb-5 font-normal">
              Sign in to continue your job search, track applications and take the next step in your career.
            </p>

            {/* Three Vertically Stacked Feature Rows */}
            <div className="space-y-2.5 sm:space-y-3">
              {/* Feature 1: Track Applications */}
              <div className="flex items-center gap-3">
                <div className="w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-full bg-[#EFF6FF] border border-[#DBEAFE]/80 flex items-center justify-center shrink-0 text-[#2563EB] shadow-sm">
                  <FileText className="w-[17px] h-[17px]" strokeWidth={2.2} />
                </div>
                <div>
                  <h2 className="text-[14.5px] sm:text-[15.5px] font-bold text-[#0F172A] leading-snug">
                    Track Applications
                  </h2>
                  <p className="text-[12px] sm:text-[12.5px] text-slate-500 mt-0.5 leading-snug">
                    Keep all your applications in one place.
                  </p>
                </div>
              </div>

              {/* Feature 2: Get Notified */}
              <div className="flex items-center gap-3">
                <div className="w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-full bg-[#FFF7ED] border border-[#FFEDD5] flex items-center justify-center shrink-0 text-[#FF5500] shadow-sm">
                  <Bell className="w-[17px] h-[17px]" strokeWidth={2.2} />
                </div>
                <div>
                  <h2 className="text-[14.5px] sm:text-[15.5px] font-bold text-[#0F172A] leading-snug">
                    Get Notified
                  </h2>
                  <p className="text-[12px] sm:text-[12.5px] text-slate-500 mt-0.5 leading-snug">
                    Never miss important updates from recruiters.
                  </p>
                </div>
              </div>

              {/* Feature 3: Build Your Future */}
              <div className="flex items-center gap-3">
                <div className="w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-full bg-[#EFF6FF] border border-[#DBEAFE]/80 flex items-center justify-center shrink-0 text-[#2563EB] shadow-sm">
                  <ChartBarsIcon className="w-[16px] h-[16px]" />
                </div>
                <div>
                  <h2 className="text-[14.5px] sm:text-[15.5px] font-bold text-[#0F172A] leading-snug">
                    Build Your Future
                  </h2>
                  <p className="text-[12px] sm:text-[12.5px] text-slate-500 mt-0.5 leading-snug">
                    Explore opportunities that match your skills.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Candidate Login Card - Centered on mobile, right-aligned side-by-side on tablet/desktop */}
          <div className="candidate-animate-card w-full md:w-[48%] lg:w-[46%] flex flex-col items-center md:items-end justify-center relative">
            {/* White Login Card - Reduced footprint & balanced padding */}
            <div className="w-full max-w-[360px] sm:max-w-[380px] md:max-w-[380px] lg:max-w-[390px] mx-auto md:mr-0 bg-white rounded-[22px] sm:rounded-[24px] p-5 sm:p-6 lg:p-7 shadow-[0_16px_36px_-10px_rgba(15,23,42,0.10),0_2px_10px_rgba(15,23,42,0.03)] border border-slate-100/90 relative z-10">


              {/* Heading & Subtitle */}
              <h2 className="text-[22px] sm:text-[24px] font-bold text-[#0F172A] tracking-[-0.025em] leading-tight mb-0.5">
                Sign In
              </h2>
              <p className="text-slate-500 text-[12.5px] sm:text-[13px] leading-relaxed mb-3.5">
                Welcome back! Please enter your details to continue.
              </p>

              {/* Error Banner */}
              {error && (
                <div
                  className="mb-2.5 p-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[12px] flex items-start gap-1.5 animate-fadeIn"
                  role="alert"
                >
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 text-red-500 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Informational Message Banner */}
              {infoMessage && (
                <div
                  className="mb-2.5 p-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-[12px] flex items-start gap-1.5 animate-fadeIn"
                  role="status"
                >
                  <Info className="w-3.5 h-3.5 flex-shrink-0 text-blue-500 mt-0.5" />
                  <span>{infoMessage}</span>
                </div>
              )}

              {/* Login Form */}
              <form onSubmit={handleSubmit} className="space-y-2.5">
                {/* Email Address */}
                <div>
                  <label
                    htmlFor="candidate-login-email"
                    className="block text-[12px] font-semibold text-[#0F172A] mb-1"
                  >
                    Email Address
                  </label>
                  <div className="relative group">
                    <Mail
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#FF5314] transition-colors pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="candidate-login-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      className="w-full h-[40px] sm:h-[42px] pl-10 pr-3.5 rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 text-[13px] font-normal outline-none focus:outline-none hover:border-slate-300 focus:border-[#FF5314] ring-2 ring-transparent focus:ring-[#FF5314]/15 transition-[border-color,box-shadow] duration-150"
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <label
                    htmlFor="candidate-login-password"
                    className="block text-[12px] font-semibold text-[#0F172A] mb-1"
                  >
                    Password
                  </label>
                  <div className="relative group">
                    <Lock
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#FF5314] transition-colors pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="candidate-login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className="w-full h-[40px] sm:h-[42px] pl-10 pr-10 rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 text-[13px] font-normal outline-none focus:outline-none hover:border-slate-300 focus:border-[#FF5314] ring-2 ring-transparent focus:ring-[#FF5314]/15 transition-[border-color,box-shadow] duration-150"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none transition-colors cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Forgot Password Link */}
                <div className="flex justify-end pt-0.5">
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    className="text-[11.5px] sm:text-[12px] font-semibold text-[#FF5500] hover:text-[#E04800] hover:underline focus:outline-none transition-colors cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>

                {/* Sign In Primary Action Button */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[40px] sm:h-[42px] rounded-lg sm:rounded-xl bg-[#FF5500] hover:bg-[#E04800] active:scale-[0.99] text-white font-semibold text-[14px] flex items-center justify-center gap-2 shadow-[0_3px_12px_rgba(255,85,0,0.28)] hover:shadow-[0_5px_16px_rgba(255,85,0,0.36)] transition-all duration-200 group disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
                >
                  {loading ? (
                    <span className="inline-flex items-center gap-1.5 text-[13.5px]">
                      <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      Signing In...
                    </span>
                  ) : (
                    <>
                      <span>Sign In</span>
                      <ArrowRight className="w-[15px] h-[15px] group-hover:translate-x-1 transition-transform duration-200" />
                    </>
                  )}
                </button>

                {/* OR Separator */}
                <div className="relative my-2 text-center">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <span className="relative bg-white px-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    OR
                  </span>
                </div>

                {/* Continue with Google Button */}
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="w-full h-[38px] sm:h-[40px] rounded-lg sm:rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50/80 bg-white text-slate-800 font-semibold text-[12.5px] sm:text-[13px] flex items-center justify-center gap-2 shadow-sm hover:shadow transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-slate-200 cursor-pointer"
                >
                  <svg className="w-[15px] h-[15px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>
              </form>

              {/* Create Account Link */}
              <div className="text-center mt-3 text-[12.5px] text-slate-600">
                Don't have an account?{' '}
                <Link
                  to={rawNext ? `/register?next=${encodeURIComponent(rawNext)}` : '/register'}
                  className="font-semibold text-[#FF5500] hover:text-[#E04800] hover:underline transition-colors ml-0.5"
                >
                  Create account
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};


