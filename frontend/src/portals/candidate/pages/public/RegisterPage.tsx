// ============================================================
// Clyptus Job Portal - Candidate Portal
// Page: RegisterPage (Candidate Registration)
// Matches the exact Clyptus candidate reference design
// Fully responsive, sub-400ms performance, zero footer overlap
// ============================================================

import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useCandidateAuth } from '../../lib/session';
import {
  Compass,
  FileCheck,
  ShieldCheck,
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ChevronDown,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Circle,
  Info,
} from 'lucide-react';

import candidateSignupBg from '@/assets/candidate-signup-bg.webp';

export const RegisterPage: React.FC = () => {
  const { register } = useCandidateAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const nextUrl = new URLSearchParams(location.search).get('next') || (location.state as any)?.from || '/candidate/dashboard';

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    phone: '',
  });
  const [countryCode, setCountryCode] = useState('+91');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [visibleToRecruiters, setVisibleToRecruiters] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Dynamic password validation checks
  const hasMinLength = form.password.length >= 8;
  const hasUpper = /[A-Z]/.test(form.password);
  const hasNumber = /\d/.test(form.password);
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(form.password);
  const passwordsMatch = form.password.length > 0 && form.password === confirmPassword;
  const isPasswordValid = hasMinLength && hasUpper && hasNumber && hasSpecial;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!termsAccepted) {
      setError('You must accept the Terms of Service and Privacy Notice to register.');
      return;
    }

    if (!isPasswordValid) {
      setError('Please satisfy all password security requirements before proceeding.');
      return;
    }

    if (!passwordsMatch) {
      setError('Passwords do not match. Please re-enter your password.');
      return;
    }

    setLoading(true);

    try {
      const fullPhone = form.phone.trim() ? `${countryCode} ${form.phone.trim()}` : undefined;
      await register({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        password: form.password,
        phone: fullPhone,
        visibleToRecruiters: visibleToRecruiters,
      });
      // Flow requirement: immediately redirect to candidate onboarding wizard
      navigate('/onboarding', { replace: true });
    } catch (err: any) {
      setError(err?.message || 'Unable to create candidate account. Please check your details.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = () => {
    setInfoMessage(null);
    setError('Google Sign-In is not currently available. Please create your account using your email and password.');
  };

  return (
    <div className="candidate-register-view relative flex-1 flex flex-col justify-start bg-slate-50 pt-[84px] sm:pt-[92px] md:pt-[100px] pb-10 sm:pb-14 lg:pb-16">
      {/* Background Architectural & City Skyline Environment Image */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-[center_top] pointer-events-none select-none"
        style={{ backgroundImage: `url(${candidateSignupBg})` }}
        aria-hidden="true"
      />

      {/* Subtle Responsive Legibility Layer (protects text contrast across displays) */}
      <div
        className="absolute inset-0 z-[1] pointer-events-none bg-gradient-to-r from-white/90 via-white/60 to-transparent lg:from-white/75 lg:via-white/20 lg:to-transparent"
        aria-hidden="true"
      />

      {/* Main Content Area - Aligned to max-w-6xl grid matching navbar */}
      <div className="relative z-10 w-full px-3 sm:px-6 lg:px-8 flex-1 flex flex-col justify-start">
        <div className="max-w-6xl w-full mx-auto pt-2 sm:pt-4 md:pt-3 pb-0 flex flex-col md:flex-row items-center md:items-start justify-between gap-6 md:gap-8 lg:gap-10 xl:gap-12">

          {/* Left Column: Career Introduction - Hidden on mobile (< md), shown on tablet and desktop (>= md) */}
          <div className="candidate-register-intro hidden md:block w-full md:w-[48%] xl:w-[47%] max-w-[480px] xl:max-w-[500px] text-left pt-1 sm:pt-2">
            {/* Small Label with Orange Accent */}
            <div className="flex items-center gap-2.5 mb-2 sm:mb-2.5">
              <span className="w-7 h-[3px] rounded-full bg-[#FF5500]" aria-hidden="true" />
              <span className="text-[11.5px] sm:text-[12px] font-bold tracking-[0.16em] uppercase text-slate-500 select-none">
                JOIN CLYPTUS
              </span>
            </div>

            {/* Large Bold Headline */}
            <h1 className="text-[32px] sm:text-[38px] lg:text-[42px] xl:text-[46px] font-extrabold tracking-[-0.035em] leading-[1.06] text-[#0F172A] mb-2.5 sm:mb-3">
              Start your
              <br />
              next chapter
              <br />
              <span className="text-[#FF5500]">with Clyptus.</span>
            </h1>

            {/* Supporting Text */}
            <p className="text-slate-500 text-[13.5px] sm:text-[14px] leading-[1.5] max-w-[420px] mb-5 sm:mb-7 font-normal">
              Create your account and get access to thousands of opportunities, personalised recommendations and career tools.
            </p>

            {/* Three Vertically Stacked Feature Rows */}
            <div className="space-y-3.5 sm:space-y-4">
              {/* Feature 1: Discover Opportunities */}
              <div className="flex items-center gap-3">
                <div className="w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-full bg-[#FFF0E6] flex items-center justify-center shrink-0 text-[#FF5500] shadow-[0_2px_8px_rgba(255,85,0,0.08)]">
                  <Compass className="w-[18px] h-[18px]" strokeWidth={2.2} />
                </div>
                <div>
                  <h2 className="text-[14px] sm:text-[14.5px] font-bold text-[#0F172A] leading-snug">
                    Discover Opportunities
                  </h2>
                  <p className="text-[12px] text-slate-500 mt-0.5 leading-snug">
                    Find jobs that match your skills, experience and goals.
                  </p>
                </div>
              </div>

              {/* Feature 2: Build Your Profile */}
              <div className="flex items-center gap-3">
                <div className="w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-full bg-[#EBF3FF] flex items-center justify-center shrink-0 text-[#2563EB] shadow-[0_2px_8px_rgba(37,99,235,0.08)]">
                  <FileCheck className="w-[18px] h-[18px]" strokeWidth={2.2} />
                </div>
                <div>
                  <h2 className="text-[14px] sm:text-[14.5px] font-bold text-[#0F172A] leading-snug">
                    Build Your Profile
                  </h2>
                  <p className="text-[12px] text-slate-500 mt-0.5 leading-snug">
                    Showcase your skills, experience and achievements.
                  </p>
                </div>
              </div>

              {/* Feature 3: Get Hired Faster */}
              <div className="flex items-center gap-3">
                <div className="w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] rounded-full bg-[#EAF8F0] flex items-center justify-center shrink-0 text-[#16A34A] shadow-[0_2px_8px_rgba(22,163,74,0.08)]">
                  <ShieldCheck className="w-[18px] h-[18px]" strokeWidth={2.2} />
                </div>
                <div>
                  <h2 className="text-[14px] sm:text-[14.5px] font-bold text-[#0F172A] leading-snug">
                    Get Hired Faster
                  </h2>
                  <p className="text-[12px] text-slate-500 mt-0.5 leading-snug">
                    Connect with top companies and take the next step.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Candidate Signup Card - Text sizes & style matching login card */}
          <div className="w-full md:w-[48%] lg:w-[48%] xl:w-[46%] flex flex-col items-center md:items-end justify-start relative">
            <div className="w-full max-w-[390px] sm:max-w-[420px] md:max-w-[430px] lg:max-w-[440px] mx-auto md:mr-0 bg-white rounded-[22px] sm:rounded-[24px] p-5 sm:p-6 shadow-[0_16px_36px_-10px_rgba(15,23,42,0.10),0_2px_10px_rgba(15,23,42,0.03)] border border-slate-100/90 relative z-10">
              {/* Heading & Subtitle */}
              <h2 className="text-[20px] sm:text-[22px] font-bold text-[#0F172A] tracking-[-0.025em] leading-tight mb-0.5">
                Create your account
              </h2>
              <p className="text-slate-500 text-[12px] sm:text-[12.5px] leading-relaxed mb-3">
                Start applying to verified career opportunities and build your professional profile.
              </p>

              {/* Error Banner */}
              {error && (
                <div
                  className="mb-2.5 p-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11.5px] flex items-start gap-1.5 animate-fadeIn"
                  role="alert"
                >
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 text-red-500 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Informational Message Banner */}
              {infoMessage && (
                <div
                  className="mb-2.5 p-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-[11.5px] flex items-start gap-1.5 animate-fadeIn"
                  role="status"
                >
                  <Info className="w-3.5 h-3.5 flex-shrink-0 text-blue-500 mt-0.5" />
                  <span>{infoMessage}</span>
                </div>
              )}

              {/* Signup Form */}
              <form onSubmit={handleSubmit} className="space-y-2.5">

                {/* First Name & Last Name */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="candidate-register-firstname"
                      className="block text-[11.5px] sm:text-[12px] font-semibold text-[#0F172A] mb-1"
                    >
                      First Name
                    </label>
                    <div className="relative group">
                      <User
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#FF5314] transition-colors pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="candidate-register-firstname"
                        type="text"
                        required
                        value={form.firstName}
                        onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                        placeholder="Jane"
                        className="w-full h-[38px] sm:h-[40px] pl-10 pr-3 rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 text-[13px] font-normal outline-none focus:outline-none hover:border-slate-300 focus:border-[#FF5314] ring-2 ring-transparent focus:ring-[#FF5314]/15 transition-[border-color,box-shadow] duration-150"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="candidate-register-lastname"
                      className="block text-[11.5px] sm:text-[12px] font-semibold text-[#0F172A] mb-1"
                    >
                      Last Name
                    </label>
                    <div className="relative group">
                      <User
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#FF5314] transition-colors pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="candidate-register-lastname"
                        type="text"
                        required
                        value={form.lastName}
                        onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                        placeholder="Doe"
                        className="w-full h-[38px] sm:h-[40px] pl-10 pr-3 rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 text-[13px] font-normal outline-none focus:outline-none hover:border-slate-300 focus:border-[#FF5314] ring-2 ring-transparent focus:ring-[#FF5314]/15 transition-[border-color,box-shadow] duration-150"
                      />
                    </div>
                  </div>
                </div>

                {/* Email Address */}
                <div>
                  <label
                    htmlFor="candidate-register-email"
                    className="block text-[11.5px] sm:text-[12px] font-semibold text-[#0F172A] mb-1"
                  >
                    Email Address
                  </label>
                  <div className="relative group">
                    <Mail
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#FF5314] transition-colors pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="candidate-register-email"
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="jane.doe@example.com"
                      autoComplete="email"
                      className="w-full h-[38px] sm:h-[40px] pl-10 pr-3.5 rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 text-[13px] font-normal outline-none focus:outline-none hover:border-slate-300 focus:border-[#FF5314] ring-2 ring-transparent focus:ring-[#FF5314]/15 transition-[border-color,box-shadow] duration-150"
                    />
                  </div>
                </div>

                {/* Phone Number (Optional) with Country Code Dropdown */}
                <div>
                  <label
                    htmlFor="candidate-register-phone"
                    className="block text-[11.5px] sm:text-[12px] font-semibold text-[#0F172A] mb-1"
                  >
                    Phone Number (Optional)
                  </label>
                  <div className="grid grid-cols-[82px_1fr] gap-2">
                    <div className="relative">
                      <select
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        aria-label="Country Code"
                        className="w-full h-[38px] sm:h-[40px] pl-2.5 pr-6 rounded-xl border border-slate-200 bg-white text-slate-800 text-[12.5px] font-semibold appearance-none outline-none focus:outline-none hover:border-slate-300 focus:border-[#FF5314] ring-2 ring-transparent focus:ring-[#FF5314]/15 transition-[border-color,box-shadow] duration-150 cursor-pointer"
                      >
                        <option value="+91">+91</option>
                        <option value="+1">+1</option>
                        <option value="+44">+44</option>
                        <option value="+971">+971</option>
                        <option value="+65">+65</option>
                        <option value="+61">+61</option>
                        <option value="+49">+49</option>
                        <option value="+33">+33</option>
                      </select>
                      <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                    </div>
                    <input
                      id="candidate-register-phone"
                      type="tel"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="98765 43210"
                      className="w-full h-[38px] sm:h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 text-[13px] font-normal outline-none focus:outline-none hover:border-slate-300 focus:border-[#FF5314] ring-2 ring-transparent focus:ring-[#FF5314]/15 transition-[border-color,box-shadow] duration-150"
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <label
                    htmlFor="candidate-register-password"
                    className="block text-[11.5px] sm:text-[12px] font-semibold text-[#0F172A] mb-1"
                  >
                    Password
                  </label>
                  <div className="relative group">
                    <Lock
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#FF5314] transition-colors pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="candidate-register-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="Enter password"
                      autoComplete="new-password"
                      className="w-full h-[38px] sm:h-[40px] pl-10 pr-10 rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 text-[13px] font-normal outline-none focus:outline-none hover:border-slate-300 focus:border-[#FF5314] ring-2 ring-transparent focus:ring-[#FF5314]/15 transition-[border-color,box-shadow] duration-150"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none p-1 cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Confirm Password */}
                <div>
                  <label
                    htmlFor="candidate-register-confirm"
                    className="block text-[11.5px] sm:text-[12px] font-semibold text-[#0F172A] mb-1"
                  >
                    Confirm Password
                  </label>
                  <div className="relative group">
                    <Lock
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#FF5314] transition-colors pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="candidate-register-confirm"
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm password"
                      autoComplete="new-password"
                      className="w-full h-[38px] sm:h-[40px] pl-10 pr-10 rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 text-[13px] font-normal outline-none focus:outline-none hover:border-slate-300 focus:border-[#FF5314] ring-2 ring-transparent focus:ring-[#FF5314]/15 transition-[border-color,box-shadow] duration-150"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none p-1 cursor-pointer"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Password Mismatch Message */}
                {confirmPassword.length > 0 && !passwordsMatch && (
                  <p className="text-[11.5px] text-red-600 font-medium">Passwords do not match</p>
                )}

                {/* Real-time Password Security Requirements Checklist */}
                {form.password.length > 0 && (
                  <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/90 space-y-1 text-[11px] text-slate-600">
                    <p className="font-semibold text-slate-700 mb-0.5">Password Requirements:</p>
                    <div className="flex items-center gap-1.5">
                      {hasMinLength ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      )}
                      <span className={hasMinLength ? 'text-emerald-700 font-medium' : ''}>
                        At least 8 characters
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {hasUpper ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      )}
                      <span className={hasUpper ? 'text-emerald-700 font-medium' : ''}>
                        At least 1 uppercase letter (A-Z)
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {hasNumber ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      )}
                      <span className={hasNumber ? 'text-emerald-700 font-medium' : ''}>
                        At least 1 number (0-9)
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {hasSpecial ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      )}
                      <span className={hasSpecial ? 'text-emerald-700 font-medium' : ''}>
                        At least 1 special character (!@#$...)
                      </span>
                    </div>
                  </div>
                )}



                {/* Global Talent Discovery (Recruiter Visibility) */}
                <div className="pt-0.5">
                  <label className="flex items-start gap-2 text-[11.5px] sm:text-[12px] text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={visibleToRecruiters}
                      onChange={(e) => setVisibleToRecruiters(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#FF5500] accent-[#FF5500] focus:ring-[#FF5500] h-3.5 w-3.5 shrink-0"
                    />
                    <span className="leading-snug">
                      Allow verified recruiters to discover my profile
                    </span>
                  </label>
                </div>

                {/* Terms & Privacy Consent Checkbox (India DPDP Act Compliance) */}
                <div className="pt-0.5">
                  <label className="flex items-start gap-2 text-[11.5px] sm:text-[12px] text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      required
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#FF5500] accent-[#FF5500] focus:ring-[#FF5500] h-3.5 w-3.5 shrink-0"
                    />
                    <span className="leading-snug">
                      I agree to the{' '}
                      <a
                        href="#terms"
                        onClick={(e) => e.preventDefault()}
                        className="font-semibold text-[#FF5500] hover:underline"
                      >
                        Terms of Service
                      </a>{' '}
                      and consent to processing of my data as per the{' '}
                      <a
                        href="#privacy"
                        onClick={(e) => e.preventDefault()}
                        className="font-semibold text-[#FF5500] hover:underline"
                      >
                        Privacy Notice
                      </a>{' '}
                      (India DPDP Act compliant).
                    </span>
                  </label>
                </div>

                {/* Create Account Submit Button - Matching Login button styling */}
                <button
                  type="submit"
                  disabled={loading || !isPasswordValid || !passwordsMatch || !termsAccepted}
                  className="w-full h-[38px] sm:h-[40px] rounded-xl bg-[#FF5500] hover:bg-[#E04800] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-[13.5px] sm:text-[14px] flex items-center justify-center gap-2 shadow-[0_3px_10px_rgba(255,85,0,0.25)] hover:shadow-[0_5px_14px_rgba(255,85,0,0.32)] transition-all cursor-pointer"
                >
                  {loading ? (
                    <span className="inline-flex items-center gap-1.5 text-[13px]">
                      <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      Creating Account...
                    </span>
                  ) : (
                    <>
                      <span>Create Account</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>

                {/* OR Divider */}
                <div className="relative my-1.5 text-center">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <span className="relative bg-white px-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    OR
                  </span>
                </div>

                {/* Continue with Google */}
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="w-full h-[36px] sm:h-[38px] rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50/80 bg-white text-slate-800 font-semibold text-[12px] sm:text-[12.5px] flex items-center justify-center gap-2 shadow-sm hover:shadow transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-slate-200 cursor-pointer"
                >
                  <svg className="w-[15px] h-[15px] shrink-0" viewBox="0 0 24 24">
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

              {/* Already have an account? Sign in */}
              <div className="text-center mt-2.5 text-[12px] text-slate-600">
                Already have an account?{' '}
                <Link
                  to={nextUrl && nextUrl !== '/candidate/dashboard' ? `/login?next=${encodeURIComponent(nextUrl)}` : '/login'}
                  className="font-semibold text-[#FF5500] hover:text-[#E04800] hover:underline transition-colors ml-0.5"
                >
                  Sign in
                </Link>
              </div>

            </div>
          </div>

        </div>
      </div>
    </div>
  );
};
