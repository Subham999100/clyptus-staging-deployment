// ============================================================
// Clyptus Job Portal - Candidate Portal
// Step 1: Basic Details Form (Pixel-Perfect Matching Reference)
// Two-column responsive layout, Clyptus brand tokens, custom styled inputs
// React Hook Form + Zod, full accessibility (aria-invalid, aria-describedby)
// ============================================================

import React, { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { INDIAN_CITIES } from '../../lib/constants';
import { MapPin, User, Mail, Phone, Calendar, ChevronDown } from 'lucide-react';

export const step1Schema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, { message: 'Full name must be at least 2 characters' })
    .max(200, { message: 'Full name cannot exceed 200 characters' })
    .regex(/^[a-zA-Z\u00C0-\u024F\u1E00-\u1EFF\s.'-]+$/, {
      message: 'Full name can only contain letters, spaces, dots, hyphens, and apostrophes',
    }),
  email: z.string().email({ message: 'A valid email address is required' }),
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, {
      message: 'Mobile number must be a valid 10-digit Indian phone number starting with 6-9',
    }),
  phoneCountryCode: z.string().default('+91'),
  location: z
    .string()
    .trim()
    .min(2, { message: 'City is required' })
    .max(100, { message: 'City cannot exceed 100 characters' }),
  dateOfBirth: z
    .string()
    .optional()
    .refine(
      (val) => {
        if (!val) return true;
        const dob = new Date(val);
        if (isNaN(dob.getTime())) return false;
        const ageDiff = Date.now() - dob.getTime();
        const ageDate = new Date(ageDiff);
        const age = Math.abs(ageDate.getUTCFullYear() - 1970);
        return age >= 18;
      },
      { message: 'Candidate must be at least 18 years of age' },
    ),
  isFresher: z.boolean({ required_error: 'Work status must be declared' }),
  gender: z.string().optional(),
});

export type Step1FormData = z.infer<typeof step1Schema>;

export interface Step1BasicDetailsProps {
  initialData: Partial<Step1FormData>;
  onSave: (data: Step1FormData) => Promise<void>;
  onBack?: () => void;
  isLoading: boolean;
  serverFieldErrors?: Record<string, string>;
  stepper?: React.ReactNode;
}

export const Step1BasicDetails: React.FC<Step1BasicDetailsProps> = ({
  initialData,
  onSave,
  onBack,
  isLoading,
  serverFieldErrors = {},
  stepper,
}) => {
  const [citySearch, setCitySearch] = useState(initialData.location || '');
  const [showCityDropdown, setShowCityDropdown] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    watch,
    formState: { errors },
  } = useForm<Step1FormData>({
    resolver: zodResolver(step1Schema),
    defaultValues: {
      fullName: initialData.fullName || '',
      email: initialData.email || '',
      phone: initialData.phone ? initialData.phone.replace(/^\+91/, '').trim() : '',
      phoneCountryCode: initialData.phoneCountryCode || '+91',
      location: initialData.location || '',
      dateOfBirth: initialData.dateOfBirth ? initialData.dateOfBirth.slice(0, 10) : '',
      isFresher: initialData.isFresher !== undefined ? initialData.isFresher : true,
      gender: initialData.gender || '',
    },
  });

  const selectedLocation = watch('location');

  const filteredCities = INDIAN_CITIES.filter((c) =>
    c.toLowerCase().includes(citySearch.toLowerCase()),
  );

  const onSubmit = async (data: Step1FormData) => {
    await onSave(data);
  };

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
    }
  };

  const fullNameError = errors.fullName?.message || serverFieldErrors.fullName;
  const phoneError = errors.phone?.message || serverFieldErrors.phone;
  const locationError = errors.location?.message || serverFieldErrors.location;
  const dobError = errors.dateOfBirth?.message || serverFieldErrors.dateOfBirth;

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-10 items-start w-full">
      {/* Left Column: Information Section */}
      <div className={`md:col-span-4 lg:col-span-4 pt-1 sm:pt-2 ${stepper ? 'md:pt-16' : ''}`}>
        <div className="flex items-center gap-2 mb-2.5 sm:mb-3">
          <span className="w-5 h-[3px] bg-[#FF5A0A] rounded-full inline-block" />
          <span className="text-xs font-semibold tracking-wider text-[#647A9B] uppercase">
            STEP 1 OF 5
          </span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#101A33] leading-[1.1]">
          Basic<br />
          <span className="text-[#FF5A0A]">Details</span>
        </h1>

        <div className="w-6 h-[3.5px] bg-[#FF5A0A] rounded-full mt-3 mb-3.5 sm:mb-4" />

        <p className="text-sm text-[#647A9B] leading-relaxed max-w-[280px]">
          Tell us about yourself so hiring teams know who you are and where you are located.
        </p>
      </div>

      {/* Right Column: Stepper + Form Card */}
      <div className="md:col-span-8 lg:col-span-8">
        {stepper && <div className="mb-4 sm:mb-6">{stepper}</div>}
        <div className="bg-white rounded-2xl border border-[#DFE7F2] p-5 sm:p-7 lg:p-8 shadow-[0_4px_24px_rgba(16,26,51,0.04)]">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 sm:space-y-5" noValidate>
            {/* Full Name (Single Input) */}
            <div className="space-y-1.5">
              <label
                htmlFor="step1-fullName"
                className="text-sm font-semibold text-[#101A33] block"
              >
                Full Name <span className="text-[#101A33]">*</span>
              </label>
              <div className="relative">
                <input
                  id="step1-fullName"
                  {...register('fullName')}
                  placeholder="e.g. Aman Verma"
                  className={`w-full h-11 pl-10 pr-3.5 rounded-lg border text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                    fullNameError
                      ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                      : 'border-[#DFE7F2] bg-white'
                  }`}
                  aria-invalid={Boolean(fullNameError)}
                  aria-describedby={fullNameError ? 'fullName-error' : undefined}
                />
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              {fullNameError && (
                <p id="fullName-error" role="alert" className="text-xs text-red-600 font-medium mt-1">
                  {fullNameError}
                </p>
              )}
            </div>

            {/* Email Address & Mobile Number (Side-by-side on desktop) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Email Address (Read-only) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="step1-email"
                  className="text-sm font-semibold text-[#101A33] block"
                >
                  Email Address
                </label>
                <div className="relative">
                  <input
                    id="step1-email"
                    {...register('email')}
                    readOnly
                    disabled
                    className="w-full h-11 pl-10 pr-3.5 rounded-lg border border-[#DFE7F2] bg-[#F8FAFC] text-sm text-[#101A33] cursor-not-allowed select-none"
                  />
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                <span className="text-xs text-[#647A9B] block">
                  Associated with your login credentials
                </span>
              </div>

              {/* Mobile Number with Country Code */}
              <div className="space-y-1.5">
                <label
                  htmlFor="step1-phone"
                  className="text-sm font-semibold text-[#101A33] block"
                >
                  Mobile Number <span className="text-[#101A33]">*</span>
                </label>
                <div className="flex gap-2.5">
                  <div className="relative w-[100px] shrink-0">
                    <select
                      {...register('phoneCountryCode')}
                      className="w-full h-11 pl-3 pr-7 text-sm font-medium bg-white border border-[#DFE7F2] rounded-lg text-[#101A33] focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] appearance-none cursor-pointer transition-colors"
                      aria-label="Country Code"
                    >
                      <option value="+91">+91 (In)</option>
                      <option value="+1">+1 (US)</option>
                      <option value="+44">+44 (UK)</option>
                      <option value="+971">+971 (AE)</option>
                      <option value="+65">+65 (SG)</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  <div className="relative flex-1">
                    <input
                      id="step1-phone"
                      type="tel"
                      maxLength={10}
                      {...register('phone')}
                      placeholder="9876543210"
                      className={`w-full h-11 pl-10 pr-3.5 rounded-lg border text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                        phoneError
                          ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                          : 'border-[#DFE7F2] bg-white'
                      }`}
                      aria-invalid={Boolean(phoneError)}
                      aria-describedby={phoneError ? 'phone-error' : undefined}
                    />
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
                {phoneError && (
                  <p id="phone-error" role="alert" className="text-xs text-red-600 font-medium mt-1">
                    {phoneError}
                  </p>
                )}
              </div>
            </div>

            {/* Current City Autocomplete */}
            <div className="space-y-1.5 relative">
              <label
                htmlFor="step1-city"
                className="text-sm font-semibold text-[#101A33] block"
              >
                Current City <span className="text-[#101A33]">*</span>
              </label>
              <div className="relative">
                <input
                  id="step1-city"
                  type="text"
                  value={citySearch}
                  onChange={(e) => {
                    setCitySearch(e.target.value);
                    setShowCityDropdown(true);
                    setValue('location', e.target.value, { shouldValidate: true });
                  }}
                  onFocus={() => setShowCityDropdown(true)}
                  placeholder="Search Indian city (e.g. Bengaluru, Mumbai, Pune)"
                  className={`w-full h-11 pl-10 pr-3.5 rounded-lg border text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                    locationError
                      ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                      : 'border-[#DFE7F2] bg-white'
                  }`}
                  aria-invalid={Boolean(locationError)}
                  aria-describedby={locationError ? 'location-error' : undefined}
                />
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input type="hidden" {...register('location')} />
              </div>

              {locationError && (
                <p id="location-error" role="alert" className="text-xs text-red-600 font-medium mt-1">
                  {locationError}
                </p>
              )}

              {/* Autocomplete Dropdown */}
              {showCityDropdown && (
                <div
                  className="absolute z-30 left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white border border-[#DFE7F2] rounded-xl shadow-lg"
                  onBlur={() => setTimeout(() => setShowCityDropdown(false), 200)}
                >
                  {filteredCities.length > 0 ? (
                    filteredCities.map((city) => (
                      <button
                        key={city}
                        type="button"
                        onClick={() => {
                          setCitySearch(city);
                          setValue('location', city, { shouldValidate: true });
                          setShowCityDropdown(false);
                        }}
                        className={`w-full text-left px-4 py-2.5 text-sm hover:bg-[#FFF4EB] hover:text-[#FF5A0A] transition-colors flex items-center justify-between ${
                          selectedLocation === city
                            ? 'bg-[#FFF4EB] font-semibold text-[#FF5A0A]'
                            : 'text-[#101A33]'
                        }`}
                      >
                        <span>{city}</span>
                        <span className="text-[11px] text-[#647A9B]">India</span>
                      </button>
                    ))
                  ) : (
                    <div className="p-3 text-xs text-[#647A9B] text-center">
                      No matching Indian cities found.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Date of Birth & Gender (Side-by-side on desktop) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Date of Birth (Optional with 18+ check) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="step1-dob"
                  className="text-sm font-semibold text-[#101A33] block"
                >
                  Date of Birth (Optional)
                </label>
                <div className="relative">
                  <input
                    id="step1-dob"
                    type="date"
                    {...register('dateOfBirth')}
                    className={`w-full h-11 pl-10 pr-10 rounded-lg border text-sm text-[#101A33] focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                      dobError
                        ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                        : 'border-[#DFE7F2] bg-white'
                    }`}
                    aria-invalid={Boolean(dobError)}
                    aria-describedby={dobError ? 'dob-error' : undefined}
                  />
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Calendar className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                {dobError ? (
                  <p id="dob-error" role="alert" className="text-xs text-red-600 font-medium mt-1">
                    {dobError}
                  </p>
                ) : (
                  <span className="text-xs text-[#647A9B] block">
                    You must be at least 18 years old
                  </span>
                )}
              </div>

              {/* Gender (Optional) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="step1-gender"
                  className="text-sm font-semibold text-[#101A33] block"
                >
                  Gender (Optional)
                </label>
                <div className="relative">
                  <select
                    id="step1-gender"
                    {...register('gender')}
                    className="w-full h-11 px-3.5 pr-10 text-sm bg-white border border-[#DFE7F2] rounded-lg text-[#101A33] focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] appearance-none cursor-pointer transition-colors"
                  >
                    <option value="">Select gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Non-binary">Non-binary</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Work Status Toggle: Fresher vs Experienced */}
            <div className="space-y-2 pt-1">
              <label className="text-sm font-semibold text-[#101A33] block">
                Work Status <span className="text-[#101A33]">*</span>
              </label>
              <Controller
                name="isFresher"
                control={control}
                render={({ field }) => (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Option: I am a Fresher */}
                    <button
                      type="button"
                      onClick={() => field.onChange(true)}
                      className={`p-4 rounded-xl text-left transition-all flex items-start gap-3.5 cursor-pointer ${
                        field.value === true
                          ? 'border-[1.5px] border-[#FF5A0A] bg-[#FFF9F5] shadow-xs'
                          : 'border border-[#DFE7F2] bg-white hover:border-slate-300'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full mt-0.5 shrink-0 flex items-center justify-center transition-all ${
                          field.value === true
                            ? 'border-2 border-[#FF5A0A]'
                            : 'border-2 border-[#DFE7F2]'
                        }`}
                      >
                        {field.value === true && (
                          <div className="w-2.5 h-2.5 rounded-full bg-[#FF5A0A]" />
                        )}
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#101A33]">
                          I am a Fresher
                        </div>
                        <div className="text-xs text-[#647A9B] mt-0.5 leading-snug">
                          Recent graduate, college student, or looking for entry-level roles
                        </div>
                      </div>
                    </button>

                    {/* Option: I have Experience */}
                    <button
                      type="button"
                      onClick={() => field.onChange(false)}
                      className={`p-4 rounded-xl text-left transition-all flex items-start gap-3.5 cursor-pointer ${
                        field.value === false
                          ? 'border-[1.5px] border-[#FF5A0A] bg-[#FFF9F5] shadow-xs'
                          : 'border border-[#DFE7F2] bg-white hover:border-slate-300'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full mt-0.5 shrink-0 flex items-center justify-center transition-all ${
                          field.value === false
                            ? 'border-2 border-[#FF5A0A]'
                            : 'border-2 border-[#DFE7F2]'
                        }`}
                      >
                        {field.value === false && (
                          <div className="w-2.5 h-2.5 rounded-full bg-[#FF5A0A]" />
                        )}
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#101A33]">
                          I have Experience
                        </div>
                        <div className="text-xs text-[#647A9B] mt-0.5 leading-snug">
                          Have worked or currently working in a corporate or full-time role
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              />
            </div>

            {/* Bottom Actions: Back (left) & Save & Continue (right) */}
            <div className="mt-8 pt-3 flex items-center justify-between">
              <button
                type="button"
                onClick={handleBack}
                className="px-6 py-2.5 rounded-xl border border-[#DFE7F2] bg-white text-sm font-semibold text-[#101A33] hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
              >
                Back
              </button>

              <button
                type="submit"
                disabled={isLoading}
                className="px-6 py-2.5 rounded-xl bg-[#FF5A0A] hover:bg-[#E54F06] active:bg-[#D94500] text-white text-sm font-semibold shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? 'Saving...' : 'Save & Continue →'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

