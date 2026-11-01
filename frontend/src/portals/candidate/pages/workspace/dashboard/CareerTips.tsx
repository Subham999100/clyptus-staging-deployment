// ============================================================
// Clyptus Job Portal - Candidate Dashboard
// CareerTips — "Career Tips for You", three article cards. Data is mocked
// (see dashboardApi); there are no tip pages yet, so the links show a
// "coming soon" toast. With no tips (production for now) the section is
// left out rather than showing an empty card.
// ============================================================

import React from 'react';
import { ArrowRight } from 'lucide-react';
import { toast } from '@/portals/org/ui/toast';
import { Skeleton } from '../../../components/CardStates';
import { TextButton } from './ui/DashButton';
import { DashCard, SectionHeader } from './ui/DashCard';
import { DashboardImage } from './ui/DashboardImage';
import { SectionError } from './ui/SectionStates';
import { CareerTip, useCareerTips } from './dashboardApi';

const comingSoon = () => toast.info('Career tips are coming soon.');

const TipCard: React.FC<{ tip: CareerTip }> = ({ tip }) => {
  const titleId = `career-tip-${tip.id}`;
  const readLabel = `${tip.readMinutes} min read`;
  return (
    <article aria-labelledby={titleId} className="flex gap-4 rounded-[12px] border border-line p-4">
      <DashboardImage
        fileName={tip.imageFile}
        alt=""
        className="w-[88px] h-[88px] shrink-0 rounded-[10px] object-cover"
        placeholderClassName="w-[88px] h-[88px] shrink-0 rounded-[10px]"
      />
      <div className="flex-1 min-w-0 flex flex-col">
        <h3 id={titleId} className="text-[15px] leading-5 font-semibold text-ink line-clamp-2">
          {tip.title}
        </h3>
        <p className="mt-1 text-[13px] leading-5 text-muted line-clamp-2">{tip.description}</p>
        <div className="mt-auto pt-2">
          {tip.url ? (
            <a
              href={tip.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${readLabel}: ${tip.title} (opens in a new tab)`}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-link hover:text-link-hover rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
            >
              {readLabel}
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
          ) : (
            <TextButton onClick={comingSoon} aria-label={`${readLabel}: ${tip.title}`} className="text-[13px]">
              {readLabel}
            </TextButton>
          )}
        </div>
      </div>
    </article>
  );
};

export const CareerTips: React.FC = () => {
  const tips = useCareerTips();

  if (!tips.isLoading && !tips.isError && !tips.data?.length) return null;

  let body: React.ReactNode;
  if (tips.isLoading) {
    body = (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-busy="true">
        <span className="sr-only">Loading career tips…</span>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-4 rounded-[12px] border border-line p-4" aria-hidden="true">
            <Skeleton className="w-[88px] h-[88px] rounded-[10px] shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-3.5 w-4/5" />
              <Skeleton className="h-3.5 w-16" />
            </div>
          </div>
        ))}
      </div>
    );
  } else if (tips.isError) {
    body = <SectionError message="We couldn't load career tips." onRetry={() => void tips.refetch()} isRetrying={tips.isFetching} />;
  } else {
    body = (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {tips.data!.map((tip) => (
          <TipCard key={tip.id} tip={tip} />
        ))}
      </div>
    );
  }

  return (
    <DashCard aria-labelledby="career-tips-heading">
      <SectionHeader
        id="career-tips-heading"
        title="Career Tips for You"
        subtitle="Simple tips to help you grow in your career"
        action={{ label: 'View All Tips', onClick: comingSoon }}
        className="mb-5"
      />
      {body}
    </DashCard>
  );
};

export default CareerTips;
