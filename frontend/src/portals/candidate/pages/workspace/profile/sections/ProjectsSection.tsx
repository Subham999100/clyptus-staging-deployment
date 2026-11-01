// ============================================================
// Clyptus Job Portal - Candidate Portal
// Section: Projects — thumbnail, title, description, tool tags,
// "View project →", ⋮ Edit/Delete. Form: title, role, tools (comma
// separated), project link, thumbnail image link, description.
// ============================================================

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FolderGit2 } from 'lucide-react';
import { SectionCard } from '../../../../components/SectionCard';
import { Modal } from '../../../../components/Modal';
import { EmptyState } from '../../../../components/EmptyState';
import { ConfirmDialog } from '../../../../components/ConfirmDialog';
import { CandidateFullProfile, CandidateProjectItem } from '../../../../lib/types';
import { safeExternalUrl } from '../../../../lib/format';
import { useProfileSectionUpdate } from '../hooks/useProfileSectionUpdate';
import { ArrowLink, DividedList, DividedListItem, ItemActions, Tag } from '../shared/ProfileItemParts';
import { TextAreaField, TextField } from '../shared/FormFields';
import { optionalWebUrl, splitCommaList, toSavedUrl } from '../shared/validation';

const projectItemSchema = z.object({
  title: z.string().trim().min(2, 'Project title is required').max(200, 'Title cannot exceed 200 characters'),
  role: z.string().trim().max(150, 'Role cannot exceed 150 characters').optional(),
  technologies: z
    .string()
    .optional()
    .refine((v) => splitCommaList(v).length <= 15, { message: 'Add up to 15 tools' }),
  url: optionalWebUrl('Enter a valid project link, e.g. github.com/you/project'),
  thumbnailUrl: optionalWebUrl('Enter a valid image link starting with https://'),
  description: z.string().max(3000, 'Description cannot exceed 3000 characters').optional(),
});

type ProjectFormValues = z.infer<typeof projectItemSchema>;

const EMPTY_FORM: ProjectFormValues = {
  title: '',
  role: '',
  technologies: '',
  url: '',
  thumbnailUrl: '',
  description: '',
};

/** Accepts legacy/resume-parsed shapes (string tools, `link` alias) and drops empty items. */
function normalizeProjects(raw: unknown): CandidateProjectItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item: any) => item && typeof item === 'object' && typeof item.title === 'string' && item.title.trim())
    .map((item: any) => ({
      ...item,
      title: item.title.trim(),
      role: item.role?.trim() || undefined,
      technologies: Array.isArray(item.technologies)
        ? item.technologies.map((t: unknown) => String(t).trim()).filter(Boolean)
        : splitCommaList(typeof item.technologies === 'string' ? item.technologies : ''),
      url: item.url?.trim() || item.link?.trim() || undefined,
      description: item.description?.trim() || undefined,
      thumbnailUrl: item.thumbnailUrl?.trim() || undefined,
    }));
}

export interface ProjectsSectionProps {
  profile: CandidateFullProfile;
}

export const ProjectsSection: React.FC<ProjectsSectionProps> = ({ profile }) => {
  const updateMutation = useProfileSectionUpdate();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const projects = normalizeProjects(profile.projects);
  const isFromResume = Boolean(profile.fromResumeSections?.includes('projects'));

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectItemSchema),
    defaultValues: EMPTY_FORM,
  });

  const handleOpenAdd = () => {
    setEditingIndex(null);
    reset(EMPTY_FORM);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (index: number) => {
    const proj = projects[index];
    if (!proj) return;
    setEditingIndex(index);
    reset({
      title: proj.title,
      role: proj.role || '',
      technologies: (proj.technologies || []).join(', '),
      url: proj.url || '',
      thumbnailUrl: proj.thumbnailUrl || '',
      description: proj.description || '',
    });
    setIsModalOpen(true);
  };

  const onSubmit = async (values: ProjectFormValues) => {
    const existing = editingIndex !== null ? projects[editingIndex] : undefined;
    const tools = splitCommaList(values.technologies);
    const nextItem: CandidateProjectItem = {
      ...existing, // keeps id
      title: values.title.trim(),
      role: values.role?.trim() || undefined,
      technologies: tools.length ? tools : undefined,
      url: toSavedUrl(values.url),
      thumbnailUrl: toSavedUrl(values.thumbnailUrl),
      description: values.description?.trim() || undefined,
    };
    const nextList = [...projects];
    if (editingIndex !== null) nextList[editingIndex] = nextItem;
    else nextList.unshift(nextItem);

    try {
      await updateMutation.mutateAsync({ projects: nextList });
      setIsModalOpen(false);
    } catch {
      // Error toast + rollback handled by the mutation hook; keep the form open.
    }
  };

  const handleDeleteConfirm = async () => {
    if (deleteIndex === null) return;
    try {
      await updateMutation.mutateAsync({ projects: projects.filter((_, i) => i !== deleteIndex) });
      setDeleteIndex(null);
    } catch {
      // Error toast + rollback handled by the mutation hook.
    }
  };

  return (
    <>
      <SectionCard
        title="Projects"
        fromResume={isFromResume}
        onAdd={handleOpenAdd}
        addAriaLabel="Add project"
      >
        {projects.length > 0 ? (
          <DividedList label="Projects">
            {projects.map((proj, index) => {
              const thumbnail = safeExternalUrl(proj.thumbnailUrl);
              return (
                <DividedListItem key={proj.id || index}>
                  <div className="flex flex-col sm:flex-row items-start gap-4">
                    <div className="w-full sm:w-40 aspect-[16/10] shrink-0 rounded-[10px] overflow-hidden border border-line bg-soft flex items-center justify-center">
                      {thumbnail ? (
                        <img src={thumbnail} alt={`${proj.title} preview`} className="w-full h-full object-cover" loading="lazy" />
                      ) : (
                        <FolderGit2 className="w-8 h-8 text-muted" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 w-full">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-[15px] font-semibold text-ink">{proj.title}</h3>
                        <ItemActions
                          itemName={proj.title}
                          onEdit={() => handleOpenEdit(index)}
                          onDelete={() => setDeleteIndex(index)}
                        />
                      </div>
                      {proj.role && <p className="text-xs text-muted">{proj.role}</p>}
                      {proj.description && (
                        <p className="mt-1 text-sm text-ink whitespace-pre-line">{proj.description}</p>
                      )}
                      {proj.technologies && proj.technologies.length > 0 && (
                        <ul className="flex flex-wrap gap-2 mt-2.5" aria-label="Tools used">
                          {proj.technologies.map((t) => (
                            <li key={t}>
                              <Tag label={t} />
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="mt-2.5">
                        <ArrowLink href={proj.url} ariaLabel={`View project ${proj.title} (opens in a new tab)`}>
                          View project
                        </ArrowLink>
                      </div>
                    </div>
                  </div>
                </DividedListItem>
              );
            })}
          </DividedList>
        ) : (
          <EmptyState
            icon={<FolderGit2 className="w-8 h-8 text-muted" aria-hidden="true" />}
            title="No projects added yet"
            description="Showcase apps, case studies, open-source work or research you've built."
            actionLabel="Add project"
            onAction={handleOpenAdd}
          />
        )}
      </SectionCard>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingIndex !== null ? 'Edit project' : 'Add project'}
        subtitle="What you built, the tools you used, and where to see it."
        isDirty={isDirty}
        isSubmitting={isSubmitting || updateMutation.isPending}
        onSubmit={handleSubmit(onSubmit)}
        maxWidth="lg"
      >
        <TextField
          label="Project title"
          required
          placeholder="e.g. Fintech Mobile App"
          maxLength={200}
          error={errors.title?.message}
          {...register('title')}
        />
        <TextField
          label="Your role"
          placeholder="e.g. Lead designer"
          maxLength={150}
          error={errors.role?.message}
          {...register('role')}
        />
        <TextField
          label="Tools"
          placeholder="e.g. Figma, User Research, Prototyping"
          hint="Separate tools with commas."
          error={errors.technologies?.message}
          {...register('technologies')}
        />
        <TextField
          label="Project link"
          type="url"
          inputMode="url"
          placeholder="e.g. behance.net/you/fintech-app"
          error={errors.url?.message}
          {...register('url')}
        />
        <TextField
          label="Thumbnail image link"
          type="url"
          inputMode="url"
          placeholder="https://…/preview.png"
          hint="Paste a link to a preview image. Image upload is coming soon."
          error={errors.thumbnailUrl?.message}
          {...register('thumbnailUrl')}
        />
        <TextAreaField
          label="Description"
          rows={4}
          maxLength={3000}
          placeholder="What problem did it solve, and what was the outcome?"
          error={errors.description?.message}
          {...register('description')}
        />
      </Modal>

      <ConfirmDialog
        isOpen={deleteIndex !== null}
        title="Delete project?"
        message={`Remove "${deleteIndex !== null ? projects[deleteIndex]?.title : ''}" from your profile?`}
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

export default ProjectsSection;
