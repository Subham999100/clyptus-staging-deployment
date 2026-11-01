// ============================================================
// Clyptus Job Portal - Candidate & Org AI Video Interview
// Shared Helper: Job Description Snapshot Construction & Validation
// ============================================================

import { BadRequestException } from '@nestjs/common';
import { JobDescriptionSnapshot } from './candidate-ai-interview.constants';

export interface BuildSnapshotJobInput {
  id: string;
  title?: string | null;
  description?: string | null;
  responsibilities?: string | null;
  requiredSkills?: unknown;
  preferredSkills?: unknown;
  experienceMin?: number | null;
  experienceMax?: number | null;
  employmentType?: string | null;
  organisation?: { name?: string | null } | null;
  organisationId?: string | null;
}

/**
 * Constructs and validates a frozen JobDescriptionSnapshot.
 * Enforces that title and description are non-empty strings.
 * Used identically for:
 * 1. Milestone 1 RECRUITER_L1 session creation
 * 2. Milestone 2B recruiter AI interview invitation creation
 */
export function buildJobDescriptionSnapshot(
  job: BuildSnapshotJobInput,
  organisationName?: string | null,
): JobDescriptionSnapshot {
  const title = job.title?.trim();
  const description = job.description?.trim();

  if (!title || !description) {
    throw new BadRequestException(
      'Job title and description are required to create an interview snapshot',
    );
  }

  const resolvedOrgName = organisationName?.trim() || job.organisation?.name?.trim() || null;

  return {
    jobId: job.id,
    title,
    description,
    responsibilities: job.responsibilities?.trim() || null,
    requiredSkills: Array.isArray(job.requiredSkills)
      ? (job.requiredSkills as string[])
      : [],
    preferredSkills: Array.isArray(job.preferredSkills)
      ? (job.preferredSkills as string[])
      : [],
    experienceMin: job.experienceMin ?? null,
    experienceMax: job.experienceMax ?? null,
    employmentType: job.employmentType || null,
    organisationName: resolvedOrgName,
    snapshotTakenAt: new Date().toISOString(),
  };
}
