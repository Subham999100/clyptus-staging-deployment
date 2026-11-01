// ============================================================
// Clyptus Job Portal - Candidate Portal
// Type Definitions mirroring backend controllers, services & DTOs
// ============================================================

export type UserRole = 'CANDIDATE';

export type ApplicationStage =
  | 'APPLIED'
  | 'SCREENING'
  | 'SHORTLISTED'
  | 'INTERVIEW'
  | 'OFFER'
  | 'HIRED'
  | 'REJECTED'
  | 'WITHDRAWN';

export type WorkMode = 'Remote' | 'Hybrid' | 'On-site';
export type EmploymentType = 'Full-time' | 'Contract' | 'Part-time' | 'Internship' | 'Temporary';

export type SkillProficiency = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';

export interface StructuredSkillItem {
  name: string;
  level?: SkillProficiency;
  years?: number;
}

export type CandidateSkillItem = string | StructuredSkillItem;

export interface CandidateNotification {
  id: string;
  title: string;
  message: string;
  type: 'APPLICATION_STATUS' | 'INTERVIEW_INVITE' | 'JOB_RECOMMENDATION' | 'PROFILE_TIP' | 'SYSTEM' | 'RECRUITER_MESSAGE' | 'OFFER';
  read: boolean;
  createdAt: string;
  link?: string;
  messageId?: string;
  canReply?: boolean;
}

export interface CandidateSavedJob {
  id: string;
  jobId: string;
  title: string;
  companyName: string;
  location: string;
  workMode: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  savedAt: string;
  department?: string;
  /** False when the job was closed/unpublished after being saved. */
  isOpen?: boolean;
  jobStatus?: string;
}

export interface ApplicationTimelineEvent {
  stage: ApplicationStage;
  label: string;
  completedAt?: string;
  current?: boolean;
  notes?: string;
}

export interface CandidateEducationItem {
  id?: string;
  degree?: string;
  institution?: string;
  fieldOfStudy?: string;
  startYear?: number;
  endYear?: number;
  location?: string;
  grade?: string;
  description?: string;
}

export interface CandidateExperienceItem {
  id?: string;
  company?: string;
  jobTitle?: string;
  employmentType?: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  currentJob?: boolean;
  description?: string;
}

export interface CandidateProjectItem {
  id?: string;
  title: string;
  role?: string;
  url?: string;
  description?: string;
  technologies?: string[];
  thumbnailUrl?: string;
}

export interface CandidateCertificationItem {
  id?: string;
  name: string;
  issuingOrg: string;
  issuer?: string;
  issueDate?: string;
  expiryDate?: string;
  credentialId?: string;
  credentialUrl?: string;
  url?: string;
}

/** Design levels are Native/Professional/Conversational/Basic; older records may hold 'Fluent'. */
export type LanguageProficiency = 'Native' | 'Professional' | 'Conversational' | 'Basic';

export interface CandidateLanguageItem {
  name: string;
  proficiency: LanguageProficiency | string;
}

export interface CandidateAccomplishmentItem {
  id?: string;
  title: string;
  description?: string;
  year?: number;
  type?: 'award' | 'medal';
}

export interface CandidateSocialLinks {
  linkedin?: string;
  github?: string;
  portfolio?: string;
  [key: string]: string | undefined;
}

/** Profile summary embedded in /candidate/auth/me and login/register results. */
export interface CandidateProfile {
  id: string;
  phone: string | null;
  headline: string | null;
  bio: string | null;
  location: string | null;
  experienceYears: number | null;
  currentCompany: string | null;
  coverUrl?: string | null;
  openToWork?: boolean | null;
  fromResumeSections?: string[];
  skills: string[];
  education?: CandidateEducationItem[] | null;
  experience?: CandidateExperienceItem[] | null;
  projects?: CandidateProjectItem[] | null;
  certifications?: CandidateCertificationItem[] | null;
  languages?: Array<CandidateLanguageItem | string> | null;
  resumeFileName?: string | null;
  resumeUploadedAt?: string | null;
  visibleToRecruiters?: boolean;
  blockedOrganisations?: string[];
}

export type OnboardingStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETE';
export type VideoInterviewStatus = 'NOT_STARTED' | 'SKIPPED' | 'IN_PROGRESS' | 'COMPLETED';

export type JobSeekingStatus = 'OPEN_TO_WORK' | 'OPEN_TO_OPPORTUNITIES' | 'NOT_LOOKING';

/** One entry of completionBreakdown, as returned by CandidateScoringService. */
export interface CompletionSectionScore {
  score: number;
  max: number;
  complete: boolean;
  pending: string[];
  hint: string;
}

export interface OnboardingStatusResponse {
  onboardingStatus: OnboardingStatus;
  onboardingStep: number;
  videoInterviewStatus: VideoInterviewStatus;
  completionScore: number;
  completionBreakdown: Record<string, CompletionSectionScore>;
  isComplete: boolean;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string | null;
    fullName?: string;
    isEmailVerified: boolean;
  };
  profile: any;
}

export interface CandidateFullProfile {
  id: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string | null;
  fullName: string;
  role: UserRole;
  isEmailVerified: boolean;
  phone: string | null;
  phoneCountryCode?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  isFresher?: boolean;
  photoUrl?: string | null;
  coverUrl?: string | null;
  openToWork?: boolean | null;
  /** Header status pill; openToWork mirrors it on the server. */
  jobSeekingStatus?: JobSeekingStatus;
  fromResumeSections?: string[];
  headline: string | null;
  location: string | null;
  experienceYears: number | null;
  experienceMonths?: number;
  currentJobTitle?: string | null;
  currentCompany: string | null;
  currentSalary?: number | null;
  expectedSalary?: number | null;
  expectedSalaryMax?: number | null;
  noticePeriod?: string | null;
  preferredLocations?: string[];
  preferredJobTypes?: string[];
  preferredWorkModes?: string[];
  targetRoles?: string[];
  willingToRelocate?: boolean;
  relocationCities?: string[];
  skills: Array<string | StructuredSkillItem>;
  bio: string | null;
  education: CandidateEducationItem[];
  experience: CandidateExperienceItem[];
  projects?: CandidateProjectItem[];
  certifications?: CandidateCertificationItem[];
  languages?: Array<CandidateLanguageItem | string>;
  accomplishments?: CandidateAccomplishmentItem[];
  socialLinks?: CandidateSocialLinks;
  resume: CandidateResumeMetadata;
  onboardingStatus?: OnboardingStatus;
  onboardingStep?: number;
  videoInterviewStatus?: VideoInterviewStatus;
  videoMode?: 'NONE' | 'PROFILE' | 'INTERVIEW';
  videoProfile?: any;
  completionScore?: number;
  completionBreakdown?: Record<string, CompletionSectionScore>;
  visibleToRecruiters?: boolean;
  blockedOrganisations?: string[];
  createdAt: string;
  updatedAt: string;
}


export interface CandidateUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string | null;
  fullName?: string;
  role: UserRole;
  isEmailVerified: boolean;
  createdAt?: string;
}

export interface CandidateMeResult {
  id: string;
  email: string;
  firstName: string;
  lastName: string | null;
  fullName?: string;
  role: UserRole;
  isEmailVerified: boolean;
  createdAt: string;
  profile: CandidateProfile | null;
}

export interface CandidateAuthResult {
  accessToken: string;
  user: CandidateUser;
  profile: CandidateProfile;
  sessionId: string;
  expiresAt: string;
}

export interface CandidateResumeMetadata {
  hasResume: boolean;
  fileName: string | null;
  fileSize: number | null;
  mimeType: string | null;
  uploadedAt: string | null;
  hasText?: boolean;
}

export interface CandidateJob {
  id: string;
  title: string;
  companyId: string;
  companyName: string;
  companyLogo: string;
  location: string;
  workMode: WorkMode;
  employmentType: EmploymentType;
  experience: string;
  salary: string;
  skills: string[];
  postedAt: string;
  description: string;
  responsibilities: string[];
  requirements: string[];
  benefits: string[];
  category: string;
  openings: number;
  deadline: string | null;
  status: string;
}

export interface CandidateJobListResult {
  items: CandidateJob[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CandidateJobQueryParams {
  search?: string;
  location?: string;
  workMode?: string;
  employmentType?: string;
  category?: string;
  page?: number;
  limit?: number;
  sort?: string;
}

export interface CandidateApplicationHistory {
  id: string;
  fromStage: ApplicationStage | null;
  toStage: ApplicationStage;
  createdAt: string;
}

export interface CandidateApplication {
  id: string;
  jobId: string;
  jobTitle: string;
  companyName: string;
  companyLogo: string;
  location: string;
  status: ApplicationStage;
  appliedAt: string;
  resume: {
    id: string;
    originalFileName: string;
    status: string;
  } | null;
  history?: CandidateApplicationHistory[];
}

export interface CandidateLoginRequest {
  email: string;
  password: string;
}

export interface CandidateRegisterRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  visibleToRecruiters?: boolean;
}

/**
 * Body of PATCH /candidate/profile. Mirrors UpdateCandidateProfileDto on the backend —
 * the global ValidationPipe silently strips any field not listed there, so only add
 * fields here once the DTO accepts them. Salaries are annual rupees; null clears a value.
 */
export interface UpdateCandidateProfileRequest {
  firstName?: string;
  lastName?: string;
  fullName?: string;
  phone?: string;
  phoneCountryCode?: string;
  isFresher?: boolean;
  coverUrl?: string;
  openToWork?: boolean;
  jobSeekingStatus?: JobSeekingStatus;
  headline?: string;
  location?: string;
  experienceYears?: number;
  experienceMonths?: number;
  currentJobTitle?: string;
  currentCompany?: string;
  currentSalary?: number | null;
  expectedSalary?: number | null;
  expectedSalaryMax?: number | null;
  noticePeriod?: string;
  preferredLocations?: string[];
  preferredJobTypes?: string[];
  preferredWorkModes?: string[];
  targetRoles?: string[];
  willingToRelocate?: boolean;
  relocationCities?: string[];
  skills?: string[];
  bio?: string;
  education?: CandidateEducationItem[];
  experience?: CandidateExperienceItem[];
  projects?: CandidateProjectItem[];
  certifications?: CandidateCertificationItem[];
  languages?: CandidateLanguageItem[];
  accomplishments?: CandidateAccomplishmentItem[];
  socialLinks?: CandidateSocialLinks;
  visibleToRecruiters?: boolean;
  blockedOrganisations?: string[];
}


export interface CreateCandidateApplicationRequest {
  jobId: string;
  resumeId?: string;
  notes?: string;
}

export interface ApiError {
  code?: string;
  message?: string;
  details?: unknown;
  status?: number;
  rawMessages?: string[];
}

// AI Video Interview Types (Milestone 1 Session Foundation)
export type AiInterviewSessionStatus =
  | 'READY'
  | 'IN_PROGRESS'
  | 'COMPLETION_PENDING'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'ABANDONED';

export interface AiInterviewSession {
  id: string;
  status: AiInterviewSessionStatus;
  selectedDurationSeconds: number;
  startedAt: string | null;
  deadlineAt: string | null;
  completedAt: string | null;
  remainingSeconds: number;
  jobId: string | null;
  applicationId: string | null;
  createdAt: string;
  questionsPreparedAt?: string | null;
  questionCount?: number;
}

export interface CreateAiInterviewSessionRequest {
  jobId?: string;
  applicationId?: string;
  durationSeconds?: number;
}

export interface CompleteAiInterviewSessionRequest {
  reason?: 'VOLUNTARY' | 'INTERRUPTED' | 'ABANDONED';
}

export type QuestionCategory =
  | 'TECHNICAL_CORE'
  | 'EXPERIENCE_DEEP_DIVE'
  | 'PROBLEM_SOLVING'
  | 'ROLE_ALIGNMENT';

export interface PreparedQuestion {
  id: string;
  order: number;
  category: QuestionCategory;
  prompt: string;
  competency: string;
  groundingContext: string;
}

export interface PreparedQuestionPlan {
  sessionId: string;
  preparedAt: string;
  durationSeconds: number;
  targetQuestionCount: number;
  questions: PreparedQuestion[];
}

export interface PrepareQuestionsResponse {
  sessionId: string;
  status: AiInterviewSessionStatus;
  questionsPreparedAt: string;
  questionPlan: PreparedQuestionPlan;
}

// Milestone 3A: Voice Answer & Adaptive Follow-Up Types
export interface ActiveQuestionDetails {
  id: string;
  order: number;
  category: QuestionCategory;
  prompt: string;
  competency: string;
  groundingContext: string;
  isFollowUp: boolean;
  parentQuestionId: string | null;
}

export interface ProgressMetadata {
  currentQuestionIndex: number;
  totalRootQuestions: number;
  totalQuestionsAsked: number;
  maxQuestionCap: number;
  canRetry: boolean;
}

export interface CurrentQuestionResponse {
  sessionId: string;
  status: AiInterviewSessionStatus;
  remainingSeconds: number;
  question: ActiveQuestionDetails | null;
  progress: ProgressMetadata;
  isFinished: boolean;
  message?: string;
}

export interface SubmitAnswerResponse {
  id: string;
  sessionId: string;
  questionId: string;
  submissionToken: string;
  status: 'RECEIVED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  acceptedAt: string;
  nextQuestion: ActiveQuestionDetails | null;
  isInterviewSubmitted: boolean;
  message: string;
}

export interface AiInterviewAnswerSubmissionStatus {
  id: string;
  sessionId: string;
  questionId: string;
  submissionToken: string;
  status: 'RECEIVED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  safeErrorCode: string | null;
  acceptedAt: string;
  completedAt: string | null;
}

export interface SubmitAiInterviewAnswerRequest {
  questionId: string;
  submissionToken: string;
  audio: Blob | File;
}

// Milestone 3A + 3B + 3C: AI Interview Recording Types
export type AiInterviewRecordingStatus =
  | 'INITIALIZED'
  | 'UPLOADING'
  | 'COMPLETED'
  | 'FAILED'
  | 'EXPIRED'
  | 'DELETED';

export interface AiInterviewRecordingResponse {
  id: string;
  aiInterviewSessionId: string;
  status: AiInterviewRecordingStatus;
  mimeType: string;
  confirmedSizeBytes: number | null;
  durationSeconds: number | null;
  expiresAt: string | null;
  playbackUrl: string | null;
  playbackUrlExpiresInSeconds: number | null;
  uploadUrl?: string;
  uploadUrlExpiresAt?: string;
  consentGiven: boolean;
  consentVersion: string;
  consentGivenAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface InitializeAiInterviewRecordingRequest {
  consentGiven: boolean;
  consentVersion?: string;
  mimeType: string;
  expectedSizeBytes?: number;
}

export interface SignAiInterviewRecordingUploadRequest {
  /** Exact byte length of the recorded blob (signed into the presigned PUT). */
  expectedSizeBytes: number;
  /** Exact Content-Type the PUT will send. */
  mimeType: string;
}

export interface CompleteAiInterviewRecordingRequest {
  expectedSizeBytes?: number;
  durationSeconds?: number;
}
export interface AbortAiInterviewRecordingRequest {
  reason?: string;
}

// Milestone 4A: Candidate AI Interview Improvement Report Types
export type AiInterviewMode = 'RESUME_ONLY' | 'RECRUITER_L1';
export type AiInterviewAssessmentStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface CandidateImprovementQuestionFeedback {
  questionId: string;
  competency: string;
  constructiveFeedback: string;
}

export interface CandidateImprovementReportResponse {
  sessionId: string;
  mode: AiInterviewMode;
  status: AiInterviewAssessmentStatus;
  headlineSummary?: string | null;
  strengths?: string[];
  skillsToImprove?: string[];
  learningRecommendations?: string[];
  nextSteps?: string[];
  questionFeedback?: CandidateImprovementQuestionFeedback[];
  evaluatedAt?: string | Date | null;
}



// Milestone 2: Shareable recruiter AI interview links
export type AiInterviewLinkUnavailableReason = 'EXPIRED' | 'REVOKED' | 'CLOSED' | 'ALREADY_CLAIMED' | 'ALREADY_USED';

export interface AiInterviewLinkPreview {
  title: string;
  organisationName: string | null;
  durationSeconds: number;
  expiresAt: string;
  availability: 'AVAILABLE' | 'UNAVAILABLE';
  reason: AiInterviewLinkUnavailableReason | null;
}

export type CandidateAiInterviewInvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED';

export interface CandidateAiInterviewInvitation {
  id: string;
  status: CandidateAiInterviewInvitationStatus;
  jobTitle: string;
  organisationName: string | null;
  selectedDurationSeconds: number;
  expiresAt: string;
  createdAt: string;
  respondedAt: string | null;
  aiInterviewSessionId?: string | null;
  /** Interview session status once accepted (inbox listing only). */
  interviewStatus?: AiInterviewSessionStatus | null;
}

export interface CandidateLinkClaimResponse extends CandidateAiInterviewInvitation {
  claimedAt: string | null;
  aiInterviewSessionId: string | null;
}

export interface AcceptAiInterviewInvitationResponse extends CandidateAiInterviewInvitation {
  aiInterviewSessionId: string;
  session: AiInterviewSession;
}
