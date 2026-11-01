// ============================================================
// Clyptus Job Portal - Candidate Portal
// Step 3: Professional Details Form (Pixel-Perfect Matching Reference Image)
// Left column: Info section
// Right column: Main white card containing:
//   - Resume Headline * (full-width)
//   - Key Skills (Min 3, Max 30) * (input + Add, empty state text, Quick Add pills)
//   - Sub-card: CURRENT / LAST EMPLOYMENT (only when !isFresher)
//   - Sub-card: PREFERENCES & COMPENSATION
//   - Bottom action buttons: Back & Save & Continue →
// ============================================================

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  SKILLS_TAXONOMY,
  INDIAN_CITIES,
  NOTICE_PERIODS,
  JOB_TYPES,
  WORK_MODES,
} from '../../lib/constants';
import {
  X,
  Plus,
  Briefcase,
  MapPin,
  ChevronDown,
  BarChart3,
} from 'lucide-react';

export interface Step3FormData {
  headline: string;
  skills: string[];
  currentJobTitle?: string;
  currentCompany?: string;
  experienceYears?: number;
  experienceMonths?: number;
  currentSalary?: number;
  expectedSalary?: number;
  noticePeriod?: string;
  projects?: Array<{ title: string; description?: string }>;
  preferredLocations: string[];
  preferredJobTypes: string[];
  preferredWorkModes: string[];
  gender?: string;
}

export interface Step3ProfessionalDetailsProps {
  initialData: Partial<Step3FormData>;
  isFresher: boolean;
  userFullName?: string;
  userDegree?: string;
  onSave: (data: Step3FormData) => Promise<void>;
  onBack: () => void;
  isLoading: boolean;
  stepper?: React.ReactNode;
}

export const Step3ProfessionalDetails: React.FC<Step3ProfessionalDetailsProps> = ({
  initialData,
  isFresher,
  userFullName,
  userDegree,
  onSave,
  onBack,
  isLoading,
  stepper,
}) => {
  const [skillInput, setSkillInput] = useState('');
  const [locationInput, setLocationInput] = useState('');

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<Step3FormData>({
    defaultValues: {
      headline: initialData.headline || '',
      skills: initialData.skills && initialData.skills.length > 0 ? initialData.skills : [],
      currentJobTitle: initialData.currentJobTitle || '',
      currentCompany: initialData.currentCompany || '',
      experienceYears:
        initialData.experienceYears != null ? initialData.experienceYears : isFresher ? 0 : 2,
      experienceMonths: initialData.experienceMonths || 0,
      currentSalary: initialData.currentSalary || undefined,
      expectedSalary: initialData.expectedSalary || (isFresher ? 600000 : 1200000),
      noticePeriod: initialData.noticePeriod || '30 Days (1 Month)',
      projects: initialData.projects || [{ title: '', description: '' }],
      preferredLocations:
        initialData.preferredLocations && initialData.preferredLocations.length > 0
          ? initialData.preferredLocations
          : [],
      preferredJobTypes:
        initialData.preferredJobTypes && initialData.preferredJobTypes.length > 0
          ? initialData.preferredJobTypes
          : ['Full-time'],
      preferredWorkModes:
        initialData.preferredWorkModes && initialData.preferredWorkModes.length > 0
          ? initialData.preferredWorkModes
          : ['Remote'],
      gender: initialData.gender || '',
    },
  });

  const selectedSkills = watch('skills') || [];
  const selectedLocations = watch('preferredLocations') || [];
  const selectedJobTypes = watch('preferredJobTypes') || [];
  const selectedWorkModes = watch('preferredWorkModes') || [];

  // Skill chip handlers
  const handleAddSkill = (skill: string) => {
    const trimmed = skill.trim();
    if (!trimmed) return;
    const exists = selectedSkills.some((s) => s.toLowerCase() === trimmed.toLowerCase());
    if (!exists && selectedSkills.length < 30) {
      const updated = [...selectedSkills, trimmed];
      setValue('skills', updated, { shouldValidate: true });
      setSkillInput('');
    }
  };

  const handleRemoveSkill = (skillToRemove: string) => {
    const updated = selectedSkills.filter((s) => s !== skillToRemove);
    setValue('skills', updated, { shouldValidate: true });
  };

  // Location chip handlers
  const handleAddLocation = (loc: string) => {
    const trimmed = loc.trim();
    if (!trimmed) return;
    const exists = selectedLocations.some((l) => l.toLowerCase() === trimmed.toLowerCase());
    if (!exists && selectedLocations.length < 10) {
      const updated = [...selectedLocations, trimmed];
      setValue('preferredLocations', updated, { shouldValidate: true });
      setLocationInput('');
    }
  };

  const handleRemoveLocation = (locToRemove: string) => {
    const updated = selectedLocations.filter((l) => l !== locToRemove);
    setValue('preferredLocations', updated, { shouldValidate: true });
  };

  const onSubmit = async (data: Step3FormData) => {
    const payload: Step3FormData = {
      ...data,
      currentJobTitle: !isFresher ? data.currentJobTitle : undefined,
      currentCompany: !isFresher ? data.currentCompany : undefined,
      experienceYears: !isFresher ? data.experienceYears : 0,
      experienceMonths: !isFresher ? data.experienceMonths : 0,
      currentSalary: !isFresher ? data.currentSalary : undefined,
      noticePeriod: !isFresher ? data.noticePeriod : undefined,
    };
    await onSave(payload);
  };

  const quickAddSkills = [
    'TypeScript',
    'React',
    'Node.js',
    'PostgreSQL',
    'Docker',
    'Python',
    'AWS',
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-10 items-start w-full">
      {/* Left Column: Information Section */}
      <div className={`md:col-span-3 lg:col-span-3 pt-1 sm:pt-2 ${stepper ? 'md:pt-16' : ''}`}>
        <div className="flex items-center gap-2 mb-2.5 sm:mb-3">
          <span className="w-5 h-[3px] bg-[#FF5A0A] rounded-full inline-block" />
          <span className="text-xs font-semibold tracking-wider text-[#647A9B] uppercase">
            STEP 3 OF 5
          </span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#101A33] leading-[1.1]">
          Professional<br />
          <span className="text-[#FF5A0A]">Details</span>
        </h1>

        <div className="w-6 h-[3.5px] bg-[#FF5A0A] rounded-full mt-3 mb-3.5 sm:mb-4" />

        <p className="text-sm text-[#647A9B] leading-relaxed max-w-[280px]">
          Highlight your expertise and career preferences to match top hiring managers.
        </p>
      </div>

      {/* Right Column: Stepper + Form Card */}
      <div className="md:col-span-9 lg:col-span-9">
        {stepper && <div className="mb-4 sm:mb-6">{stepper}</div>}

        <div className="bg-white rounded-2xl border border-[#DFE7F2] p-5 sm:p-7 lg:p-8 shadow-[0_4px_24px_rgba(16,26,51,0.04)]">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
            {/* Top Field 1: Resume Headline */}
            <div className="space-y-1.5">
              <label
                htmlFor="step3-headline"
                className="text-sm font-semibold text-[#101A33] block"
              >
                Resume Headline <span className="text-[#101A33]">*</span>
              </label>
              <input
                id="step3-headline"
                {...register('headline', {
                  required: 'Resume headline is required',
                  minLength: { value: 10, message: 'Headline must be at least 10 characters' },
                })}
                placeholder="e.g. Senior Full Stack Engineer with 4+ Years Experience in React & Node.js"
                className={`w-full h-11 px-3.5 rounded-lg border text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                  errors.headline
                    ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                    : 'border-[#DFE7F2] bg-white'
                }`}
                aria-invalid={Boolean(errors.headline)}
                aria-describedby={errors.headline ? 'headline-error' : undefined}
              />
              {errors.headline?.message && (
                <p id="headline-error" role="alert" className="text-xs text-red-600 font-medium mt-1">
                  {errors.headline.message}
                </p>
              )}
            </div>

            {/* Top Field 2: Key Skills */}
            <div className="space-y-1.5">
              <label
                htmlFor="step3-skills-input"
                className="text-sm font-semibold text-[#101A33] block"
              >
                Key Skills (Min 3, Max 30) <span className="text-[#101A33]">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  id="step3-skills-input"
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSkill(skillInput);
                    }
                  }}
                  list="step3-skills-taxonomy"
                  placeholder="Type skill (e.g. React, TypeScript, Docker) and press Enter"
                  className="flex-1 h-11 px-3.5 rounded-lg border border-[#DFE7F2] bg-white text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors"
                />
                <datalist id="step3-skills-taxonomy">
                  {SKILLS_TAXONOMY.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
                <button
                  type="button"
                  onClick={() => handleAddSkill(skillInput)}
                  className="h-11 px-5 rounded-lg border border-[#DFE7F2] bg-white hover:bg-slate-50 text-sm font-semibold text-[#101A33] transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                  aria-label="Add Skill"
                >
                  <Plus className="w-4 h-4 text-[#101A33]" />
                  <span>Add</span>
                </button>
              </div>

              {/* Selected Skill Chips or Placeholder */}
              {selectedSkills.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedSkills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-[#DFE7F2] text-xs font-semibold text-[#101A33] shadow-2xs"
                    >
                      <span>{skill}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSkill(skill)}
                        className="text-slate-400 hover:text-red-600 transition-colors ml-0.5 cursor-pointer"
                        aria-label={`Remove ${skill}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#8A9BB3] italic pt-0.5">
                  No skills added yet. Add at least 3 skills to proceed.
                </p>
              )}
              {errors.skills?.message && (
                <p role="alert" className="text-xs text-red-600 font-medium">
                  {errors.skills.message}
                </p>
              )}

              {/* Quick-add skills pills */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
                <span className="text-xs text-[#647A9B] font-medium mr-1">Quick Add:</span>
                {quickAddSkills
                  .filter((s) => !selectedSkills.includes(s))
                  .map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => handleAddSkill(s)}
                      className="text-xs px-2.5 py-1 rounded-full bg-[#F1F5F9] hover:bg-[#FFF4EB] hover:text-[#FF5A0A] text-[#475569] font-medium transition-colors cursor-pointer"
                    >
                      + {s}
                    </button>
                  ))}
              </div>
            </div>

            {/* Nested Sub-Card: CURRENT / LAST EMPLOYMENT (Rendered only when experienced) */}
            {!isFresher && (
              <div className="rounded-2xl border border-[#DFE7F2] bg-[#FAFBFD]/60 p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#101A33]">
                  <Briefcase className="w-4 h-4 text-[#FF5A0A]" />
                  <span>CURRENT / LAST EMPLOYMENT</span>
                </div>

                {/* Row 1: Job Title & Company Name */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Job Title */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="step3-jobTitle"
                      className="text-sm font-semibold text-[#101A33] block"
                    >
                      Job Title <span className="text-[#101A33]">*</span>
                    </label>
                    <input
                      id="step3-jobTitle"
                      {...register('currentJobTitle', {
                        required: !isFresher ? 'Job title is required' : false,
                      })}
                      placeholder="e.g. Full Stack Developer"
                      className={`w-full h-11 px-3.5 rounded-lg border text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                        errors.currentJobTitle
                          ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                          : 'border-[#DFE7F2] bg-white'
                      }`}
                      aria-invalid={Boolean(errors.currentJobTitle)}
                      aria-describedby={errors.currentJobTitle ? 'jobTitle-error' : undefined}
                    />
                    {errors.currentJobTitle?.message && (
                      <p id="jobTitle-error" role="alert" className="text-xs text-red-600 font-medium mt-1">
                        {errors.currentJobTitle.message}
                      </p>
                    )}
                  </div>

                  {/* Company Name */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="step3-company"
                      className="text-sm font-semibold text-[#101A33] block"
                    >
                      Company Name <span className="text-[#101A33]">*</span>
                    </label>
                    <input
                      id="step3-company"
                      {...register('currentCompany', {
                        required: !isFresher ? 'Company name is required' : false,
                      })}
                      placeholder="e.g. Infosys, Swiggy, TCS"
                      className={`w-full h-11 px-3.5 rounded-lg border text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                        errors.currentCompany
                          ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                          : 'border-[#DFE7F2] bg-white'
                      }`}
                      aria-invalid={Boolean(errors.currentCompany)}
                      aria-describedby={errors.currentCompany ? 'company-error' : undefined}
                    />
                    {errors.currentCompany?.message && (
                      <p id="company-error" role="alert" className="text-xs text-red-600 font-medium mt-1">
                        {errors.currentCompany.message}
                      </p>
                    )}
                  </div>
                </div>

                {/* Row 2: Total Experience & Notice Period */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Total Experience */}
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-[#101A33] block">
                      Total Experience <span className="text-[#101A33]">*</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="relative">
                        <select
                          {...register('experienceYears', { valueAsNumber: true })}
                          aria-label="Experience Years"
                          className="w-full h-11 pl-3.5 pr-8 text-sm font-medium bg-white border border-[#DFE7F2] rounded-lg text-[#101A33] focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] appearance-none cursor-pointer"
                        >
                          {[...Array(25)].map((_, i) => (
                            <option key={i} value={i}>
                              {i} {i === 1 ? 'Year' : 'Years'}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>

                      <div className="relative">
                        <select
                          {...register('experienceMonths', { valueAsNumber: true })}
                          aria-label="Experience Months"
                          className="w-full h-11 pl-3.5 pr-8 text-sm font-medium bg-white border border-[#DFE7F2] rounded-lg text-[#101A33] focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] appearance-none cursor-pointer"
                        >
                          {[...Array(12)].map((_, i) => (
                            <option key={i} value={i}>
                              {i} {i === 1 ? 'Month' : 'Months'}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>
                  </div>

                  {/* Notice Period */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="step3-noticePeriod"
                      className="text-sm font-semibold text-[#101A33] block"
                    >
                      Notice Period <span className="text-[#101A33]">*</span>
                    </label>
                    <div className="relative">
                      <select
                        id="step3-noticePeriod"
                        {...register('noticePeriod')}
                        className="w-full h-11 pl-3.5 pr-8 text-sm font-medium bg-white border border-[#DFE7F2] rounded-lg text-[#101A33] focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] appearance-none cursor-pointer"
                      >
                        {NOTICE_PERIODS.map((np) => (
                          <option key={np} value={np}>
                            {np}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Row 3: Current CTC (Annual INR) */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="step3-currentSalary"
                    className="text-sm font-semibold text-[#101A33] block"
                  >
                    Current CTC (Annual INR)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 font-normal pointer-events-none select-none">
                      ₹
                    </span>
                    <input
                      id="step3-currentSalary"
                      type="number"
                      min={0}
                      step={25000}
                      {...register('currentSalary', { valueAsNumber: true })}
                      placeholder="e.g. 600000"
                      className="w-full h-11 pl-9 pr-3.5 rounded-lg border border-[#DFE7F2] bg-white text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Nested Sub-Card: PREFERENCES & COMPENSATION */}
            <div className="rounded-2xl border border-[#DFE7F2] bg-[#FAFBFD]/60 p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#101A33]">
                <BarChart3 className="w-4 h-4 text-[#FF5A0A]" />
                <span>PREFERENCES & COMPENSATION</span>
              </div>

              {/* Row 1: Expected Salary & Preferred Work Locations */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Expected Salary */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="step3-expectedSalary"
                    className="text-sm font-semibold text-[#101A33] block"
                  >
                    Expected Salary (Annual INR) <span className="text-[#101A33]">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 font-normal pointer-events-none select-none">
                      ₹
                    </span>
                    <input
                      id="step3-expectedSalary"
                      type="number"
                      min={50000}
                      step={50000}
                      {...register('expectedSalary', {
                        required: 'Expected salary is required',
                        valueAsNumber: true,
                        min: { value: 50000, message: 'Please enter a valid annual salary' },
                      })}
                      placeholder="1200000"
                      className={`w-full h-11 pl-9 pr-3.5 rounded-lg border text-sm font-medium text-[#101A33] focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                        errors.expectedSalary
                          ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                          : 'border-[#DFE7F2] bg-white'
                      }`}
                      aria-invalid={Boolean(errors.expectedSalary)}
                      aria-describedby={errors.expectedSalary ? 'expectedSalary-error' : undefined}
                    />
                  </div>
                  {errors.expectedSalary?.message && (
                    <p id="expectedSalary-error" role="alert" className="text-xs text-red-600 font-medium mt-1">
                      {errors.expectedSalary.message}
                    </p>
                  )}
                </div>

                {/* Preferred Work Locations (Max 10) */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="step3-locations-input"
                    className="text-sm font-semibold text-[#101A33] block"
                  >
                    Preferred Work Locations (Max 10)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="step3-locations-input"
                      value={locationInput}
                      onChange={(e) => setLocationInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddLocation(locationInput);
                        }
                      }}
                      list="step3-cities-list"
                      placeholder="Add location (e.g. Bengaluru, Hyderabad)"
                      className="flex-1 h-11 px-3.5 rounded-lg border border-[#DFE7F2] bg-white text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors"
                    />
                    <datalist id="step3-cities-list">
                      {INDIAN_CITIES.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                    <button
                      type="button"
                      onClick={() => handleAddLocation(locationInput)}
                      className="h-11 px-5 rounded-lg border border-[#DFE7F2] bg-white hover:bg-slate-50 text-sm font-semibold text-[#101A33] transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                      aria-label="Add Location"
                    >
                      <Plus className="w-4 h-4 text-[#101A33]" />
                      <span>Add</span>
                    </button>
                  </div>

                  {/* Selected Location Chips */}
                  {selectedLocations.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {selectedLocations.map((loc) => (
                        <span
                          key={loc}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-[#DFE7F2] text-xs font-semibold text-[#101A33] shadow-2xs"
                        >
                          <MapPin className="w-3 h-3 text-[#FF5A0A]" />
                          <span>{loc}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveLocation(loc)}
                            className="text-slate-400 hover:text-red-600 transition-colors ml-0.5 cursor-pointer"
                            aria-label={`Remove ${loc}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2: Preferred Job Type & Preferred Work Mode */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                {/* Preferred Job Type */}
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-[#101A33] block">
                    Preferred Job Type
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {JOB_TYPES.map((jt) => {
                      const isSelected = selectedJobTypes.includes(jt);
                      return (
                        <button
                          key={jt}
                          type="button"
                          onClick={() => {
                            const next = isSelected
                              ? selectedJobTypes.filter((t) => t !== jt)
                              : [...selectedJobTypes, jt];
                            setValue('preferredJobTypes', next);
                          }}
                          className={`px-5 py-2 rounded-full text-xs sm:text-sm transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#FF5A0A] text-white font-semibold shadow-xs'
                              : 'bg-white border border-[#DFE7F2] text-[#101A33] hover:border-slate-300 font-medium'
                          }`}
                        >
                          {jt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Preferred Work Mode */}
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-[#101A33] block">
                    Preferred Work Mode
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {WORK_MODES.map((wm) => {
                      const isSelected = selectedWorkModes.includes(wm);
                      return (
                        <button
                          key={wm}
                          type="button"
                          onClick={() => {
                            const next = isSelected
                              ? selectedWorkModes.filter((m) => m !== wm)
                              : [...selectedWorkModes, wm];
                            setValue('preferredWorkModes', next);
                          }}
                          className={`px-5 py-2 rounded-full text-xs sm:text-sm transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#FF5A0A] text-white font-semibold shadow-xs'
                              : 'bg-white border border-[#DFE7F2] text-[#101A33] hover:border-slate-300 font-medium'
                          }`}
                        >
                          {wm}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-2 flex items-center justify-between">
              <button
                type="button"
                onClick={onBack}
                disabled={isLoading}
                className="h-11 px-7 rounded-xl border border-[#DFE7F2] bg-white hover:bg-slate-50 text-sm font-semibold text-[#101A33] transition-colors disabled:opacity-50 cursor-pointer"
              >
                Back
              </button>

              <button
                type="submit"
                disabled={isLoading}
                className="h-11 px-7 bg-[#FF5A0A] hover:bg-[#E54F06] active:bg-[#D94500] text-white text-sm font-semibold rounded-xl shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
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
