// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Personal Details — email (read-only: no change-email endpoint
// yet), phone with country code, and location, plus a privacy note.
// Phone is stored as national digits + phoneCountryCode (same as onboarding).
// ============================================================

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Lock, Mail, MapPin, Phone } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { COUNTRY_CODES, INDIAN_CITIES } from '../../../../lib/constants';
import { formatPhone, parsePhone } from '../../../../lib/format';
import { CandidateFullProfile } from '../../../../lib/types';
import { useProfileSectionUpdate } from '../hooks/useProfileSectionUpdate';
import { SelectField, TextField } from '../shared/FormFields';

const KNOWN_CODES = COUNTRY_CODES.map((c) => c.code);

const personalDetailsSchema = z
  .object({
    phoneCountryCode: z.string().min(1),
    phone: z.string().trim().regex(/^\d*$/, 'Use digits only'),
    location: z.string().trim().min(2, 'Enter your city').max(100, 'City cannot exceed 100 characters'),
  })
  .superRefine((values, ctx) => {
    if (!values.phone) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Phone number is required' });
    } else if (values.phoneCountryCode === '+91' && !/^[6-9]\d{9}$/.test(values.phone)) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Enter a valid 10-digit Indian mobile number' });
    } else if (values.phone.length < 6 || values.phone.length > 15) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Enter a valid phone number (6–15 digits)' });
    }
  });

type PersonalDetailsFormValues = z.infer<typeof personalDetailsSchema>;

export interface PersonalDetailsSectionProps {
  profile: CandidateFullProfile;
}

export const PersonalDetailsSection: React.FC<PersonalDetailsSectionProps> = ({ profile }) => {
  const updateMutation = useProfileSectionUpdate();
  const [isOpen, setIsOpen] = useState(false);
  const phone = parsePhone(profile.phone, profile.phoneCountryCode, KNOWN_CODES);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<PersonalDetailsFormValues>({
    resolver: zodResolver(personalDetailsSchema),
    defaultValues: { phoneCountryCode: phone.code, phone: phone.number, location: profile.location || '' },
  });

  const handleOpen = () => {
    reset({ phoneCountryCode: phone.code, phone: phone.number, location: profile.location || '' });
    setIsOpen(true);
  };

  const onSubmit = async (values: PersonalDetailsFormValues) => {
    try {
      await updateMutation.mutateAsync({
        phone: values.phone,
        phoneCountryCode: values.phoneCountryCode,
        location: values.location.trim(),
      });
      setIsOpen(false);
    } catch {
      // Error toast + rollback handled by the mutation hook.
    }
  };

  const rows = [
    { icon: Mail, label: 'Email', value: profile.email },
    { icon: Phone, label: 'Phone', value: formatPhone(phone.code, phone.number) },
    { icon: MapPin, label: 'Location', value: profile.location },
  ];

  return (
    <>
      <SectionCard title="Personal Details" onEdit={handleOpen} editAriaLabel="Edit personal details">
        <dl className="space-y-3">
          {rows.map((row) => (
            <div key={row.label} className="flex items-center gap-3 min-w-0">
              <dt className="shrink-0">
                <row.icon className="w-[18px] h-[18px] text-muted" aria-hidden="true" />
                <span className="sr-only">{row.label}</span>
              </dt>
              <dd className={`text-sm truncate ${row.value ? 'text-ink' : 'text-muted italic'}`}>
                {row.value || `Add your ${row.label.toLowerCase()}`}
              </dd>
            </div>
          ))}
        </dl>
        <p className="flex items-start gap-3 mt-4 text-xs text-muted leading-relaxed">
          <Lock className="w-[18px] h-[18px] text-muted shrink-0" aria-hidden="true" />
          Your personal details are private and only visible to you. Recruiters will see this information only
          with your consent.
        </p>
      </SectionCard>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Edit personal details"
        subtitle="Only shared with recruiters when you consent."
        isDirty={isDirty}
        isSubmitting={isSubmitting || updateMutation.isPending}
        onSubmit={handleSubmit(onSubmit)}
        maxWidth="lg"
      >
        <TextField
          label="Email"
          value={profile.email}
          readOnly
          disabled
          hint="Contact support to change the email linked to your account."
        />
        <div className="grid grid-cols-[120px_1fr] gap-3 items-start">
          <SelectField
            label="Code"
            options={COUNTRY_CODES.map((c) => ({ value: c.code, label: `${c.flag} ${c.code}` }))}
            {...register('phoneCountryCode')}
          />
          <TextField
            label="Phone number"
            required
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={15}
            placeholder="9876543210"
            error={errors.phone?.message}
            {...register('phone')}
          />
        </div>
        <TextField
          label="Location"
          required
          list="personal-details-cities"
          autoComplete="address-level2"
          placeholder="e.g. Bengaluru, India"
          maxLength={100}
          error={errors.location?.message}
          {...register('location')}
        />
        <datalist id="personal-details-cities">
          {INDIAN_CITIES.map((city) => (
            <option key={city} value={city} />
          ))}
        </datalist>
      </Modal>
    </>
  );
};

export default PersonalDetailsSection;
