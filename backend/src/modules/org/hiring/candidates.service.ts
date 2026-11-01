// ============================================================
// ORGANISATION PORTAL — Candidates (org talent pool)
// Contact details and resumes are hidden until a member with
// candidates.resume.view unlocks them (RESUME_VIEW tokens, charged
// once per organisation per candidate).
// ============================================================

import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { OrgContext, can } from '../common/org-context';
import { OrgEventsService } from '../common/org-events.service';
import { OrgTokenService } from '../common/org-token.service';
import { applicationScope, pageResult, paging, userSummaries } from '../common/org-helpers';
import { TOKEN_COSTS } from '../common/org-workflows';
import { CandidateInputDto, CandidateQueryDto, UpdateCandidateDto } from './dto';

export const PUBLIC_CANDIDATE_SELECT = {
  id: true,
  userId: true,
  firstName: true,
  lastName: true,
  headline: true,
  location: true,
  experienceYears: true,
  currentCompany: true,
  skills: true,
  source: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CandidateSelect;

const unlockKey = (candidateId: string) => `resume:${candidateId}`;

const contactLikeKey = /(email|phone|mobile|contact|social|url|link|resume|salary|dob|birth|age|address|username|handle|searchDetails)/i;

/** Removes common direct contact details from free text shown in a public professional profile. */
export function sanitizeCandidatePublicText(value?: string | null): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '')
    .replace(/\b(?:https?:\/\/|www\.)[^\s]+/gi, '')
    .replace(/\b(?:linkedin|github|facebook|instagram)\.com\/[^\s]+/gi, '')
    .replace(/\+?\d[\d\s().-]{5,}\d/g, (match) => {
      const digits = match.replace(/\D/g, '').length;
      return digits >= 7 && !/^\d{4}\s*[-–]\s*\d{4}$/.test(match.trim()) ? '' : match;
    })
    .replace(/\b(?:email|call|text|contact) me(?: at)?\s*[.,;:]?/gi, '')
    .replace(/\b(?:or|and)\s*[.,;:]/gi, '')
    .replace(/\b(?:or|and)\s*$/i, '')
    .replace(/([.!?])(?:\s*[.!?])+/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;])/g, '$1')
    .trim();
}

/** Public JSON projection for work/education rows; omits contact, link, salary, and identity keys recursively. */
export function sanitizeCandidatePublicJson(value: unknown, depth = 0): any {
  if (depth > 6 || value == null) return value ?? null;
  if (typeof value === 'string') return sanitizeCandidatePublicText(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => sanitizeCandidatePublicJson(item, depth + 1));
  if (typeof value !== 'object') return null;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter(([key]) => !contactLikeKey.test(key))
    .map(([key, item]) => [key, sanitizeCandidatePublicJson(item, depth + 1)]));
}

export function publicCandidateProfessional(profile: any) {
  if (!profile) return null;
  const entries = (value: unknown) => {
    const rows = sanitizeCandidatePublicJson(value);
    if (!Array.isArray(rows)) return [];
    return rows.map((row: any) => ({
      ...row,
      title: row?.title || row?.degree || row?.role || row?.qualification || '',
      organisation: row?.organisation || row?.institution || row?.company || '',
      period: row?.period || [row?.startMonth, row?.endMonth].filter(Boolean).join(' – '),
    }));
  };
  const noticeDays = typeof profile.noticePeriod === 'string'
    ? Number(profile.noticePeriod.match(/\d+/)?.[0])
    : null;
  return {
    summary: sanitizeCandidatePublicText(profile.bio),
    designation: sanitizeCandidatePublicText(profile.currentJobTitle || profile.headline),
    industry: '',
    experienceMonths: Math.max(0, Number(profile.experienceYears || 0) * 12 + Number(profile.experienceMonths || 0)),
    currentSalary: null,
    expectedSalary: null,
    noticePeriodDays: Number.isFinite(noticeDays) ? noticeDays : null,
    availability: profile.openToWork ?? null,
    preferredLocations: Array.isArray(profile.preferredLocations)
      ? profile.preferredLocations.map(generalCandidateLocation).filter(Boolean)
      : [],
    employmentPreference: Array.isArray(profile.preferredJobTypes) ? profile.preferredJobTypes.map(sanitizeCandidatePublicText).filter(Boolean).join(', ') : '',
    workPreference: Array.isArray(profile.preferredWorkModes) ? profile.preferredWorkModes.map(sanitizeCandidatePublicText).filter(Boolean).join(', ') : '',
    employment: entries(profile.experience),
    education: entries(profile.education),
    certifications: entries(profile.certifications),
    itSkills: [],
    lastActiveAt: profile.lastActiveAt ?? null,
    updatedAt: profile.updatedAt,
  };
}

/** Allowlisted recruiter-authored professional fields for free profile cards and detail views. */
export function publicRecruiterProfessional(profile: any) {
  if (!profile) return null;
  const json = (value: unknown) => sanitizeCandidatePublicJson(value);
  return {
    summary: sanitizeCandidatePublicText(profile.summary),
    designation: sanitizeCandidatePublicText(profile.designation),
    industry: sanitizeCandidatePublicText(profile.industry),
    experienceMonths: Number(profile.experienceMonths || 0),
    currentSalary: null,
    expectedSalary: null,
    noticePeriodDays: profile.noticePeriodDays ?? null,
    preferredLocations: Array.isArray(profile.preferredLocations)
      ? profile.preferredLocations.map(generalCandidateLocation).filter(Boolean)
      : [],
    employmentPreference: sanitizeCandidatePublicText(profile.employmentPreference),
    workPreference: sanitizeCandidatePublicText(profile.workPreference),
    employment: json(profile.employment) || [],
    education: json(profile.education) || [],
    certifications: json(profile.certifications) || [],
    itSkills: json(profile.itSkills) || [],
    lastActiveAt: profile.lastActiveAt ?? null,
    updatedAt: profile.updatedAt,
    availability: null,
  };
}

export function generalCandidateLocation(value?: string | null): string | null {
  const clean = sanitizeCandidatePublicText(value);
  if (!clean) return null;
  const parts = clean.split(',').map((part) => part.trim()).filter(Boolean).filter((part) =>
    !/^\d{1,6}\b/.test(part) && !/\b(?:street|st\.?|road|rd\.?|avenue|ave\.?|lane|ln\.?|drive|dr\.?|apartment|apt\.?|flat|building|tower|house|plot)\b/i.test(part),
  );
  return (parts.length > 2 ? parts.slice(-2) : parts).join(', ') || null;
}

function cleanSkills(skills?: string[]) {
  return skills ? [...new Set(skills.map((s) => s.trim()).filter(Boolean))] : undefined;
}

@Injectable()
export class CandidatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: OrgEventsService,
    private readonly tokens: OrgTokenService,
  ) {}

  async findInOrg(ctx: OrgContext, id: string) {
    const c = await this.prisma.candidate.findFirst({ where: { id, organisationId: ctx.organisationId } });
    if (!c) throw new NotFoundException('Candidate not found');
    return c;
  }

  /**
   * Resolves candidate for viewing.
   * Universal recruiter viewing rule:
   * Viewing access does not depend on whether the candidate applied to the organisation,
   * was unlocked from the talent pool, or has an organisation bridge record.
   */
  async findCandidateForView(ctx: OrgContext, id: string) {
    const local = await this.prisma.candidate.findFirst({
      where: { id, organisationId: ctx.organisationId },
    });
    if (local) {
      if (local.userId) {
        const linkedProfile = await this.prisma.candidateProfile.findUnique({ where: { userId: local.userId } });
        if (linkedProfile) {
          const hasApplication = await this.prisma.application.count({
            where: { organisationId: ctx.organisationId, candidate: { userId: local.userId } },
          });
          if ((linkedProfile.blockedOrganisations || []).includes(ctx.organisationId) ||
              (!linkedProfile.visibleToRecruiters && hasApplication === 0)) {
            throw new NotFoundException('Candidate not found');
          }
        }
      }
      return local;
    }

    // Global profiles are a separate, explicitly shared surface. Never resolve an
    // ATS candidate ID from another organisation through this path.
    if (!can(ctx, 'candidates.search')) throw new NotFoundException('Candidate not found');
    const profile = await this.prisma.candidateProfile.findFirst({
      where: {
        OR: [{ id }, { userId: id }],
        user: { isActive: true, role: 'CANDIDATE' },
      },
      include: { user: true },
    });

    if (
      profile &&
      !(profile.blockedOrganisations || []).includes(ctx.organisationId) &&
      (profile.visibleToRecruiters || await this.prisma.application.count({
        where: { organisationId: ctx.organisationId, candidate: { userId: profile.userId } },
      }) > 0)
    ) {
      const bridge = await this.prisma.candidate.findFirst({
        where: { organisationId: ctx.organisationId, userId: profile.userId },
      });
      if (bridge) return bridge;
      return {
        id: profile.id,
        userId: profile.userId,
        organisationId: ctx.organisationId,
        firstName: profile.user.firstName,
        lastName: profile.user.lastName ? `${profile.user.lastName[0]}.` : '',
        email: null,
        phone: null,
        headline: sanitizeCandidatePublicText(profile.currentJobTitle || profile.headline),
        location: generalCandidateLocation(profile.location),
        experienceYears: profile.experienceYears,
        currentCompany: sanitizeCandidatePublicText(profile.currentCompany),
        skills: (profile.skills || []).map(sanitizeCandidatePublicText).filter(Boolean),
        source: 'GLOBAL_TALENT_POOL',
        resumeText: null,
        resumeUrl: null,
        createdAt: profile.createdAt,
        updatedAt: profile.updatedAt,
      };
    }

    throw new NotFoundException('Candidate not found');
  }

  async unlockedSet(organisationId: string, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await this.prisma.tokenTransaction.findMany({
      where: { organisationId, idempotencyKey: { in: ids.map(unlockKey) }, type: 'CONSUMPTION' },
      select: { idempotencyKey: true },
    });
    return new Set(rows.map((r) => r.idempotencyKey.replace('resume:', '')));
  }

  async isUnlocked(ctx: OrgContext, id: string): Promise<boolean> {
    const hasApplication = await this.prisma.application.count({
      where: { AND: [applicationScope(ctx), { candidateId: id }] },
    });
    if (hasApplication > 0) return true;
    const set = await this.unlockedSet(ctx.organisationId, [id]);
    return set.has(id);
  }

  async list(ctx: OrgContext, q: CandidateQueryDto) {
    const { page, limit, skip } = paging(q);
    const and: Prisma.CandidateWhereInput[] = [
      { organisationId: ctx.organisationId },
      {
        OR: [
          { userId: null },
          { user: { is: { candidateProfile: { is: null } } } },
          {
            AND: [
              { NOT: { user: { is: { candidateProfile: { is: { blockedOrganisations: { has: ctx.organisationId } } } } } } },
              {
                OR: [
                  { user: { is: { candidateProfile: { is: { visibleToRecruiters: true } } } } },
                  { applications: { some: { organisationId: ctx.organisationId } } },
                ],
              },
            ],
          },
        ],
      },
    ];
    if (q.search) {
      const s = q.search.trim();
      and.push({
        OR: [
          { firstName: { contains: s, mode: 'insensitive' } },
          { lastName: { contains: s, mode: 'insensitive' } },
          { headline: { contains: s, mode: 'insensitive' } },
          { currentCompany: { contains: s, mode: 'insensitive' } },
          { location: { contains: s, mode: 'insensitive' } },
          { skills: { has: s } },
        ],
      });
    }
    if (q.skill) and.push({ skills: { has: q.skill.trim() } });
    if (q.saved === 'true') and.push({ saved: { some: { userId: ctx.userId } } });
    const where = { AND: and };
    const [total, rows] = await Promise.all([
      this.prisma.candidate.count({ where }),
      this.prisma.candidate.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          ...PUBLIC_CANDIDATE_SELECT,
          _count: { select: { applications: true } },
          saved: { where: { userId: ctx.userId }, select: { id: true } },
        },
      }),
    ]);
    const unlocked = await this.unlockedSet(ctx.organisationId, rows.map((r) => r.id));
    return pageResult(
      rows.map(({ _count, saved, ...c }) => ({
        ...c,
        firstName: sanitizeCandidatePublicText(c.firstName),
        lastName: c.source === 'SOURCED' && !(can(ctx, 'candidates.resume.view') && (_count.applications > 0 || unlocked.has(c.id)))
          ? (sanitizeCandidatePublicText(c.lastName)[0] ? `${sanitizeCandidatePublicText(c.lastName)[0]}.` : '')
          : sanitizeCandidatePublicText(c.lastName),
        headline: sanitizeCandidatePublicText(c.headline),
        location: generalCandidateLocation(c.location),
        currentCompany: sanitizeCandidatePublicText(c.currentCompany),
        skills: (c.skills || []).map(sanitizeCandidatePublicText).filter(Boolean),
        name: `${sanitizeCandidatePublicText(c.firstName)} ${c.source === 'SOURCED' && !(can(ctx, 'candidates.resume.view') && (_count.applications > 0 || unlocked.has(c.id))) ? (sanitizeCandidatePublicText(c.lastName)[0] ? `${sanitizeCandidatePublicText(c.lastName)[0]}.` : '') : sanitizeCandidatePublicText(c.lastName)}`.trim(),
        applications: _count.applications,
        saved: saved.length > 0,
        unlocked: can(ctx, 'candidates.resume.view') && (_count.applications > 0 || unlocked.has(c.id)),
      })),
      total,
      page,
      limit,
    );
  }

  async get(ctx: OrgContext, id: string) {
    const c = await this.findCandidateForView(ctx, id);
    const candidateId = c.id;
    const [applications, notes, saved, messages, candidateProfile, userApplicationCount] = await Promise.all([
      this.prisma.application.findMany({
        where: { AND: [applicationScope(ctx), { candidateId }] },
        include: { job: { select: { id: true, title: true, status: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.candidateNote.findMany({
        where: { organisationId: ctx.organisationId, candidateId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.savedCandidate.findUnique({
        where: { userId_candidateId: { userId: ctx.userId, candidateId } },
      }),
      this.prisma.candidateMessage.count({ where: { organisationId: ctx.organisationId, candidateId } }),
      c.userId
        ? this.prisma.candidateProfile.findUnique({ where: { userId: c.userId, }, include: { user: { select: { email: true } } } })
        : Promise.resolve(null),
      c.userId
        ? this.prisma.application.count({ where: { organisationId: ctx.organisationId, candidate: { userId: c.userId } } })
        : Promise.resolve(0),
    ]);
    const hasApplication = applications.length > 0 || userApplicationCount > 0;
    const resumePermission = can(ctx, 'candidates.resume.view');
    const hasResumeEntitlement = resumePermission && (hasApplication || (await this.unlockedSet(ctx.organisationId, [candidateId])).has(candidateId));
    const unlocked = resumePermission && hasResumeEntitlement;
    const publicProfessional = publicCandidateProfessional(candidateProfile);
    const firstName = sanitizeCandidatePublicText(c.firstName);
    const lastName = c.source === 'SOURCED' && !unlocked
      ? (c.lastName ? `${sanitizeCandidatePublicText(c.lastName)[0]}.` : '')
      : sanitizeCandidatePublicText(c.lastName);
    const currentResumeKey = c.resumeUrl || candidateProfile?.resumeStorageKey || null;
    const matchRuns = applications.length
      ? await this.prisma.aiRun.findMany({
          where: {
            organisationId: ctx.organisationId,
            feature: 'AI_MATCH',
            status: 'SUCCEEDED',
            referenceId: { in: applications.map((a) => a.id) },
          },
          orderBy: { createdAt: 'desc' },
        })
      : [];
    const users = await userSummaries(
      this.prisma,
      ctx.organisationId,
      notes.map((n) => n.authorId),
    );
    const latestMatch = new Map<string, (typeof matchRuns)[number]>();
    matchRuns.forEach((r) => !latestMatch.has(r.referenceId) && latestMatch.set(r.referenceId, r));

    return {
      id: c.id,
      userId: c.userId,
      name: `${firstName} ${lastName}`.trim(),
      firstName,
      lastName,
      headline: sanitizeCandidatePublicText(c.headline),
      location: generalCandidateLocation(c.location),
      experienceYears: c.experienceYears,
      currentCompany: sanitizeCandidatePublicText(c.currentCompany),
      skills: (c.skills || []).map(sanitizeCandidatePublicText).filter(Boolean),
      source: c.source,
      createdAt: c.createdAt,
      hasResume: !!currentResumeKey,
      unlocked,
      unlockCost: hasResumeEntitlement ? 0 : TOKEN_COSTS.RESUME_VIEW,
      professional: publicProfessional || null,
      contact: unlocked
        ? {
            email: c.email || candidateProfile?.user?.email || null,
            phone: c.phone || candidateProfile?.phone || null,
            resumeText: c.resumeText || candidateProfile?.resumeText || null,
            resumeUrl: currentResumeKey,
          }
        : null,
      saved: !!saved,
      messageCount: messages,
      applications: applications.map((a) => ({
        id: a.id,
        stage: a.stage,
        matchScore: a.matchScore,
        job: a.job,
        createdAt: a.createdAt,
        match: latestMatch.has(a.id)
          ? {
              score: a.matchScore,
              explanation: latestMatch.get(a.id).explanation,
              at: latestMatch.get(a.id).createdAt,
            }
          : null,
      })),
      notes: notes.map((n) => ({
        id: n.id,
        body: n.body,
        applicationId: n.applicationId,
        author: users.get(n.authorId)?.name ?? 'Former member',
        createdAt: n.createdAt,
      })),
    };
  }

  async unlock(ctx: OrgContext, id: string) {
    if (!can(ctx, 'candidates.resume.view')) throw new ForbiddenException('Resume access permission required');
    const c = await this.findCandidateForView(ctx, id);
    if (c.source === 'GLOBAL_TALENT_POOL') {
      throw new NotFoundException('Use the organisation global-candidate unlock action for this profile');
    }
    const hasApplication = await this.prisma.application.count({
      where: { AND: [applicationScope(ctx), { candidateId: id }] },
    });
    if (hasApplication > 0) {
      // In an organisation, a candidate who has at least one application there is treated as unlocked
      // with no token charge and no token_transactions row created.
      return {
        unlocked: true,
        charged: false,
        contact: { email: c.email, phone: c.phone, resumeText: c.resumeText, resumeUrl: c.resumeUrl },
      };
    }
    const result = await this.tokens.consume(
      { organisationId: ctx.organisationId, userId: ctx.userId, role: ctx.role },
      {
        feature: 'RESUME_VIEW',
        amount: TOKEN_COSTS.RESUME_VIEW,
        idempotencyKey: unlockKey(id),
        referenceId: id,
        reason: `Unlocked ${c.firstName} ${c.lastName}`,
      },
    );
    await this.events.audit(ctx, 'CANDIDATE_RESUME_VIEWED', 'CANDIDATE', id, { charged: result.charged });
    return {
      unlocked: true,
      charged: result.charged,
      contact: { email: c.email, phone: c.phone, resumeText: c.resumeText, resumeUrl: c.resumeUrl },
    };
  }

  async create(ctx: OrgContext, dto: CandidateInputDto) {
    const exists = await this.prisma.candidate.findUnique({
      where: { organisationId_email: { organisationId: ctx.organisationId, email: dto.email } },
      select: { id: true },
    });
    if (exists)
      throw new ConflictException({
        message: 'This candidate is already in your talent pool',
        details: { candidateId: exists.id },
      });
    const c = await this.prisma.candidate.create({
      data: {
        ...dto,
        skills: cleanSkills(dto.skills) ?? [],
        organisationId: ctx.organisationId,
        createdById: ctx.userId,
      },
      select: PUBLIC_CANDIDATE_SELECT,
    });
    await this.events.audit(ctx, 'CANDIDATE_CREATED', 'CANDIDATE', c.id, { source: dto.source });
    this.events.emit(ctx.organisationId, 'candidate.updated', { candidateId: c.id });
    return c;
  }

  async update(ctx: OrgContext, id: string, dto: UpdateCandidateDto) {
    await this.findInOrg(ctx, id);
    if (dto.email) {
      const clash = await this.prisma.candidate.findFirst({
        where: { organisationId: ctx.organisationId, email: dto.email, id: { not: id } },
        select: { id: true },
      });
      if (clash) throw new ConflictException('Another candidate already uses this email');
    }
    const c = await this.prisma.candidate.update({
      where: { id },
      data: { ...dto, skills: cleanSkills(dto.skills) },
      select: PUBLIC_CANDIDATE_SELECT,
    });
    await this.events.audit(ctx, 'CANDIDATE_UPDATED', 'CANDIDATE', id, { fields: Object.keys(dto) });
    this.events.emit(ctx.organisationId, 'candidate.updated', { candidateId: id });
    return c;
  }

  async addNote(ctx: OrgContext, id: string, body: string, applicationId?: string) {
    await this.findInOrg(ctx, id);
    if (applicationId) {
      const app = await this.prisma.application.findFirst({
        where: { id: applicationId, organisationId: ctx.organisationId, candidateId: id },
      });
      if (!app) throw new NotFoundException('Application not found');
    }
    const note = await this.prisma.candidateNote.create({
      data: {
        organisationId: ctx.organisationId,
        candidateId: id,
        applicationId,
        authorId: ctx.userId,
        body: body.trim(),
      },
    });
    await this.events.audit(ctx, 'CANDIDATE_NOTE_ADDED', 'CANDIDATE', id, { noteId: note.id });
    return {
      id: note.id,
      body: note.body,
      applicationId: note.applicationId,
      author: `${ctx.firstName} ${ctx.lastName}`,
      createdAt: note.createdAt,
    };
  }

  async getNotes(ctx: OrgContext, id: string) {
    await this.findInOrg(ctx, id);
    const notes = await this.prisma.candidateNote.findMany({
      where: { organisationId: ctx.organisationId, candidateId: id },
      orderBy: { createdAt: 'desc' },
    });
    const users = await userSummaries(
      this.prisma,
      ctx.organisationId,
      notes.map((n) => n.authorId),
    );
    return notes.map((n) => ({
      id: n.id,
      body: n.body,
      applicationId: n.applicationId,
      author: users.get(n.authorId)?.name ?? 'Former member',
      createdAt: n.createdAt,
    }));
  }

  async setSaved(ctx: OrgContext, id: string, saved: boolean) {
    await this.findInOrg(ctx, id);
    if (saved) {
      await this.prisma.savedCandidate.upsert({
        where: { userId_candidateId: { userId: ctx.userId, candidateId: id } },
        create: { organisationId: ctx.organisationId, userId: ctx.userId, candidateId: id },
        update: {},
      });
    } else {
      await this.prisma.savedCandidate.deleteMany({ where: { userId: ctx.userId, candidateId: id } });
    }
    return { saved };
  }
}
