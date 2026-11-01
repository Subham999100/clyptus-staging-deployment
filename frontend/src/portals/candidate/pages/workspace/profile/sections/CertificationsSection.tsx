// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Certifications — issuer logo, name, "Issued Mar 2021 •
// Credential ID: …", "View credential →", ⋮ Edit/Delete.
// Form: month pickers (issue not in the future, expiry after issue).
// ============================================================

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Award } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { EmptyState } from '../../../../components/EmptyState';
import { ConfirmDialog } from '../../../../components/ConfirmDialog';
import { CandidateCertificationItem, CandidateFullProfile } from '../../../../lib/types';
import { formatMonthYear, parseMonthYear } from '../../../../lib/format';
import { useProfileSectionUpdate } from '../hooks/useProfileSectionUpdate';
import { ArrowLink, DividedList, DividedListItem, EntityLogo, ItemActions } from '../shared/ProfileItemParts';
import { TextField } from '../shared/FormFields';
import { optionalWebUrl, toSavedUrl } from '../shared/validation';

const NOW = new Date();
const CURRENT_MONTH = `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, '0')}`;

/** Any stored date ("March 2021", "2021", "2021-03") → "YYYY-MM" for <input type="month">. */
function toMonthInput(value?: string): string {
  const { month, year } = parseMonthYear(value);
  if (!year) return '';
  return `${year}-${String((month ?? 0) + 1).padStart(2, '0')}`;
}

const certItemSchema = z
  .object({
    name: z.string().trim().min(2, 'Certificate name is required').max(200, 'Name cannot exceed 200 characters'),
    issuingOrg: z.string().trim().min(2, 'Issuing organisation is required').max(200, 'Issuer cannot exceed 200 characters'),
    issueDate: z.string().optional(),
    expiryDate: z.string().optional(),
    credentialId: z.string().trim().max(150, 'Credential ID cannot exceed 150 characters').optional(),
    credentialUrl: optionalWebUrl('Enter a valid credential link, e.g. credly.com/badges/…'),
  })
  .superRefine((v, ctx) => {
    // "YYYY-MM" strings compare correctly as text
    if (v.issueDate && v.issueDate > CURRENT_MONTH) {
      ctx.addIssue({ code: 'custom', path: ['issueDate'], message: 'Issue date cannot be in the future' });
    }
    if (v.issueDate && v.expiryDate && v.expiryDate < v.issueDate) {
      ctx.addIssue({ code: 'custom', path: ['expiryDate'], message: 'Expiry date must be after the issue date' });
    }
  });

type CertFormValues = z.infer<typeof certItemSchema>;

const EMPTY_FORM: CertFormValues = {
  name: '',
  issuingOrg: '',
  issueDate: '',
  expiryDate: '',
  credentialId: '',
  credentialUrl: '',
};

/** Accepts legacy aliases (title/issuer/year/url) and drops empty items. */
function normalizeCerts(raw: unknown): CandidateCertificationItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item: any) => item && typeof item === 'object' && (item.name || item.title))
    .map((item: any) => ({
      ...item,
      name: String(item.name || item.title).trim(),
      issuingOrg: (item.issuingOrg || item.issuer || '').trim(),
      issueDate: item.issueDate?.trim() || item.year?.toString().trim() || undefined,
      expiryDate: item.expiryDate?.trim() || undefined,
      credentialId: item.credentialId?.trim() || undefined,
      credentialUrl: item.credentialUrl?.trim() || item.url?.trim() || undefined,
    }));
}

export interface CertificationsSectionProps {
  profile: CandidateFullProfile;
}

export const CertificationsSection: React.FC<CertificationsSectionProps> = ({ profile }) => {
  const updateMutation = useProfileSectionUpdate();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const certs = normalizeCerts(profile.certifications);
  const isFromResume = Boolean(profile.fromResumeSections?.includes('certifications'));

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<CertFormValues>({
    resolver: zodResolver(certItemSchema),
    defaultValues: EMPTY_FORM,
  });

  const handleOpenAdd = () => {
    setEditingIndex(null);
    reset(EMPTY_FORM);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (index: number) => {
    const cert = certs[index];
    if (!cert) return;
    setEditingIndex(index);
    reset({
      name: cert.name,
      issuingOrg: cert.issuingOrg || '',
      issueDate: toMonthInput(cert.issueDate),
      expiryDate: toMonthInput(cert.expiryDate),
      credentialId: cert.credentialId || '',
      credentialUrl: cert.credentialUrl || '',
    });
    setIsModalOpen(true);
  };

  const onSubmit = async (values: CertFormValues) => {
    const existing = editingIndex !== null ? certs[editingIndex] : undefined;
    const nextItem: CandidateCertificationItem = {
      ...existing,
      name: values.name.trim(),
      issuingOrg: values.issuingOrg.trim(),
      issueDate: values.issueDate || undefined,
      expiryDate: values.expiryDate || undefined,
      credentialId: values.credentialId?.trim() || undefined,
      credentialUrl: toSavedUrl(values.credentialUrl),
      url: undefined, // legacy alias, superseded by credentialUrl
    };
    const nextList = [...certs];
    if (editingIndex !== null) nextList[editingIndex] = nextItem;
    else nextList.unshift(nextItem);

    try {
      await updateMutation.mutateAsync({ certifications: nextList });
      setIsModalOpen(false);
    } catch {
      // Error toast + rollback handled by the mutation hook; keep the form open.
    }
  };

  const handleDeleteConfirm = async () => {
    if (deleteIndex === null) return;
    try {
      await updateMutation.mutateAsync({ certifications: certs.filter((_, i) => i !== deleteIndex) });
      setDeleteIndex(null);
    } catch {
      // Error toast + rollback handled by the mutation hook.
    }
  };

  return (
    <>
      <SectionCard
        title="Certifications"
        fromResume={isFromResume}
        onAdd={handleOpenAdd}
        addAriaLabel="Add certification"
      >
        {certs.length > 0 ? (
          <DividedList label="Certifications">
            {certs.map((cert, index) => {
              const issuer = cert.issuingOrg || cert.issuer;
              const issued = formatMonthYear(cert.issueDate);
              const meta = [
                issued && `Issued ${issued}`,
                cert.expiryDate && `Expires ${formatMonthYear(cert.expiryDate)}`,
                cert.credentialId && `Credential ID: ${cert.credentialId}`,
              ]
                .filter(Boolean)
                .join(' • ');
              return (
                <DividedListItem key={cert.id || index}>
                  <div className="flex items-start gap-4">
                    <EntityLogo name={issuer || cert.name} />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[15px] font-semibold text-ink">{cert.name}</h3>
                      {issuer && <p className="text-sm text-ink">{issuer}</p>}
                      {meta && <p className="text-xs text-muted mt-0.5 break-words">{meta}</p>}
                      <div className="mt-1.5">
                        <ArrowLink
                          href={cert.credentialUrl || cert.url}
                          ariaLabel={`View credential for ${cert.name} (opens in a new tab)`}
                        >
                          View credential
                        </ArrowLink>
                      </div>
                    </div>
                    <ItemActions
                      itemName={cert.name}
                      onEdit={() => handleOpenEdit(index)}
                      onDelete={() => setDeleteIndex(index)}
                    />
                  </div>
                </DividedListItem>
              );
            })}
          </DividedList>
        ) : (
          <EmptyState
            icon={<Award className="w-8 h-8 text-muted" aria-hidden="true" />}
            title="No certifications added yet"
            description="Add licences, courses and credentials you've earned."
            actionLabel="Add certification"
            onAction={handleOpenAdd}
          />
        )}
      </SectionCard>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingIndex !== null ? 'Edit certification' : 'Add certification'}
        subtitle="Credential, issuer, dates and verification link."
        isDirty={isDirty}
        isSubmitting={isSubmitting || updateMutation.isPending}
        onSubmit={handleSubmit(onSubmit)}
        maxWidth="lg"
      >
        <TextField
          label="Certificate name"
          required
          placeholder="e.g. Google UX Design Professional Certificate"
          maxLength={200}
          error={errors.name?.message}
          {...register('name')}
        />
        <TextField
          label="Issuing organisation"
          required
          placeholder="e.g. Google"
          maxLength={200}
          error={errors.issuingOrg?.message}
          {...register('issuingOrg')}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <TextField
            label="Issue date"
            type="month"
            max={CURRENT_MONTH}
            error={errors.issueDate?.message}
            {...register('issueDate')}
          />
          <TextField
            label="Expiry date"
            type="month"
            hint="Leave empty if it doesn't expire."
            error={errors.expiryDate?.message}
            {...register('expiryDate')}
          />
        </div>
        <TextField
          label="Credential ID"
          placeholder="e.g. GUX123456"
          maxLength={150}
          error={errors.credentialId?.message}
          {...register('credentialId')}
        />
        <TextField
          label="Credential link"
          type="url"
          inputMode="url"
          placeholder="e.g. coursera.org/verify/…"
          error={errors.credentialUrl?.message}
          {...register('credentialUrl')}
        />
      </Modal>

      <ConfirmDialog
        isOpen={deleteIndex !== null}
        title="Delete certification?"
        message={`Remove "${deleteIndex !== null ? certs[deleteIndex]?.name : ''}" from your profile?`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="danger"
        isLoading={updateMutation.isPending}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteIndex(null)}
      />
    </>
  );
};

export default CertificationsSection;
