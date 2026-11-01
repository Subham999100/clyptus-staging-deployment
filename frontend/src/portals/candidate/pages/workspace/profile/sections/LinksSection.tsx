// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Links — LinkedIn, GitHub, Portfolio website (the three keys
// the backend persists in socialLinks), shown as blue underlined URLs.
// ============================================================

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Globe, Link2 } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { EmptyState } from '../../../../components/EmptyState';
import { CandidateFullProfile } from '../../../../lib/types';
import { displayUrl, safeExternalUrl } from '../../../../lib/format';
import { useProfileSectionUpdate } from '../hooks/useProfileSectionUpdate';
import { GitHubIcon, LinkedInIcon } from '../shared/ProfileItemParts';
import { TextField } from '../shared/FormFields';
import { optionalWebUrl, toSavedUrl } from '../shared/validation';

/** Link on the expected site (e.g. linkedin.com or www.linkedin.com), matching the backend's check. */
const onDomain = (domain: string, label: string) =>
  optionalWebUrl(`Enter a valid ${label} link`).refine(
    (v) => {
      if (!v) return true;
      const host = new URL(safeExternalUrl(v) as string).hostname.toLowerCase();
      return host === domain || host.endsWith(`.${domain}`);
    },
    { message: `${label} link must be on ${domain}` },
  );

const linksSchema = z.object({
  linkedin: onDomain('linkedin.com', 'LinkedIn'),
  github: onDomain('github.com', 'GitHub'),
  portfolio: optionalWebUrl('Enter a valid website link, e.g. yourname.design'),
});

type LinksFormValues = z.infer<typeof linksSchema>;

export interface LinksSectionProps {
  profile: CandidateFullProfile;
}

export const LinksSection: React.FC<LinksSectionProps> = ({ profile }) => {
  const updateMutation = useProfileSectionUpdate();
  const [isOpen, setIsOpen] = useState(false);

  const socialLinks = profile.socialLinks || {};
  const isFromResume = Boolean(profile.fromResumeSections?.includes('socialLinks'));
  const currentValues: LinksFormValues = {
    linkedin: socialLinks.linkedin || '',
    github: socialLinks.github || '',
    portfolio: socialLinks.portfolio || '',
  };

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<LinksFormValues>({
    resolver: zodResolver(linksSchema),
    defaultValues: currentValues,
  });

  const handleOpen = () => {
    reset(currentValues);
    setIsOpen(true);
  };

  const onSubmit = async (values: LinksFormValues) => {
    try {
      await updateMutation.mutateAsync({
        socialLinks: {
          linkedin: toSavedUrl(values.linkedin) ?? '',
          github: toSavedUrl(values.github) ?? '',
          portfolio: toSavedUrl(values.portfolio) ?? '',
        },
      });
      setIsOpen(false);
    } catch {
      // Error toast + rollback handled by the mutation hook; keep the form open.
    }
  };

  const linkItems = [
    { key: 'linkedin', label: 'LinkedIn', icon: <LinkedInIcon />, url: socialLinks.linkedin },
    { key: 'github', label: 'GitHub', icon: <GitHubIcon />, url: socialLinks.github },
    { key: 'portfolio', label: 'Portfolio website', icon: <Globe className="w-5 h-5" aria-hidden="true" />, url: socialLinks.portfolio },
  ]
    .map((item) => ({ ...item, href: safeExternalUrl(item.url) }))
    .filter((item): item is typeof item & { href: string } => Boolean(item.href));

  return (
    <>
      <SectionCard title="Links" fromResume={isFromResume} onEdit={handleOpen} editAriaLabel="Edit links">
        {linkItems.length > 0 ? (
          <ul className="space-y-3">
            {linkItems.map((item) => (
              <li key={item.key} className="flex items-center gap-3 min-w-0">
                <span className="text-ink shrink-0">{item.icon}</span>
                <a
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${item.label}: ${displayUrl(item.href)} (opens in a new tab)`}
                  className="text-sm text-blue-700 underline underline-offset-2 hover:text-blue-800 truncate focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action rounded"
                >
                  {displayUrl(item.href)}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<Link2 className="w-8 h-8 text-muted" aria-hidden="true" />}
            title="No links added yet"
            description="Add your LinkedIn, GitHub or portfolio website."
            actionLabel="Add links"
            onAction={handleOpen}
          />
        )}
      </SectionCard>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Edit links"
        subtitle="Leave a field empty to remove that link."
        isDirty={isDirty}
        isSubmitting={isSubmitting || updateMutation.isPending}
        onSubmit={handleSubmit(onSubmit)}
        maxWidth="lg"
      >
        <TextField
          label="LinkedIn"
          type="url"
          inputMode="url"
          placeholder="linkedin.com/in/yourname"
          error={errors.linkedin?.message}
          {...register('linkedin')}
        />
        <TextField
          label="GitHub"
          type="url"
          inputMode="url"
          placeholder="github.com/yourname"
          error={errors.github?.message}
          {...register('github')}
        />
        <TextField
          label="Portfolio website"
          type="url"
          inputMode="url"
          placeholder="yourname.design"
          error={errors.portfolio?.message}
          {...register('portfolio')}
        />
      </Modal>
    </>
  );
};

export default LinksSection;
