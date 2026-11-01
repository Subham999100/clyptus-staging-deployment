// ============================================================
// Clyptus Job Portal - Candidate Portal
// Service: Saved jobs (owned by the authenticated candidate user)
// ============================================================

import { Injectable, NotFoundException } from '@nestjs/common';
import { JobStatus, OrganisationStatus, Prisma, WorkMode } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';

export interface CandidateSavedJobItem {
  id: string;
  jobId: string;
  title: string;
  companyName: string;
  location: string;
  workMode: 'Remote' | 'Hybrid' | 'On-site';
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  savedAt: string;
  department?: string;
  /** False once the job is closed/unpublished or its organisation is no longer active. */
  isOpen: boolean;
  jobStatus: string;
}

export interface CandidateSavedJobsPage {
  items: CandidateSavedJobItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function workMode(mode: WorkMode): CandidateSavedJobItem['workMode'] {
  if (mode === WorkMode.REMOTE) return 'Remote';
  if (mode === WorkMode.HYBRID) return 'Hybrid';
  return 'On-site';
}

@Injectable()
export class CandidateSavedJobsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, pageInput?: number, limitInput?: number): Promise<CandidateSavedJobsPage> {
    const page = Math.max(1, Math.floor(pageInput || 1));
    const limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(limitInput || DEFAULT_LIMIT)));
    const where = { userId };
    const [total, rows] = await Promise.all([
      this.prisma.candidateSavedJob.count({ where }),
      this.prisma.candidateSavedJob.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { job: true },
      }),
    ]);
    const orgIds = [...new Set(rows.map((r) => r.job.organisationId))];
    const orgs = orgIds.length
      ? await this.prisma.organisation.findMany({
          where: { id: { in: orgIds } },
          select: { id: true, name: true, status: true },
        })
      : [];
    const orgById = new Map(orgs.map((o) => [o.id, o]));
    const items = rows.map((row): CandidateSavedJobItem => {
      const org = orgById.get(row.job.organisationId);
      const job = row.job;
      return {
        id: row.id,
        jobId: job.id,
        title: job.title,
        companyName: org?.name ?? 'Verified Hiring Partner',
        location: job.location || (job.workMode === WorkMode.REMOTE ? 'Remote' : 'Location Flexible'),
        workMode: workMode(job.workMode),
        salaryMin: job.salaryMin ?? undefined,
        salaryMax: job.salaryMax ?? undefined,
        salaryCurrency: job.currency,
        savedAt: row.createdAt.toISOString(),
        department: job.department ?? undefined,
        isOpen: job.status === JobStatus.PUBLISHED && org?.status === OrganisationStatus.ACTIVE,
        jobStatus: job.status,
      };
    });
    return { items, page, limit, total, totalPages: Math.ceil(total / limit) || 1 };
  }

  /** Idempotent: saving an already-saved job returns the existing row. */
  async save(userId: string, jobId: string): Promise<{ saved: true; jobId: string; savedAt: string }> {
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, status: JobStatus.PUBLISHED },
      select: { id: true, organisationId: true },
    });
    const org = job
      ? await this.prisma.organisation.findFirst({
          where: { id: job.organisationId, status: OrganisationStatus.ACTIVE },
          select: { id: true },
        })
      : null;
    if (!job || !org) throw new NotFoundException('Job not found or no longer open');

    const key = { userId_jobId: { userId, jobId } };
    let row;
    try {
      row = await this.prisma.candidateSavedJob.upsert({
        where: key,
        create: { userId, jobId },
        update: {},
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        row = await this.prisma.candidateSavedJob.findUnique({ where: key });
      } else {
        throw err;
      }
    }
    return { saved: true, jobId, savedAt: row.createdAt.toISOString() };
  }

  /** Idempotent: removing a job that is not saved succeeds. Scoped to the caller only. */
  async remove(userId: string, jobId: string): Promise<{ saved: false; jobId: string }> {
    await this.prisma.candidateSavedJob.deleteMany({ where: { userId, jobId } });
    return { saved: false, jobId };
  }
}
