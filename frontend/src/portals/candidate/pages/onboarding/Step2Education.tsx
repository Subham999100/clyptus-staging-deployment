// ============================================================
// Clyptus Job Portal - Candidate Portal
// Step 2: Education Background Form (Pixel-Perfect Matching Reference)
// Two-column responsive layout, Clyptus brand tokens, custom styled inputs
// Qualification pills, degree & institution datalists, start/end year validation
// ============================================================

import React from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import {
  POPULAR_DEGREES,
  POPULAR_INSTITUTIONS,
} from '../../lib/constants';
import { GraduationCap, Building2, Calendar, Award, Plus, Trash2 } from 'lucide-react';

export interface EducationEntry {
  qualification?: string;
  degree: string;
  fieldOfStudy?: string;
  institution: string;
  startYear: number;
  endYear: number;
  grade?: string;
}

export interface Step2FormData {
  highestQualification?: string;
  education: EducationEntry[];
}

export interface Step2EducationProps {
  initialData: Partial<Step2FormData>;
  onSave: (data: Step2FormData) => Promise<void>;
  onBack: () => void;
  isLoading: boolean;
  stepper?: React.ReactNode;
}

export const Step2Education: React.FC<Step2EducationProps> = ({
  initialData,
  onSave,
  onBack,
  isLoading,
  stepper,
}) => {
  const currentYear = new Date().getFullYear();

  const defaultEducationList: EducationEntry[] =
    initialData.education && initialData.education.length > 0
      ? initialData.education
      : [
          {
            qualification: 'Graduate',
            degree: 'Bachelor of Technology (B.Tech)',
            fieldOfStudy: 'Computer Science',
            institution: '',
            startYear: currentYear - 4,
            endYear: currentYear,
            grade: '',
          },
        ];

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<Step2FormData>({
    defaultValues: {
      highestQualification: initialData.highestQualification || 'Graduate',
      education: defaultEducationList,
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'education',
  });

  const selectedHighest = watch('highestQualification') || 'Graduate';

  const onSubmit = async (data: Step2FormData) => {
    // Validate that all end years are >= start years
    for (const edu of data.education) {
      if (edu.startYear && edu.endYear && Number(edu.endYear) < Number(edu.startYear)) {
        return;
      }
    }
    await onSave(data);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-10 items-start w-full">
      {/* Left Column: Information Section */}
      <div className={`md:col-span-4 lg:col-span-4 pt-1 sm:pt-2 ${stepper ? 'md:pt-16' : ''}`}>
        <div className="flex items-center gap-2 mb-2.5 sm:mb-3">
          <span className="w-5 h-[3px] bg-[#FF5A0A] rounded-full inline-block" />
          <span className="text-xs font-semibold tracking-wider text-[#647A9B] uppercase">
            STEP 2 OF 5
          </span>
        </div>

        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#101A33] leading-[1.1]">
          Education<br />
          <span className="text-[#FF5A0A]">Background</span>
        </h1>

        <div className="w-6 h-[3.5px] bg-[#FF5A0A] rounded-full mt-3 mb-3.5 sm:mb-4" />

        <p className="text-sm text-[#647A9B] leading-relaxed max-w-[280px]">
          Add your academic qualifications. Indian recruiters look for complete degree and college details.
        </p>
      </div>

      {/* Right Column: Stepper + Form Card */}
      <div className="md:col-span-8 lg:col-span-8">
        {stepper && <div className="mb-4 sm:mb-6">{stepper}</div>}

        <div className="bg-white rounded-2xl border border-[#DFE7F2] p-5 sm:p-7 lg:p-8 shadow-[0_4px_24px_rgba(16,26,51,0.04)]">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
            {/* Highest Qualification Text */}
            <div>
              <h3 className="text-sm font-semibold text-[#101A33]">
                Highest Qualification <span className="text-[#101A33]">*</span>
              </h3>
            </div>

            {/* Education Entries List */}
            <div className="space-y-5">
              {fields.map((field, index) => {
                const startYearValue = watch(`education.${index}.startYear`);
                const endYearValue = watch(`education.${index}.endYear`);
                const hasYearError =
                  startYearValue &&
                  endYearValue &&
                  Number(endYearValue) < Number(startYearValue);

                const degreeError = errors.education?.[index]?.degree?.message;
                const institutionError = errors.education?.[index]?.institution?.message;
                const startYearError = errors.education?.[index]?.startYear?.message;
                const endYearError =
                  errors.education?.[index]?.endYear?.message ||
                  (hasYearError ? 'End year cannot be earlier than start year' : undefined);

                return (
                  <div
                    key={field.id}
                    className="p-4 sm:p-5 bg-white border border-[#DFE7F2] rounded-xl shadow-2xs space-y-4"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#FF5A0A] flex items-center gap-1.5">
                        <GraduationCap className="w-4 h-4 text-[#FF5A0A]" />
                        EDUCATION RECORD #{index + 1}
                      </span>

                      {fields.length > 1 && (
                        <button
                          type="button"
                          onClick={() => remove(index)}
                          className="text-xs text-red-600 hover:text-red-700 font-medium flex items-center gap-1 p-1 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          aria-label={`Remove education record ${index + 1}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Degree / Course */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor={`degree-${index}`}
                          className="text-sm font-semibold text-[#101A33] block"
                        >
                          Degree / Course <span className="text-[#101A33]">*</span>
                        </label>
                        <div className="relative">
                          <input
                            id={`degree-${index}`}
                            list={`degree-suggestions-${index}`}
                            {...register(`education.${index}.degree`, {
                              required: 'Degree name is required',
                              minLength: { value: 2, message: 'Degree must be at least 2 characters' },
                            })}
                            placeholder="Bachelor of Technology (B.Tech)"
                            className={`w-full h-11 px-3.5 rounded-lg border text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                              degreeError
                                ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                                : 'border-[#DFE7F2] bg-white'
                            }`}
                            aria-invalid={Boolean(degreeError)}
                            aria-describedby={degreeError ? `degree-error-${index}` : undefined}
                          />
                          <datalist id={`degree-suggestions-${index}`}>
                            {(POPULAR_DEGREES[selectedHighest] || POPULAR_DEGREES.Graduate).map((deg) => (
                              <option key={deg} value={deg} />
                            ))}
                          </datalist>
                        </div>
                        {degreeError && (
                          <p id={`degree-error-${index}`} role="alert" className="text-xs text-red-600 font-medium mt-1">
                            {degreeError}
                          </p>
                        )}
                      </div>

                      {/* Specialization */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor={`fieldOfStudy-${index}`}
                          className="text-sm font-semibold text-[#101A33] block"
                        >
                          Specialization
                        </label>
                        <input
                          id={`fieldOfStudy-${index}`}
                          {...register(`education.${index}.fieldOfStudy`)}
                          placeholder="Computer Science"
                          className="w-full h-11 px-3.5 rounded-lg border border-[#DFE7F2] bg-white text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors"
                        />
                      </div>

                      {/* College / University (Full width) */}
                      <div className="sm:col-span-2 space-y-1.5">
                        <label
                          htmlFor={`institution-${index}`}
                          className="text-sm font-semibold text-[#101A33] block"
                        >
                          College / University <span className="text-[#101A33]">*</span>
                        </label>
                        <div className="relative">
                          <input
                            id={`institution-${index}`}
                            list={`institution-suggestions-${index}`}
                            {...register(`education.${index}.institution`, {
                              required: 'College or institution name is required',
                              minLength: { value: 3, message: 'Institution must be at least 3 characters' },
                            })}
                            placeholder="Search your college or university"
                            className={`w-full h-11 pl-10 pr-3.5 rounded-lg border text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                              institutionError
                                ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                                : 'border-[#DFE7F2] bg-white'
                            }`}
                            aria-invalid={Boolean(institutionError)}
                            aria-describedby={institutionError ? `institution-error-${index}` : undefined}
                          />
                          <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <datalist id={`institution-suggestions-${index}`}>
                            {POPULAR_INSTITUTIONS.map((inst) => (
                              <option key={inst} value={inst} />
                            ))}
                          </datalist>
                        </div>
                        {institutionError && (
                          <p id={`institution-error-${index}`} role="alert" className="text-xs text-red-600 font-medium mt-1">
                            {institutionError}
                          </p>
                        )}
                      </div>

                      {/* Start Year */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor={`startYear-${index}`}
                          className="text-sm font-semibold text-[#101A33] block"
                        >
                          Start Year <span className="text-[#101A33]">*</span>
                        </label>
                        <div className="relative">
                          <input
                            id={`startYear-${index}`}
                            type="number"
                            min={1980}
                            max={currentYear + 5}
                            {...register(`education.${index}.startYear`, {
                              required: 'Start year is required',
                              valueAsNumber: true,
                              min: { value: 1980, message: 'Year must be 1980 or later' },
                              max: { value: currentYear + 5, message: 'Invalid start year' },
                            })}
                            placeholder="2022"
                            className={`w-full h-11 pl-10 pr-3.5 rounded-lg border text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                              startYearError
                                ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                                : 'border-[#DFE7F2] bg-white'
                            }`}
                            aria-invalid={Boolean(startYearError)}
                            aria-describedby={startYearError ? `startYear-error-${index}` : undefined}
                          />
                          <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                        {startYearError && (
                          <p id={`startYear-error-${index}`} role="alert" className="text-xs text-red-600 font-medium mt-1">
                            {startYearError}
                          </p>
                        )}
                      </div>

                      {/* End / Expected Year */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor={`endYear-${index}`}
                          className="text-sm font-semibold text-[#101A33] block"
                        >
                          End / Expected Year <span className="text-[#101A33]">*</span>
                        </label>
                        <div className="relative">
                          <input
                            id={`endYear-${index}`}
                            type="number"
                            min={1980}
                            max={currentYear + 10}
                            {...register(`education.${index}.endYear`, {
                              required: 'End year is required',
                              valueAsNumber: true,
                              validate: (end) => {
                                const start = watch(`education.${index}.startYear`);
                                return !start || end >= start || 'End year must be greater than or equal to start year';
                              },
                            })}
                            placeholder="2026"
                            className={`w-full h-11 pl-10 pr-3.5 rounded-lg border text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors ${
                              endYearError
                                ? 'border-red-500 focus:ring-red-500 bg-red-50/20'
                                : 'border-[#DFE7F2] bg-white'
                            }`}
                            aria-invalid={Boolean(endYearError)}
                            aria-describedby={endYearError ? `endYear-error-${index}` : undefined}
                          />
                          <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                        {endYearError && (
                          <p id={`endYear-error-${index}`} role="alert" className="text-xs text-red-600 font-medium mt-1">
                            {endYearError}
                          </p>
                        )}
                      </div>

                      {/* Grading (CGPA or Percentage) */}
                      <div className="sm:col-span-2 space-y-1.5">
                        <label
                          htmlFor={`grade-${index}`}
                          className="text-sm font-semibold text-[#101A33] block"
                        >
                          Grading (CGPA or Percentage)
                        </label>
                        <div className="relative">
                          <input
                            id={`grade-${index}`}
                            {...register(`education.${index}.grade`)}
                            placeholder="e.g. 8.5 CGPA or 85%"
                            className="w-full h-11 pl-10 pr-3.5 rounded-lg border border-[#DFE7F2] bg-white text-sm text-[#101A33] placeholder-slate-400 focus:outline-none focus:border-[#FF5A0A] focus:ring-1 focus:ring-[#FF5A0A] transition-colors"
                          />
                          <Award className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Another Education Degree Button */}
            <div>
              <button
                type="button"
                onClick={() =>
                  append({
                    degree: '',
                    fieldOfStudy: '',
                    institution: '',
                    startYear: currentYear - 4,
                    endYear: currentYear,
                    grade: '',
                  })
                }
                className="w-full py-3 bg-white border border-[#DFE7F2] hover:border-[#FF5A0A] hover:text-[#FF5A0A] rounded-xl text-xs sm:text-sm font-semibold text-[#101A33] transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
              >
                <Plus className="w-4 h-4 text-slate-500" />
                <span>Add Another Education Degree</span>
              </button>
            </div>

            {/* Bottom Actions */}
            <div className="pt-5 flex items-center justify-between border-t border-slate-100">
              <button
                type="button"
                onClick={onBack}
                disabled={isLoading}
                className="h-10 px-6 rounded-lg border border-[#DFE7F2] text-[#101A33] hover:bg-slate-50 text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                Back
              </button>

              <button
                type="submit"
                disabled={isLoading}
                className="h-10 px-6 bg-[#FF5A0A] hover:bg-[#E54F06] active:bg-[#D94500] text-white text-sm font-semibold rounded-lg shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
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
