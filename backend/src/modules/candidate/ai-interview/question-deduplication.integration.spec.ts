// ============================================================
// Practice interview repetition fix: end-to-end behaviour with a deterministic mocked provider
// and an in-memory session store. No network, no real database.
// ============================================================

import { BadGatewayException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AiInterviewMode, AiInterviewSessionStatus, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import {
  MAX_QUESTION_GENERATION_ATTEMPTS,
  PreparedQuestionPlan,
} from './candidate-ai-interview.constants';
import { CandidateAiInterviewAiService, GroundedCandidateContext } from './candidate-ai-interview-ai.service';
import { CandidateAiInterviewService } from './candidate-ai-interview.service';
import { findDuplicateQuestion } from './question-deduplication.helper';
import { SPEECH_TO_TEXT_PROVIDER } from './speech-to-text-provider.interface';

type Raw = { category: string; prompt: string; competency: string };
const raw = (prompt: string, competency: string, category = 'TECHNICAL_CORE'): Raw => ({ category, prompt, competency });

const Q = {
  index: raw('What is database indexing?', 'Database Indexing'),
  indexRepeat: raw('Can you explain what an index is in a database?', 'Database Indexing'),
  indexExact: raw('What is database indexing?', 'Database Indexing'),
  indexFollowUp: raw(
    'What trade-offs would you consider before adding an index to a high-write table?',
    'Database Indexing',
    'PROBLEM_SOLVING',
  ),
  nest: raw('How do you structure modules and dependency injection in a NestJS application?', 'NestJS Architecture'),
  payment: raw('Walk me through the idempotency design of the payment gateway you built.', 'Payment Gateway', 'EXPERIENCE_DEEP_DIVE'),
  timeouts: raw('How would you debug intermittent PostgreSQL query timeouts in production?', 'PostgreSQL Performance', 'PROBLEM_SOLVING'),
  caching: raw('Which data would you cache in front of a read-heavy API, and how would you invalidate it?', 'Caching Strategy'),
  testing: raw('How do you decide what to cover with integration tests versus unit tests?', 'Testing Strategy', 'ROLE_ALIGNMENT'),
  incident: raw('Describe how you would run an incident review after a failed deployment.', 'Incident Response', 'ROLE_ALIGNMENT'),
  queue: raw('When would you move work onto a background queue instead of handling it in the request?', 'Async Processing'),
  auth: raw('How do you protect refresh tokens against theft in a browser based app?', 'Authentication Security'),
};

const candidate: GroundedCandidateContext = {
  headline: 'Backend Engineer',
  skills: ['TypeScript', 'NestJS', 'PostgreSQL'],
  experienceYears: 5,
  experienceSummary: 'Backend engineer at Acme',
  projectsSummary: 'Payment gateway',
  resumeSnippet: 'Backend developer',
};

describe('Practice interview question repetition', () => {
  const originalEnv = process.env;
  let ai: CandidateAiInterviewAiService;
  let fetchMock: jest.Mock;
  let sentPrompts: string[];

  /** Each scripted response is one provider call; extra calls fail the test loudly. */
  function scriptProvider(...responses: Raw[][]) {
    sentPrompts = [];
    let call = 0;
    fetchMock = jest.fn().mockImplementation(async (_url: string, opts: any) => {
      sentPrompts.push(JSON.parse(opts.body).contents[0].parts[0].text);
      const questions = responses[Math.min(call++, responses.length - 1)];
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ questions }) }] } }],
        }),
      };
    });
    global.fetch = fetchMock as any;
  }

  const assertNoDuplicates = (plan: PreparedQuestionPlan) => {
    plan.questions.forEach((question, i) => {
      expect(findDuplicateQuestion(question, plan.questions.slice(0, i))).toBeNull();
    });
  };

  beforeEach(async () => {
    process.env = { ...originalEnv, GEMINI_API_KEY: 'test_key_value_12345' };
    const module = await Test.createTestingModule({ providers: [CandidateAiInterviewAiService] }).compile();
    ai = module.get(CandidateAiInterviewAiService);
    jest.spyOn((ai as any).logger, 'warn').mockImplementation(() => undefined);
    jest.spyOn((ai as any).logger, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  describe('generator (mocked AI responses)', () => {
    it('1. drops an exact duplicate and requests only the shortfall', async () => {
      scriptProvider(
        [Q.index, Q.indexExact, Q.nest, Q.payment, Q.timeouts], // target 5 for 900s
        [Q.caching],
      );
      const plan = await ai.generateResumeOnlyQuestionPlan('s1', 900, candidate);
      expect(plan.questions).toHaveLength(5);
      expect(new Set(plan.questions.map((x) => x.prompt)).size).toBe(5);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      assertNoDuplicates(plan);
    });

    it('2. replaces a rephrased duplicate and tells the model what is already covered', async () => {
      scriptProvider([Q.index, Q.indexRepeat, Q.nest, Q.payment], [Q.timeouts]); // target 4 for 600s
      const plan = await ai.generateResumeOnlyQuestionPlan('s1', 600, candidate);
      expect(plan.questions.map((x) => x.prompt)).toEqual([
        Q.index.prompt,
        Q.nest.prompt,
        Q.payment.prompt,
        Q.timeouts.prompt,
      ]);
      // The replacement prompt carries the covered questions and the no-repeat instruction.
      expect(sentPrompts[0]).toContain('NO REPETITION & COVERAGE');
      expect(sentPrompts[0]).not.toContain('ALREADY COVERED');
      expect(sentPrompts[1]).toContain('ALREADY COVERED');
      expect(sentPrompts[1]).toContain(Q.index.prompt);
      assertNoDuplicates(plan);
    });

    it('3. keeps similar-topic questions that are genuinely different', async () => {
      scriptProvider([Q.nest, Q.timeouts, Q.payment]); // target 3 for 300s
      const plan = await ai.generateResumeOnlyQuestionPlan('s1', 300, candidate);
      expect(plan.questions).toHaveLength(3);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('4. accepts a valid deeper follow-up and still rejects its invalid repeat', async () => {
      scriptProvider([Q.index, Q.indexRepeat, Q.indexFollowUp]); // target 3
      const plan = await ai.generateResumeOnlyQuestionPlan('s1', 300, candidate);
      expect(plan.questions.map((x) => x.prompt)).toEqual([Q.index.prompt, Q.indexFollowUp.prompt]);
    });

    it('9. a long interview with limited resume content shortens the plan instead of repeating', async () => {
      // 8 requested; the model can only ever produce 6 distinct topics and keeps echoing them.
      const six = [Q.index, Q.nest, Q.payment, Q.timeouts, Q.caching, Q.testing];
      scriptProvider(
        [...six, Q.indexRepeat, Q.indexExact, Q.indexRepeat],
        [Q.indexRepeat, Q.nest, Q.indexExact],
        [Q.indexRepeat, Q.indexExact, Q.nest],
      );
      const plan = await ai.generateResumeOnlyQuestionPlan('s1', 1500, candidate);
      expect(plan.targetQuestionCount).toBe(8);
      expect(plan.questions).toHaveLength(6);
      expect(plan.questions.map((x) => x.id)).toEqual(['q_1', 'q_2', 'q_3', 'q_4', 'q_5', 'q_6']);
      expect(plan.questions.map((x) => x.order)).toEqual([1, 2, 3, 4, 5, 6]);
      assertNoDuplicates(plan);
    });

    it('10. topic exhaustion is bounded: never more than the attempt budget of provider calls', async () => {
      scriptProvider([Q.index, Q.nest, Q.payment, Q.timeouts], [Q.index], [Q.indexRepeat], [Q.indexExact]);
      await ai.generateResumeOnlyQuestionPlan('s1', 900, candidate); // target 5, minimum 3
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(MAX_QUESTION_GENERATION_ATTEMPTS);
      expect(fetchMock).toHaveBeenCalledTimes(MAX_QUESTION_GENERATION_ATTEMPTS);
    });

    it('10b. fails clearly (no filler, no repeats) when fewer than the minimum distinct questions exist', async () => {
      scriptProvider([Q.index, Q.indexRepeat, Q.indexExact, Q.indexRepeat]); // target 4 (600s), minimum 2
      await expect(ai.generateResumeOnlyQuestionPlan('s1', 600, candidate)).rejects.toThrow(BadGatewayException);
      expect(fetchMock).toHaveBeenCalledTimes(MAX_QUESTION_GENERATION_ATTEMPTS);
    });

    it('keeps accepted questions when a replacement call fails after the first call', async () => {
      scriptProvider([Q.index, Q.indexRepeat, Q.nest, Q.payment]); // 600s => 4 requested, 3 distinct, minimum 2
      const firstCall = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementationOnce(firstCall).mockResolvedValueOnce({ ok: false, status: 503 });
      const plan = await ai.generateResumeOnlyQuestionPlan('s1', 600, candidate);
      expect(plan.questions).toHaveLength(3);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('applies the same protection to recruiter (job) plans', async () => {
      scriptProvider([Q.index, Q.indexRepeat, Q.nest], [Q.timeouts]);
      const plan = await ai.generateJobOnlyQuestionPlan('s1', 300, {
        title: 'Backend Engineer',
        description: 'Build APIs',
        requiredSkills: ['TypeScript'],
        preferredSkills: [],
      });
      expect(plan.questions).toHaveLength(3);
      assertNoDuplicates(plan);
    });
  });

  describe('progression with an in-memory session store (real service, real generator)', () => {
    const profile = {
      id: 'cp_1',
      userId: 'u1',
      headline: 'Backend Engineer',
      skills: ['TypeScript', 'NestJS', 'PostgreSQL'],
      experienceYears: 5,
      resumeText: 'Backend developer with NestJS and PostgreSQL experience.',
      experience: [],
      projects: [],
      education: [],
    };
    const actor: any = { userId: 'u1', sessionId: 'x', email: 'a@b.c', role: UserRole.CANDIDATE, permissions: [] };
    let store: any;
    let svc: CandidateAiInterviewService;

    const matches = (row: any, where: any): boolean =>
      Object.entries(where).every(([key, cond]: [string, any]) => {
        if (cond && typeof cond === 'object' && 'equals' in cond) {
          return cond.equals === Prisma.DbNull ? row[key] == null : row[key] === cond.equals;
        }
        return row[key] === cond;
      });

    beforeEach(async () => {
      store = {
        id: 'sess',
        candidateProfileId: 'cp_1',
        jobId: null,
        applicationId: null,
        mode: AiInterviewMode.RESUME_ONLY,
        jobSnapshot: null,
        status: AiInterviewSessionStatus.READY,
        selectedDurationSeconds: 300,
        startedAt: null,
        deadlineAt: null,
        completedAt: null,
        questionPlan: null,
        questionsPreparedAt: null,
        sessionProgression: null,
        progressionVersion: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const prisma = {
        user: { findUnique: jest.fn().mockResolvedValue({ id: 'u1', role: UserRole.CANDIDATE, candidateProfile: profile }) },
        aiInterviewSession: {
          findUnique: jest.fn().mockImplementation(async () => ({ ...store })),
          updateMany: jest.fn().mockImplementation(async ({ where, data }: any) => {
            // Atomic compare-and-swap, as PostgreSQL would apply it.
            if (!matches(store, where)) return { count: 0 };
            for (const [key, value] of Object.entries<any>(data)) {
              store[key] = value && typeof value === 'object' && 'increment' in value ? store[key] + value.increment : value;
            }
            return { count: 1 };
          }),
        },
      };
      const module = await Test.createTestingModule({
        providers: [
          CandidateAiInterviewService,
          { provide: PrismaService, useValue: prisma },
          { provide: CandidateAiInterviewAiService, useValue: ai },
          { provide: SPEECH_TO_TEXT_PROVIDER, useValue: { isConfigured: () => true, transcribe: jest.fn() } },
        ],
      }).compile();
      svc = module.get(CandidateAiInterviewService);
      jest.spyOn((svc as any).logger, 'log').mockImplementation(() => undefined);
      jest.spyOn((svc as any).logger, 'warn').mockImplementation(() => undefined);
    });

    const start = () => {
      store.status = AiInterviewSessionStatus.IN_PROGRESS;
      store.startedAt = new Date();
      store.deadlineAt = new Date(Date.now() + 300_000);
    };

    it('5. a page refresh re-reads the frozen plan and restores the same active question', async () => {
      scriptProvider([Q.index, Q.indexRepeat, Q.nest, Q.payment], [Q.timeouts]);
      const prepared = await svc.prepareQuestions(actor, 'sess');
      start();
      const before = await svc.getCurrentQuestion(actor, 'sess');
      const afterRefresh = await svc.getCurrentQuestion(actor, 'sess');
      const refetched = await svc.getQuestions(actor, 'sess');

      expect(afterRefresh.question?.id).toBe(before.question?.id);
      expect(afterRefresh.question?.prompt).toBe(before.question?.prompt);
      expect(refetched.questionPlan).toEqual(prepared.questionPlan);
      assertNoDuplicates(refetched.questionPlan);
    });

    it('6. a network retry of prepare returns the stored plan without generating new questions', async () => {
      scriptProvider([Q.index, Q.nest, Q.payment]);
      const first = await svc.prepareQuestions(actor, 'sess');
      const retry = await svc.prepareQuestions(actor, 'sess');
      expect(retry.questionPlan).toEqual(first.questionPlan);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('7. concurrent prepare requests share one generation and one persisted plan', async () => {
      scriptProvider([Q.index, Q.indexRepeat, Q.nest, Q.payment], [Q.timeouts]);
      const results = await Promise.all([
        svc.prepareQuestions(actor, 'sess'),
        svc.prepareQuestions(actor, 'sess'),
        svc.prepareQuestions(actor, 'sess'),
      ]);
      expect(fetchMock).toHaveBeenCalledTimes(2); // 1 initial + 1 shortfall, once for all callers
      results.forEach((r) => expect(r.questionPlan).toEqual(results[0].questionPlan));
      assertNoDuplicates(store.questionPlan);
    });

    it('7b. concurrent progression initialisation cannot create two different progressions', async () => {
      scriptProvider([Q.index, Q.nest, Q.payment]);
      await svc.prepareQuestions(actor, 'sess');
      start();
      const [a, b] = await Promise.all([svc.getCurrentQuestion(actor, 'sess'), svc.getCurrentQuestion(actor, 'sess')]);
      expect(a.question?.id).toBe('q_1');
      expect(b.question?.id).toBe('q_1');
      expect(store.sessionProgression.completedQuestionIds).toEqual([]);
    });

    it('8. resuming an interrupted interview continues at the saved question and never revisits a completed one', async () => {
      scriptProvider([Q.index, Q.nest, Q.payment]);
      await svc.prepareQuestions(actor, 'sess');
      start();
      await svc.getCurrentQuestion(actor, 'sess');
      // Simulate q_1 accepted and the browser closing, then reopening.
      store.sessionProgression = { ...store.sessionProgression, completedQuestionIds: ['q_1'], currentQuestionId: 'q_2' };
      store.progressionVersion += 1;

      const resumed = await svc.getCurrentQuestion(actor, 'sess');
      const resumedAgain = await svc.getCurrentQuestion(actor, 'sess');
      expect(resumed.question?.id).toBe('q_2');
      expect(resumedAgain.question?.id).toBe('q_2');
      expect(resumed.question?.prompt).not.toBe(Q.index.prompt);
      expect(resumed.progress.totalRootQuestions).toBe(3);
    });
  });
});
