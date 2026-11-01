// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// AIPracticeCard — "AI Interview Practice" promo.
// Illustration: src/assets/dashboard/ai-practice.png (placeholder until added).
// ============================================================

import React from 'react';
import { DashButton } from './ui/DashButton';
import { DashCard } from './ui/DashCard';
import { DashboardImage } from './ui/DashboardImage';
import { NewBadge } from './ui/Pills';

export const AIPracticeCard: React.FC = () => (
  <DashCard aria-labelledby="ai-practice-heading">
    <div className="flex items-center justify-between gap-3">
      <h2 id="ai-practice-heading" className="text-[20px] leading-7 font-bold text-ink">
        AI Interview Practice
      </h2>
      <NewBadge />
    </div>

    <div className="mt-4 flex items-start gap-4">
      <DashboardImage
        fileName="ai-practice.png"
        alt="Illustration of an AI interview practice session"
        className="w-[88px] h-[88px] shrink-0 object-contain"
        placeholderClassName="w-[88px] h-[88px] shrink-0 rounded-full"
      />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] leading-5 text-muted">Practice with AI and get real-time feedback to improve your performance.</p>
        <DashButton to="/candidate/interview" size="lg" fullWidth className="mt-4">
          Start Practice
        </DashButton>
      </div>
    </div>
  </DashCard>
);

export default AIPracticeCard;
