// ============================================================
// Clyptus Job Portal - Candidate Portal
// Service: Candidate Profile Scoring Service
// Single source of truth for deterministic 0-100% completeness
// ============================================================

import { Injectable } from '@nestjs/common';

export interface SectionScore {
  score: number;
  max: number;
  complete: boolean;
  pending: string[];
  hint: string;
}

export interface ProfileCompletionResult {
  score: number; // 0 - 100
  breakdown: Record<string, SectionScore>;
  isComplete: boolean;
  nextMilestone: number | null; // e.g. 50, 75, 100
}

/**
 * Completeness weights (percentage points). Edit here only: every section's
 * max, hint and pending text derive from this object. Must sum to 100.
 */
export const COMPLETENESS_WEIGHTS = {
  basicDetails: { name: 3, verifiedEmail: 3, phone: 3, city: 3 }, // 12
  photo: 5,
  headline: 5,
  about: 5,
  education: 13,
  experience: 15,
  skills: 10, // >= 5 skills: full, 3-4: 60%, 1-2: 30%
  resume: 10,
  projects: 5,
  certifications: 3,
  languages: 2,
  jobPreferences: { locations: 3, typeOrMode: 2 }, // 5
  socialLinks: 5,
  video: 5, // video profile uploaded OR AI video interview completed
} as const;

const W = COMPLETENESS_WEIGHTS;
const BASIC_MAX = W.basicDetails.name + W.basicDetails.verifiedEmail + W.basicDetails.phone + W.basicDetails.city;
const PREFS_MAX = W.jobPreferences.locations + W.jobPreferences.typeOrMode;

export interface CandidateScoringInput {
  user?: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    isEmailVerified?: boolean | null;
  } | null;
  profile: {
    phone?: string | null;
    location?: string | null;
    headline?: string | null;
    bio?: string | null;
    photoStorageKey?: string | null;
    photoUrl?: string | null;
    education?: any;
    experience?: any;
    skills?: string[] | null;
    resumeStorageKey?: string | null;
    projects?: any;
    certifications?: any;
    languages?: any;
    preferredLocations?: string[] | null;
    preferredJobTypes?: string[] | null;
    preferredWorkModes?: string[] | null;
    socialLinks?: any;
    isFresher?: boolean | null;
    videoMode?: string | null;
    videoInterviewStatus?: string | null;
  };
}

@Injectable()
export class CandidateScoringService {
  /**
   * Computes the single authoritative candidate profile completeness score (0-100).
   *
   * Weights live in COMPLETENESS_WEIGHTS (above). Rules per section:
   * - Basic details: name, verified email, 10+ digit phone, city
   * - Education: >= 1 complete entry (institution + degree + valid start/end year)
   * - Work experience: experienced >= 1 entry; fresher >= 1 project/internship
   * - Skills: >= 5 full, 3-4 60%, 1-2 30%
   * - Job preferences: preferred locations, plus job type or work mode
   * - Video: video profile uploaded or AI video interview completed
   */
  calculateScore(input: CandidateScoringInput): ProfileCompletionResult {
    const { user, profile } = input;
    const breakdown: Record<string, SectionScore> = {};

    // 1. Basic details (15 pts)
    let basicScore = 0;
    const basicPending: string[] = [];
    const hasFullName = Boolean(
      (user?.firstName && user.firstName.trim().length >= 1) ||
      (profile as any)?.fullName?.trim(),
    );
    if (hasFullName) basicScore += W.basicDetails.name;
    else basicPending.push('Add your full name');

    const isEmailVerified = Boolean(user?.isEmailVerified);
    if (isEmailVerified) basicScore += W.basicDetails.verifiedEmail;
    else basicPending.push(`Verify your email address (+${W.basicDetails.verifiedEmail}%)`);

    const rawPhone = (profile.phone || '').replace(/\D/g, '');
    const hasValidPhone = rawPhone.length >= 10;
    if (hasValidPhone) basicScore += W.basicDetails.phone;
    else basicPending.push(`Add valid 10-digit mobile number (+${W.basicDetails.phone}%)`);

    const hasCity = Boolean(profile.location && profile.location.trim().length >= 2);
    if (hasCity) basicScore += W.basicDetails.city;
    else basicPending.push(`Add current city (+${W.basicDetails.city}%)`);

    breakdown.basicDetails = {
      score: basicScore,
      max: BASIC_MAX,
      complete: basicScore === BASIC_MAX,
      pending: basicPending,
      hint: `+${BASIC_MAX}% Basic info`,
    };

    // 2. Photo (5 pts)
    const hasPhoto = Boolean(
      (profile.photoStorageKey && profile.photoStorageKey.trim()) ||
        (profile.photoUrl && profile.photoUrl.trim()),
    );
    breakdown.photo = {
      score: hasPhoto ? W.photo : 0,
      max: W.photo,
      complete: hasPhoto,
      pending: hasPhoto ? [] : ['Upload a professional profile photo'],
      hint: `+${W.photo}% Profile photo`,
    };

    // 3. Headline (5 pts: >= 10 chars)
    const hasHeadline = Boolean(
      profile.headline && profile.headline.trim().length >= 10,
    );
    breakdown.headline = {
      score: hasHeadline ? W.headline : 0,
      max: W.headline,
      complete: hasHeadline,
      pending: hasHeadline ? [] : ['Add a descriptive headline (min 10 characters)'],
      hint: `+${W.headline}% Professional headline`,
    };

    // 4. About / Summary (5 pts: >= 20 chars)
    const hasBio = Boolean(profile.bio && profile.bio.trim().length >= 20);
    breakdown.about = {
      score: hasBio ? W.about : 0,
      max: W.about,
      complete: hasBio,
      pending: hasBio ? [] : ['Add an about summary (min 20 characters)'],
      hint: `+${W.about}% About summary`,
    };

    // 5. Education (15 pts: >= 1 complete entry: institution + degree + valid start/end year)
    let educationList: any[] = [];
    if (Array.isArray(profile.education)) {
      educationList = profile.education;
    } else if (typeof profile.education === 'string') {
      try {
        educationList = JSON.parse(profile.education);
      } catch {
        educationList = [];
      }
    }

    const hasCompleteEducation = educationList.some((e) => {
      const inst = (e.institution || '').trim();
      const deg = (e.degree || '').trim();
      if (!inst || !deg) return false;
      // Reject placeholder strings
      const isPlaceholderInst = /^(university\s*\/\s*college|unknown|n\/a|none)$/i.test(inst);
      if (isPlaceholderInst) return false;
      const start = Number(e.startYear);
      const end = Number(e.endYear);
      const hasValidYears =
        !isNaN(start) &&
        !isNaN(end) &&
        start > 1950 &&
        end >= start &&
        end <= new Date().getFullYear() + 10;
      return hasValidYears;
    });

    breakdown.education = {
      score: hasCompleteEducation ? W.education : 0,
      max: W.education,
      complete: hasCompleteEducation,
      pending: hasCompleteEducation ? [] : ['Add education with degree, institution, and years'],
      hint: `+${W.education}% Education`,
    };

    // 6. Work experience OR Fresher with >= 1 project/internship (15 pts)
    const isFresher = Boolean(profile.isFresher);
    let hasExperience = false;

    let expList: any[] = [];
    if (Array.isArray(profile.experience)) {
      expList = profile.experience;
    } else if (typeof profile.experience === 'string') {
      try {
        expList = JSON.parse(profile.experience);
      } catch {
        expList = [];
      }
    }

    let projectList: any[] = [];
    if (Array.isArray(profile.projects)) {
      projectList = profile.projects;
    } else if (typeof profile.projects === 'string') {
      try {
        projectList = JSON.parse(profile.projects);
      } catch {
        projectList = [];
      }
    }

    if (isFresher) {
      // For freshers, 1 real project or internship completes the experience requirement
      const hasProjectOrInternship =
        projectList.some((p) => {
          const t = (p.title || '').trim();
          return t.length >= 3 && !/^(project|academic project|unknown|n\/a)$/i.test(t);
        }) ||
        expList.some((e) => {
          const role = (e.jobTitle || e.title || e.role || '').trim();
          const comp = (e.company || e.organisation || e.organization || '').trim();
          return (
            role.length >= 2 &&
            comp.length >= 2 &&
            !/^(organisation|organization|company|unknown|n\/a)$/i.test(comp)
          );
        });
      hasExperience = hasProjectOrInternship;
    } else {
      // For experienced candidates, >= 1 valid work experience entry required (reject placeholders)
      hasExperience = expList.some((e) => {
        const title = (e.jobTitle || e.title || e.designation || '').trim();
        const comp = (e.company || e.organisation || e.organization || '').trim();
        const isPlaceholderComp = /^(organisation|organization|company|unknown|n\/a)$/i.test(comp);
        const isPlaceholderTitle = /^(unknown|n\/a|title|role)$/i.test(title);
        return title.length >= 2 && !isPlaceholderTitle && comp.length >= 2 && !isPlaceholderComp;
      });
    }

    breakdown.experience = {
      score: hasExperience ? W.experience : 0,
      max: W.experience,
      complete: hasExperience,
      pending: hasExperience
        ? []
        : [isFresher ? 'Add an academic or personal project' : 'Add your work experience'],
      hint: `+${W.experience}% Work experience`,
    };

    // 7. Skills (10 pts: >= 5 skills -> 10, 3-4 -> 6, 1-2 -> 3)
    const validSkills = (profile.skills || []).filter(
      (s) => typeof s === 'string' && s.trim().length > 0,
    );
    let skillsScore = 0;
    if (validSkills.length >= 5) skillsScore = W.skills;
    else if (validSkills.length >= 3) skillsScore = Math.round(W.skills * 0.6);
    else if (validSkills.length >= 1) skillsScore = Math.round(W.skills * 0.3);

    breakdown.skills = {
      score: skillsScore,
      max: W.skills,
      complete: skillsScore === W.skills,
      pending:
        validSkills.length < 5
          ? [`Add ${5 - validSkills.length} more skills (min 5)`]
          : [],
      hint: `+${W.skills}% Key skills`,
    };

    // 8. Resume uploaded (10 pts)
    const hasResume = Boolean(
      profile.resumeStorageKey && profile.resumeStorageKey.trim(),
    );
    breakdown.resume = {
      score: hasResume ? W.resume : 0,
      max: W.resume,
      complete: hasResume,
      pending: hasResume ? [] : ['Upload your resume to secure vault'],
      hint: `+${W.resume}% Resume`,
    };

    // 9. Projects (5 pts: >= 1 valid project with title & description)
    const hasProjects = projectList.some(
      (p) => Boolean(p.title && p.title.trim()),
    );
    breakdown.projects = {
      score: hasProjects ? W.projects : 0,
      max: W.projects,
      complete: hasProjects,
      pending: hasProjects ? [] : [`Add a project (+${W.projects}%)`],
      hint: `+${W.projects}% Projects`,
    };

    // 10. Certifications (3 pts)
    let certList: any[] = [];
    if (Array.isArray(profile.certifications)) {
      certList = profile.certifications;
    } else if (typeof profile.certifications === 'string') {
      try {
        certList = JSON.parse(profile.certifications);
      } catch {
        certList = [];
      }
    }
    const hasCerts = certList.some(
      (c) => Boolean(c.name && c.name.trim()),
    );
    breakdown.certifications = {
      score: hasCerts ? W.certifications : 0,
      max: W.certifications,
      complete: hasCerts,
      pending: hasCerts ? [] : [`Add certifications (+${W.certifications}%)`],
      hint: `+${W.certifications}% Certifications`,
    };

    // 11. Languages (2 pts: >= 1 language)
    let langList: any[] = [];
    if (Array.isArray(profile.languages)) {
      langList = profile.languages;
    } else if (typeof profile.languages === 'string') {
      try {
        langList = JSON.parse(profile.languages);
      } catch {
        langList = [];
      }
    }
    const hasLangs = langList.some(
      (l) => Boolean((typeof l === 'string' ? l : l.name || l.language)?.trim()),
    );
    breakdown.languages = {
      score: hasLangs ? W.languages : 0,
      max: W.languages,
      complete: hasLangs,
      pending: hasLangs ? [] : [`Add known languages (+${W.languages}%)`],
      hint: `+${W.languages}% Languages`,
    };

    // 12. Job preferences (5 pts: Location 3 pts, JobType/WorkMode 2 pts)
    let prefScore = 0;
    const prefPending: string[] = [];
    const hasPrefLocations = Boolean(
      profile.preferredLocations && profile.preferredLocations.length > 0,
    );
    if (hasPrefLocations) prefScore += W.jobPreferences.locations;
    else prefPending.push(`Add preferred job locations (+${W.jobPreferences.locations}%)`);

    const hasPrefTypesOrModes = Boolean(
      (profile.preferredJobTypes && profile.preferredJobTypes.length > 0) ||
        (profile.preferredWorkModes && profile.preferredWorkModes.length > 0),
    );
    if (hasPrefTypesOrModes) prefScore += W.jobPreferences.typeOrMode;
    else prefPending.push(`Select preferred work mode or job type (+${W.jobPreferences.typeOrMode}%)`);

    breakdown.jobPreferences = {
      score: prefScore,
      max: PREFS_MAX,
      complete: prefScore === PREFS_MAX,
      pending: prefPending,
      hint: `+${PREFS_MAX}% Job preferences`,
    };

    // 13. Social links (5 pts: LinkedIn, GitHub, or Portfolio)
    let socialLinksObj: Record<string, string> = {};
    if (profile.socialLinks && typeof profile.socialLinks === 'object') {
      socialLinksObj = profile.socialLinks;
    } else if (typeof profile.socialLinks === 'string') {
      try {
        socialLinksObj = JSON.parse(profile.socialLinks);
      } catch {
        socialLinksObj = {};
      }
    }
    const hasSocialLink = Boolean(
      (socialLinksObj.linkedin && socialLinksObj.linkedin.trim()) ||
        (socialLinksObj.github && socialLinksObj.github.trim()) ||
        (socialLinksObj.portfolio && socialLinksObj.portfolio.trim()) ||
        (socialLinksObj.twitter && socialLinksObj.twitter.trim()),
    );
    breakdown.socialLinks = {
      score: hasSocialLink ? W.socialLinks : 0,
      max: W.socialLinks,
      complete: hasSocialLink,
      pending: hasSocialLink ? [] : [`Add LinkedIn or GitHub link (+${W.socialLinks}%)`],
      hint: `+${W.socialLinks}% Social links`,
    };

    // 14. Video: a video profile OR a completed AI video interview (mutually exclusive modes)
    const hasVideo = profile.videoMode === 'PROFILE' || profile.videoInterviewStatus === 'COMPLETED';
    breakdown.video = {
      score: hasVideo ? W.video : 0,
      max: W.video,
      complete: hasVideo,
      pending: hasVideo ? [] : [`Record a video profile or take the AI interview (+${W.video}%)`],
      hint: `+${W.video}% Video`,
    };

    // Calculate total score
    let totalScore = 0;
    for (const key of Object.keys(breakdown)) {
      totalScore += breakdown[key].score;
    }
    totalScore = Math.min(100, Math.max(0, totalScore));

    // Next milestone
    let nextMilestone: number | null = null;
    if (totalScore < 50) nextMilestone = 50;
    else if (totalScore < 75) nextMilestone = 75;
    else if (totalScore < 100) nextMilestone = 100;

    return {
      score: totalScore,
      breakdown,
      isComplete: totalScore === 100,
      nextMilestone,
    };
  }
}
