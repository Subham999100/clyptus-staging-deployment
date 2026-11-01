// ============================================================
// Clyptus Job Portal - Candidate AI Video Interview
// Shared Helper: Candidate Profile Context Extraction & Normalization
// ============================================================

import { GroundedCandidateContext } from './candidate-ai-interview-ai.service';

/**
 * Extracts and normalizes CandidateProfile data into grounded candidate context.
 * Safely handles JSON arrays for experience, projects, education, certifications.
 * Enforces zero leakage of job or recruiter data.
 */
export function extractGroundedCandidateContext(profile: any): GroundedCandidateContext {
  let experienceSummary = '';
  if (Array.isArray(profile.experience) && profile.experience.length > 0) {
    experienceSummary = profile.experience
      .map((exp: any) => {
        const title = exp.jobTitle || exp.title || '';
        const company = exp.company || exp.employer || '';
        const desc = exp.description || '';
        return `${title} at ${company}: ${desc}`.trim();
      })
      .filter(Boolean)
      .join('; ');
  }

  let projectsSummary = '';
  if (Array.isArray(profile.projects) && profile.projects.length > 0) {
    projectsSummary = profile.projects
      .map((proj: any) => {
        const name = proj.name || proj.title || '';
        const techs = Array.isArray(proj.technologies)
          ? proj.technologies.join(', ')
          : proj.technologies || '';
        const desc = proj.description || '';
        return `${name} (${techs}): ${desc}`.trim();
      })
      .filter(Boolean)
      .join('; ');
  }

  let educationSummary = '';
  if (Array.isArray(profile.education) && profile.education.length > 0) {
    educationSummary = profile.education
      .map((edu: any) => {
        const degree = edu.degree || edu.course || '';
        const inst = edu.institution || edu.university || '';
        return `${degree} from ${inst}`.trim();
      })
      .filter(Boolean)
      .join('; ');
  }

  let certificationsSummary = '';
  if (Array.isArray(profile.certifications) && profile.certifications.length > 0) {
    certificationsSummary = profile.certifications
      .map((cert: any) => {
        const name = cert.name || cert.title || '';
        const issuer = cert.issuer || cert.organization || '';
        return `${name} (${issuer})`.trim();
      })
      .filter(Boolean)
      .join('; ');
  }

  return {
    headline: profile.headline,
    skills: Array.isArray(profile.skills) ? profile.skills : [],
    experienceYears: profile.experienceYears,
    experienceSummary: experienceSummary || null,
    projectsSummary: projectsSummary || null,
    educationSummary: educationSummary || null,
    certificationsSummary: certificationsSummary || null,
    languages: Array.isArray(profile.languages) ? profile.languages : [],
    resumeSnippet: profile.resumeText ? profile.resumeText.slice(0, 4000) : null,
  };
}
