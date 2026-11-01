import {
  findDuplicateQuestion,
  MAX_QUESTIONS_PER_COMPETENCY,
  normalizeQuestionText,
  selectDistinctQuestions,
} from './question-deduplication.helper';

const q = (prompt: string, competency = '') => ({ prompt, competency });

describe('question-deduplication.helper', () => {
  describe('1. exact duplicates', () => {
    it('detects an identical prompt', () => {
      const text = 'What is database indexing and when would you use it?';
      expect(findDuplicateQuestion(q(text), [q(text)])?.reason).toBe('EXACT');
    });

    it('detects a duplicate differing only in case, punctuation and spacing (normalized)', () => {
      const match = findDuplicateQuestion(
        q('  what IS database   indexing, and when would you use it ?? '),
        [q('What is database indexing and when would you use it?')],
      );
      expect(match?.reason).toBe('NORMALIZED');
    });
  });

  describe('2. rephrased duplicates', () => {
    it.each([
      ['What is database indexing?', 'Can you explain what an index is in a database?'],
      ['Explain how React hooks manage state.', 'Describe how state is managed by hooks in React.'],
      [
        'How do you optimise slow PostgreSQL queries?',
        'Tell me about optimising slow queries in PostgreSQL.',
      ],
    ])('flags "%s" vs "%s"', (first, second) => {
      expect(findDuplicateQuestion(q(second), [q(first)])?.reason).toBe('SEMANTIC');
    });

    it('flags the same concept under the same competency with a moderately different wording', () => {
      const match = findDuplicateQuestion(
        q('Why would a service need a database connection pool?', 'Connection Pooling'),
        [q('How does connection pool sizing affect a service database?', 'Connection Pooling')],
      );
      expect(match).not.toBeNull();
    });
  });

  describe('3. similar topic but genuinely different questions', () => {
    it('accepts different aspects of the same technology', () => {
      const accepted = [q('How do you structure modules and dependency injection in NestJS?', 'NestJS Architecture')];
      expect(
        findDuplicateQuestion(
          q('How would you debug intermittent PostgreSQL query timeouts in production?', 'PostgreSQL Performance'),
          accepted,
        ),
      ).toBeNull();
      expect(
        findDuplicateQuestion(
          q('Describe a time a NestJS guard or interceptor caused a subtle bug and how you resolved it.', 'Debugging'),
          accepted,
        ),
      ).toBeNull();
    });
  });

  describe('4. valid follow-up questions', () => {
    it('accepts a deeper trade-off follow-up on an already covered topic', () => {
      const accepted = [q('What is database indexing?', 'Database Indexing')];
      expect(
        findDuplicateQuestion(
          q('What trade-offs would you consider before adding an index to a high-write table?', 'Database Indexing'),
          accepted,
        ),
      ).toBeNull();
    });

    it('rejects the invalid repeat of that same example', () => {
      const accepted = [q('What is database indexing?', 'Database Indexing')];
      expect(
        findDuplicateQuestion(q('Can you explain what an index is in a database?', 'Database Indexing'), accepted),
      ).not.toBeNull();
    });
  });

  describe('competency saturation (topic exhaustion guard)', () => {
    it(`allows at most ${MAX_QUESTIONS_PER_COMPETENCY} questions on one competency`, () => {
      const accepted = [
        q('How would you design a rate limiter for a public API?', 'API Design'),
        q('Which versioning strategy would you pick for a long-lived public REST API?', 'API Design'),
      ];
      const third = q('How should pagination behave for very large result sets exposed by an endpoint?', 'API Design');
      expect(findDuplicateQuestion(third, accepted)?.reason).toBe('COMPETENCY_SATURATED');
      expect(findDuplicateQuestion({ ...third, competency: 'Data Access' }, accepted)).toBeNull();
    });

    it('does not treat the generic fallback competency as a shared topic', () => {
      const accepted = [
        q('How do you review a teammate pull request for security issues?', 'Role Core Competency'),
        q('How would you roll back a failed deployment safely at night?', 'Role Core Competency'),
      ];
      expect(
        findDuplicateQuestion(q('How do you decide what to cache in a read heavy service?', 'Role Core Competency'), accepted),
      ).toBeNull();
    });
  });

  describe('selectDistinctQuestions', () => {
    it('keeps the first of a duplicate pair and compares within the batch', () => {
      const result = selectDistinctQuestions([
        q('What is database indexing?', 'Indexing'),
        q('Explain what an index is in a database.', 'Indexing'),
        q('How do you handle schema migrations without downtime?', 'Migrations'),
      ]);
      expect(result.accepted.map((x) => x.prompt)).toEqual([
        'What is database indexing?',
        'How do you handle schema migrations without downtime?',
      ]);
      expect(result.rejected).toHaveLength(1);
    });

    it('compares against already existing questions', () => {
      const result = selectDistinctQuestions(
        [q('What is database indexing?')],
        [q('Can you explain what an index is in a database?')],
      );
      expect(result.accepted).toHaveLength(0);
    });
  });

  it('normalizeQuestionText strips punctuation and diacritics but keeps tech tokens', () => {
    expect(normalizeQuestionText('Café: Node.js & C#?')).toBe('cafe node.js c#');
  });
});
