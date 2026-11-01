// ============================================================
// Clyptus Job Portal - Candidate AI Interview
// Pure, deterministic duplicate detection for interview questions.
// Used server-side so a repeated question is rejected even when the
// model ignores its prompt instructions.
// ============================================================

export type DuplicateReason = 'EXACT' | 'NORMALIZED' | 'SEMANTIC' | 'SAME_CONCEPT' | 'COMPETENCY_SATURATED';

export interface DedupQuestion {
  prompt: string;
  competency?: string | null;
}

export interface DuplicateMatch {
  reason: DuplicateReason;
  /** Index of the already accepted question that the candidate collides with (-1 when saturated). */
  matchedIndex: number;
  similarity: number;
}

/** Token-set similarity at or above this is the same question reworded. */
export const SEMANTIC_SIMILARITY_THRESHOLD = 0.6;
/** Same competency plus prompt similarity at or above this is the same concept, same expected answer. */
export const SAME_CONCEPT_SIMILARITY_THRESHOLD = 0.34;
/** Smaller prompt must be (almost) contained in the larger one, and have at least this many tokens. */
const CONTAINMENT_MIN_TOKENS = 3;
const CONTAINMENT_THRESHOLD = 0.85;
/** One competency may be probed more than once, but only this many times in one interview. */
export const MAX_QUESTIONS_PER_COMPETENCY = 2;

/** Competency labels the sanitiser substitutes when the model gives none; they carry no topic. */
const GENERIC_COMPETENCIES = new Set(['role core competency']);

// Interview filler and function words that carry no topic information.
const STOPWORDS = new Set(
  (
    'a an the and or but of in on at to for from by with without into onto over under about as is are was were be been being ' +
    'do does did doing done have has had having can could would should will shall may might must i me my we our us you your yours ' +
    'it its this that these those there here what which who whom whose when where why how whether if then than so such ' +
    'tell explain describe walk through talk discuss give share outline summarize summarise elaborate define ' +
    'please briefly detail details example examples specific specifically particular some any each every one ' +
    'ask asked question approach way ways use used using mean means understand understanding know ' +
    'think consider thinking worked work working experience experiences'
  ).split(' '),
);

/** Lower-case, strip punctuation and diacritics, collapse whitespace. */
export function normalizeQuestionText(text: string): string {
  return (text || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s]/g, ' ')
    .replace(/(?<![a-z0-9])\.|\.(?![a-z0-9])/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Very light stemmer: enough to equate index/indexes/indexing and optimise/optimization-style variants. */
function stem(token: string): string {
  let t = token;
  if (t.length > 5 && t.endsWith('ations')) t = t.slice(0, -6);
  else if (t.length > 5 && t.endsWith('ation')) t = t.slice(0, -5);
  else if (t.length > 5 && t.endsWith('ing')) t = t.slice(0, -3);
  else if (t.length > 4 && t.endsWith('ed')) t = t.slice(0, -2);
  else if (t.length > 4 && t.endsWith('es')) t = t.slice(0, -2);
  else if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) t = t.slice(0, -1);
  if (t.length > 3 && t.endsWith('e')) t = t.slice(0, -1);
  return t;
}

/** Topic-bearing stems of a text (stopwords removed, de-duplicated). */
export function contentTokens(text: string): Set<string> {
  const tokens = new Set<string>();
  for (const raw of normalizeQuestionText(text).split(' ')) {
    if (!raw || STOPWORDS.has(raw)) continue;
    const stemmed = stem(raw);
    if (stemmed.length > 1) tokens.add(stemmed);
  }
  return tokens;
}

function intersectionSize(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const token of a) if (b.has(token)) n++;
  return n;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  const inter = intersectionSize(a, b);
  return inter / (a.size + b.size - inter);
}

function containment(a: Set<string>, b: Set<string>): number {
  const smaller = a.size <= b.size ? a : b;
  const larger = smaller === a ? b : a;
  if (smaller.size < CONTAINMENT_MIN_TOKENS) return 0;
  return intersectionSize(smaller, larger) / smaller.size;
}

function competencyKey(competency?: string | null): string | null {
  const normalized = normalizeQuestionText(competency || '');
  if (!normalized || GENERIC_COMPETENCIES.has(normalized)) return null;
  return [...contentTokens(normalized)].sort().join(' ') || normalized;
}

/**
 * Compares one candidate question with the questions already accepted for this interview.
 * Returns the first collision, or null when the question is distinct.
 *
 * A deeper follow-up on the same topic ("trade-offs of adding an index to a high-write table"
 * after "what is an index") shares few content tokens and is therefore NOT a duplicate.
 */
export function findDuplicateQuestion(
  candidate: DedupQuestion,
  accepted: DedupQuestion[],
): DuplicateMatch | null {
  const rawKey = (candidate.prompt || '').trim().toLowerCase();
  const normalized = normalizeQuestionText(candidate.prompt);
  const tokens = contentTokens(candidate.prompt);
  const key = competencyKey(candidate.competency);

  for (let i = 0; i < accepted.length; i++) {
    const other = accepted[i];
    if (rawKey === (other.prompt || '').trim().toLowerCase()) {
      return { reason: 'EXACT', matchedIndex: i, similarity: 1 };
    }
    if (normalized === normalizeQuestionText(other.prompt)) {
      return { reason: 'NORMALIZED', matchedIndex: i, similarity: 1 };
    }
    const otherTokens = contentTokens(other.prompt);
    const similarity = jaccard(tokens, otherTokens);
    if (
      similarity >= SEMANTIC_SIMILARITY_THRESHOLD ||
      containment(tokens, otherTokens) >= CONTAINMENT_THRESHOLD
    ) {
      return { reason: 'SEMANTIC', matchedIndex: i, similarity };
    }
    if (key && key === competencyKey(other.competency) && similarity >= SAME_CONCEPT_SIMILARITY_THRESHOLD) {
      return { reason: 'SAME_CONCEPT', matchedIndex: i, similarity };
    }
  }

  if (key) {
    const sameCompetency = accepted.filter((other) => competencyKey(other.competency) === key).length;
    if (sameCompetency >= MAX_QUESTIONS_PER_COMPETENCY) {
      return { reason: 'COMPETENCY_SATURATED', matchedIndex: -1, similarity: 0 };
    }
  }
  return null;
}

export interface DistinctQuestionsResult<T extends DedupQuestion> {
  accepted: T[];
  rejected: Array<{ question: T; match: DuplicateMatch }>;
}

/** Keeps candidates in order, dropping any that duplicate `existing` or an earlier kept candidate. */
export function selectDistinctQuestions<T extends DedupQuestion>(
  candidates: T[],
  existing: DedupQuestion[] = [],
): DistinctQuestionsResult<T> {
  const accepted: T[] = [];
  const rejected: Array<{ question: T; match: DuplicateMatch }> = [];
  for (const question of candidates) {
    const match = findDuplicateQuestion(question, [...existing, ...accepted]);
    if (match) rejected.push({ question, match });
    else accepted.push(question);
  }
  return { accepted, rejected };
}
