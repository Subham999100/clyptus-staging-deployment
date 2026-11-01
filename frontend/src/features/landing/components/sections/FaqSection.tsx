// ============================================================
// Clyptus Landing Page - Section: Frequently Asked Questions
// FAQ pill + 2-tone heading, "View all FAQs" link, 2-column rounded
// accordion cards with peach "+" buttons, soft decorative background.
// ============================================================

import React, { useState } from 'react';
import { Plus, Minus, ArrowRight } from 'lucide-react';
import { FaqItem } from '../../types';

interface FaqSectionProps {
  faqs?: FaqItem[];
}

const NAVY = '#0B1437';
const ORANGE = '#FF5314';

const referenceFaqs = [
  {
    id: 'faq-1',
    question: 'How do I create an account on Clyptus?',
    answer:
      'Click the "Get Started" or "Register" button at the top of the page. You can create a free candidate profile in less than 2 minutes using your email. Once registered, you can upload your resume, receive tailored job matches, and apply directly to verified companies.',
    column: 1,
  },
  {
    id: 'faq-2',
    question: 'Is Clyptus free to use?',
    answer:
      'Yes, Clyptus is 100% free for all job seekers. Candidates are never charged for creating an account, browsing open roles, running ATS resume analyses, taking mock interviews, or applying directly to hiring companies.',
    column: 1,
  },
  {
    id: 'faq-3',
    question: 'Can I apply to jobs directly on the platform?',
    answer:
      'Yes! Every job on Clyptus is posted by verified companies and recruiters. When you click "Apply Now", your candidate profile and ATS-optimized resume are sent directly to the employer\'s hiring team, with transparent stage tracking.',
    column: 1,
  },
  {
    id: 'faq-4',
    question: 'How does the resume review feature work?',
    answer:
      'Our ATS resume review evaluates your resume against modern recruitment parsing algorithms across four key pillars: keyword alignment with target roles, parsing format compatibility, quantified project impact, and readability. You receive an instant score and actionable suggestions.',
    column: 2,
  },
  {
    id: 'faq-5',
    question: 'Do you have remote jobs?',
    answer:
      'Yes, Clyptus features hundreds of remote and hybrid roles across engineering, product, design, and data. You can filter directly by "Remote" or "Hybrid" in the search bar to find positions that offer flexible work arrangements.',
    column: 2,
  },
  {
    id: 'faq-6',
    question: 'How can employers post a job?',
    answer:
      'Employers and recruitment teams can access our Employer Portal via the "For Employers" link in the navigation or footer. We provide verified hiring pipelines, automated candidate matching, and collaborative interview tracking.',
    column: 2,
  },
];

export const FaqSection: React.FC<FaqSectionProps> = () => {
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());

  const toggle = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderCard = (faq: (typeof referenceFaqs)[number]) => {
    const isOpen = openIds.has(faq.id);
    return (
      <div
        key={faq.id}
        className="rounded-[18px] bg-white border border-[#EDF0F6] shadow-[0_4px_18px_rgba(15,23,42,0.045)] overflow-hidden text-left transition-shadow hover:shadow-[0_8px_26px_rgba(15,23,42,0.07)]"
      >
        <button
          type="button"
          onClick={() => toggle(faq.id)}
          aria-expanded={isOpen}
          className="w-full min-h-[66px] pl-[25px] pr-[21px] py-3 flex items-center justify-between gap-4 text-left bg-transparent focus:outline-none cursor-pointer"
        >
          <span className="text-[16px] sm:text-[17.5px] leading-snug" style={{ color: NAVY, fontWeight: 600 }}>
            {faq.question}
          </span>
          <span className="shrink-0 w-10 h-10 rounded-full bg-[#FFEBDD] inline-flex items-center justify-center">
            {isOpen ? (
              <Minus className="w-[18px] h-[18px]" style={{ color: ORANGE }} strokeWidth={2.6} />
            ) : (
              <Plus className="w-[18px] h-[18px]" style={{ color: ORANGE }} strokeWidth={2.6} />
            )}
          </span>
        </button>

        <div className={`grid transition-all duration-300 ease-out ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
          <div className="overflow-hidden">
            <p className="m-0 px-[25px] pb-5 pt-0 text-[14px] leading-relaxed text-[#52607A] font-normal max-w-[92%]">
              {faq.answer}
            </p>
          </div>
        </div>
      </div>
    );
  };

  const col1 = referenceFaqs.filter((f) => f.column === 1);
  const col2 = referenceFaqs.filter((f) => f.column === 2);

  return (
    <section id="faq" className="relative overflow-hidden bg-[#FBFCFE] scroll-mt-16 pt-[60px] pb-[60px]">
      {/* Decorative background */}
      <div
        className="absolute -left-[180px] -top-[260px] w-[560px] h-[560px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(226,235,252,0.85) 0%, rgba(236,242,253,0.6) 60%, rgba(244,247,254,0.2) 100%)' }}
      />
      <div
        className="absolute -right-[160px] -top-[300px] w-[600px] h-[560px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle at 30% 70%, rgba(255,226,205,0.7) 0%, rgba(255,238,224,0.55) 60%, rgba(255,246,238,0.2) 100%)' }}
      />
      <svg
        className="hidden lg:block absolute left-4 top-[88px] pointer-events-none"
        width="100"
        height="86"
        viewBox="0 0 100 86"
        aria-hidden="true"
      >
        {[0, 1, 2, 3].map((r) =>
          [0, 1, 2, 3, 4].map((c) => (
            <circle key={`${r}-${c}`} cx={4 + c * 20} cy={4 + r * 25} r="1.7" fill="#FF6A2B" opacity={0.35 + 0.15 * ((r + c) % 3)} />
          ))
        )}
      </svg>

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="relative flex flex-col items-center text-center mb-[34px]">


          <h2
            className="mt-[14px] text-[30px] sm:text-[36px] lg:text-[41px] leading-[1.15]"
            style={{ color: NAVY, fontWeight: 800, letterSpacing: '-0.02em' }}
          >
            <span className="sr-only">Frequently Asked Questions</span>
            <span aria-hidden="true">
              Frequently Asked <span style={{ color: ORANGE }}>Questions</span>
            </span>
          </h2>

          <a
            href="#faq"
            onClick={(e) => {
              e.preventDefault();
              setOpenIds(new Set(referenceFaqs.map((f) => f.id)));
            }}
            className="mt-3 lg:mt-0 lg:absolute lg:right-[1.5%] lg:bottom-[10px] inline-flex items-center gap-2 text-[15px] font-semibold hover:opacity-80 transition-opacity text-decoration-none"
            style={{ color: ORANGE }}
          >
            View all FAQs <ArrowRight className="w-4 h-4" strokeWidth={2.2} />
          </a>
        </div>

        {/* 2-column accordion */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-[29px] gap-y-3 items-start">
          <div className="flex flex-col gap-3">{col1.map(renderCard)}</div>
          <div className="flex flex-col gap-3">{col2.map(renderCard)}</div>
        </div>
      </div>
    </section>
  );
};