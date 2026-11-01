// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// QuickActions — shortcuts into the profile. "Complete profile" opens the
// first missing section and is hidden once the profile is 100% complete.
// ============================================================

import React from 'react';
import { Link } from 'react-router-dom';
import { Bot, ChevronRight, FileText, Star } from 'lucide-react';
import { useCandidateProfile } from '../../../lib/session';
import { profileSectionHref } from '../profile/profileSections';
import { DashCard, SectionHeader } from './ui/DashCard';
import { IconTile } from './ui/IconTile';
import { getProfileProgress } from './profileChecklist';

interface QuickAction {
  id: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  to: string;
}

export const QuickActions: React.FC = () => {
  const { data: profile } = useCandidateProfile();
  const progress = getProfileProgress(profile);

  const actions: QuickAction[] = [
    ...(progress.isComplete
      ? []
      : [
          {
            id: 'complete-profile',
            title: 'Complete profile',
            description: 'Add missing details to get better job matches',
            icon: <FileText />,
            to: progress.nextStepHref ?? '/candidate/profile',
          },
        ]),
    {
      id: 'job-preferences',
      title: 'Update job preferences',
      description: 'Set your preferred roles and locations',
      icon: <Star />,
      to: profileSectionHref('jobPreferences', true),
    },
    {
      id: 'ai-practice',
      title: 'Practice AI interview',
      description: 'Improve your interview skills',
      icon: <Bot />,
      to: '/candidate/interview',
    },
  ];

  return (
    <DashCard aria-labelledby="quick-actions-heading">
      <SectionHeader id="quick-actions-heading" title="Quick Actions" className="mb-4" />
      <ul className="space-y-3">
        {actions.map((action) => (
          <li key={action.id}>
            <Link
              to={action.to}
              className="group flex items-center gap-4 rounded-[12px] border border-line p-4 transition-colors hover:border-line-strong hover:bg-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
            >
              <IconTile icon={action.icon} size="md" />
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-semibold text-ink">{action.title}</span>
                <span className="block mt-0.5 text-[13px] leading-5 text-muted">{action.description}</span>
              </span>
              <ChevronRight
                className="w-5 h-5 shrink-0 text-action transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
    </DashCard>
  );
};

export default QuickActions;
