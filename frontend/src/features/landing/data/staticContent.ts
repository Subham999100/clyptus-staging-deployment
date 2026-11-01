// ============================================================
// Clyptus Landing Page - Static Presentation Content
// Legitimate static presentation metadata (Indian regional tech hubs
// and platform editorial FAQ copy).
// Strictly distinct from dynamic business data (jobs, companies, live metrics)
// which are fetched exclusively from live backend database endpoints.
// ============================================================

import { City, FaqItem } from '../types';

/**
 * 12 Indian technology hubs for regional location filtering and map discovery.
 * Legitimate static presentation taxonomy.
 */
export const STATIC_INDIAN_CITIES: City[] = [
  { id: 'bengaluru', name: 'Bengaluru', state: 'Karnataka' },
  { id: 'hyderabad', name: 'Hyderabad', state: 'Telangana' },
  { id: 'pune', name: 'Pune', state: 'Maharashtra' },
  { id: 'mumbai', name: 'Mumbai', state: 'Maharashtra' },
  { id: 'delhi-ncr', name: 'Delhi NCR', state: 'Delhi / Haryana / UP' },
  { id: 'chennai', name: 'Chennai', state: 'Tamil Nadu' },
  { id: 'kolkata', name: 'Kolkata', state: 'West Bengal' },
  { id: 'ahmedabad', name: 'Ahmedabad', state: 'Gujarat' },
  { id: 'kochi', name: 'Kochi', state: 'Kerala' },
  { id: 'jaipur', name: 'Jaipur', state: 'Rajasthan' },
  { id: 'chandigarh', name: 'Chandigarh', state: 'Punjab / Haryana' },
  { id: 'indore', name: 'Indore', state: 'Madhya Pradesh' },
];

/**
 * Platform editorial FAQ content explaining candidate features and data privacy.
 * Legitimate static presentation content.
 */
export const STATIC_PLATFORM_FAQS: FaqItem[] = [
  {
    id: 'faq-1',
    question: 'Can I upload my resume?',
    answer: 'Yes! You can upload standard PDF, DOC, or DOCX formats up to 8MB. Our ATS analyzer extracts key competencies, parses your career history, and creates an ATS-optimized profile without losing your design integrity.',
  },
  {
    id: 'faq-2',
    question: 'Can I track my applications?',
    answer: 'Every application submitted through Clyptus features transparent 5-stage status tracking: Applied, Screening, Technical Interview, Final Round, and Offer. You receive real-time notifications whenever a hiring team reviews your profile.',
  },
  {
    id: 'faq-3',
    question: 'How do job recommendations work?',
    answer: 'Our recommendation engine calculates mutual fit scores by analyzing verified competencies, preferred work modes, salary bands, and career trajectory goals rather than surface-level keyword matching.',
  },
  {
    id: 'faq-4',
    question: 'How is the ATS score calculated?',
    answer: 'Your ATS score assesses your resume across four fundamental pillars: Keyword Alignment, Parsing Compatibility, Quantified Impact Metrics, and Typography/Readability. We provide deterministic actionable suggestions to maximize recruiter visibility.',
  },
  {
    id: 'faq-5',
    question: 'Is the AI video interview mandatory?',
    answer: 'No, the AI video interview is entirely optional. However, candidates who complete the 15-minute verification showcase earn an "Interview-Verified" badge, which yields up to 3x higher profile views from verified recruiters.',
  },
  {
    id: 'faq-6',
    question: 'How does map-based discovery work?',
    answer: 'Our interactive India map clusters active opportunities geographically across 12 major engineering hubs. You can filter by role category, remote/hybrid flexibility, and compensation to explore regional hiring momentum.',
  },
  {
    id: 'faq-7',
    question: 'Is Clyptus free for candidates?',
    answer: 'Yes, Clyptus is 100% free for all job seekers. You will never be charged for creating an account, running resume reviews, applying to jobs, or engaging with hiring teams.',
  },
  {
    id: 'faq-8',
    question: 'Is my data private?',
    answer: 'We adhere strictly to DPDP (Digital Personal Data Protection Act) and GDPR principles. Your email, phone, and resume documents remain confidential and are only shared with organizations you explicitly apply to or approve.',
  },
];
