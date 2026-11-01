// ============================================================
// Clyptus Landing Page - Section: Explore by Categories
// Left: eyebrow + heading + laptop illustration. Right: 4x2 category cards.
// Built with real unblurred photography, vibrant gradient overlays,
// crisp vector icons, and clear typography with zero overlap.
// ============================================================

import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Code2,
  BarChart3,
  Cog,
  TrendingUp,
  Megaphone,
  Wallet,
  Users,
  Palette,
} from 'lucide-react';

import itPhoto from '@/assets/categories/it-real.webp';
import dataPhoto from '@/assets/categories/data-real.webp';
import engineeringPhoto from '@/assets/categories/engineering-real.webp';
import salesPhoto from '@/assets/categories/sales-real.webp';
import marketingPhoto from '@/assets/categories/marketing-real.webp';
import financePhoto from '@/assets/categories/finance-real.webp';
import hrPhoto from '@/assets/categories/hr-real.webp';
import designPhoto from '@/assets/categories/design-real.webp';
import laptopArtImg from '@/assets/categories/laptop-art.webp';
import { Job } from '../../types';

const NAVY = '#0B1437';
const ORANGE = '#FF5314';

interface CategoryItemMeta {
  id: string;
  name: string;
  search: string;
}

const POPULAR_CATEGORIES: CategoryItemMeta[] = [
  { id: 'it', name: 'IT & Software', search: 'Software' },
  { id: 'data', name: 'Data Science & Analytics', search: 'Data' },
  { id: 'engineering', name: 'Engineering', search: 'Engineer' },
  { id: 'sales', name: 'Sales & Business Development', search: 'Sales' },
  { id: 'marketing', name: 'Marketing & Communications', search: 'Marketing' },
  { id: 'finance', name: 'Finance & Accounting', search: 'Finance' },
  { id: 'hr', name: 'Human Resources', search: 'HR' },
  { id: 'design', name: 'Design & Creative', search: 'Design' },
];

interface Category {
  id: string;
  name: string;
  jobs: string;
  search: string;
  image: string;
  gradient: string;
  icon: React.ReactNode;
}

const visualAssets: Record<string, { image: string; gradient: string; icon: React.ReactNode }> = {
  it: {
    image: itPhoto,
    gradient: 'linear-gradient(135deg, rgba(8,35,110,0.88) 0%, rgba(10,50,155,0.72) 55%, rgba(6,25,82,0.92) 100%)',
    icon: <Code2 className="w-[30px] h-[30px] text-white" strokeWidth={2.3} />,
  },
  data: {
    image: dataPhoto,
    gradient: 'linear-gradient(135deg, rgba(46,18,125,0.88) 0%, rgba(76,28,170,0.72) 55%, rgba(35,12,98,0.92) 100%)',
    icon: <BarChart3 className="w-[30px] h-[30px] text-white" strokeWidth={2.3} />,
  },
  engineering: {
    image: engineeringPhoto,
    gradient: 'linear-gradient(135deg, rgba(45,68,95,0.88) 0%, rgba(68,95,128,0.72) 55%, rgba(30,48,70,0.92) 100%)',
    icon: <Cog className="w-[30px] h-[30px] text-white" strokeWidth={2.3} />,
  },
  sales: {
    image: salesPhoto,
    gradient: 'linear-gradient(135deg, rgba(220,85,10,0.88) 0%, rgba(240,105,25,0.72) 55%, rgba(175,60,5,0.92) 100%)',
    icon: <TrendingUp className="w-[30px] h-[30px] text-white" strokeWidth={2.3} />,
  },
  marketing: {
    image: marketingPhoto,
    gradient: 'linear-gradient(135deg, rgba(215,30,95,0.88) 0%, rgba(235,50,120,0.72) 55%, rgba(165,18,70,0.92) 100%)',
    icon: <Megaphone className="w-[30px] h-[30px] text-white" strokeWidth={2.3} />,
  },
  finance: {
    image: financePhoto,
    gradient: 'linear-gradient(135deg, rgba(10,105,55,0.88) 0%, rgba(18,135,72,0.72) 55%, rgba(8,80,42,0.92) 100%)',
    icon: <Wallet className="w-[30px] h-[30px] text-white" strokeWidth={2.3} />,
  },
  hr: {
    image: hrPhoto,
    gradient: 'linear-gradient(135deg, rgba(50,22,140,0.88) 0%, rgba(85,38,185,0.72) 55%, rgba(38,15,110,0.92) 100%)',
    icon: <Users className="w-[30px] h-[30px] text-white" strokeWidth={2.3} />,
  },
  design: {
    image: designPhoto,
    gradient: 'linear-gradient(135deg, rgba(8,100,185,0.88) 0%, rgba(14,130,215,0.72) 55%, rgba(6,75,145,0.92) 100%)',
    icon: <Palette className="w-[30px] h-[30px] text-white" strokeWidth={2.3} />,
  },
};

export interface CategoriesSectionProps {
  jobs?: Job[];
  isLoading?: boolean;
}

export const CategoriesSection: React.FC<CategoriesSectionProps> = ({ jobs, isLoading }) => {
  const navigate = useNavigate();

  const categories: Category[] = React.useMemo(() => {
    return POPULAR_CATEGORIES.map((metric) => {
      let count = '0';
      if (jobs && jobs.length > 0) {
        const matches = jobs.filter((j) => {
          const text = `${j.title} ${j.category} ${j.skills.join(' ')}`.toLowerCase();
          switch (metric.id) {
            case 'it':
              return (
                text.includes('software') ||
                text.includes('it') ||
                text.includes('developer') ||
                text.includes('frontend') ||
                text.includes('backend') ||
                text.includes('java') ||
                text.includes('react')
              );
            case 'data':
              return (
                text.includes('data') ||
                text.includes('ai') ||
                text.includes('ml') ||
                text.includes('analyst') ||
                text.includes('science')
              );
            case 'engineering':
              return (
                text.includes('engineer') ||
                text.includes('devops') ||
                text.includes('cloud') ||
                text.includes('platform') ||
                text.includes('security')
              );
            case 'sales':
              return text.includes('sales') || text.includes('business');
            case 'marketing':
              return text.includes('marketing') || text.includes('growth');
            case 'finance':
              return text.includes('finance') || text.includes('accounting');
            case 'hr':
              return text.includes('hr') || text.includes('human resources') || text.includes('recruiter');
            case 'design':
              return text.includes('design') || text.includes('ui') || text.includes('ux');
            default:
              return false;
          }
        });
        count = `${matches.length}`;
      } else if (isLoading) {
        count = '—';
      }

      const asset = visualAssets[metric.id] || visualAssets.it;
      return {
        id: metric.id,
        name: metric.name,
        jobs: count,
        search: metric.search,
        image: asset.image,
        gradient: asset.gradient,
        icon: asset.icon,
      };
    });
  }, [jobs, isLoading]);

  return (
    <section id="categories" className="relative overflow-hidden bg-white py-[64px] lg:py-[84px]">
      {/* Soft ambient background shapes */}
      <div className="absolute -top-[200px] left-[10%] w-[900px] h-[320px] rounded-[50%] bg-[#EEF4FD]/70 blur-2xl pointer-events-none" />
      <div className="absolute -bottom-[220px] left-[18%] w-[1000px] h-[320px] rounded-[50%] bg-[#F1F5FC]/80 blur-2xl pointer-events-none" />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-[330px_minmax(0,1fr)] gap-6 lg:gap-[24px] items-start">
          {/* Left: Heading + 3D Laptop Art Illustration */}
          <div className="relative text-left">
            <div className="lg:pt-[10px]">
              <div className="text-[12.5px] font-semibold uppercase tracking-[0.05em] text-[#FF5314]">
                Popular Categories
              </div>
              <h2
                className="mt-2 text-[32px] sm:text-[36px] lg:text-[36px] leading-[1.12]"
                style={{ color: NAVY, fontWeight: 800, letterSpacing: '-0.02em' }}
              >
                Explore by <span style={{ color: ORANGE }}>Categories</span>
              </h2>
              <p className="mt-2 text-[16px] text-[#5A6890] font-normal">
                Find the right opportunities in your field.
              </p>
            </div>

            {/* 3D Isometric Laptop Art */}
            <div className="hidden lg:block relative mt-6">
              <img
                src={laptopArtImg}
                alt="Explore by categories"
                className="w-full max-w-[310px] h-auto object-contain pointer-events-none rounded-[18px] shadow-[0_12px_28px_rgba(15,23,42,0.06)]"
              />
            </div>
          </div>

          {/* Right: 4x2 Category Cards with high-res real photography */}
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-[10px] lg:gap-[12px]">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                  navigate(`/jobs?search=${encodeURIComponent(c.search)}`);
                }}
                className="group relative min-h-[190px] h-[190px] rounded-[16px] overflow-hidden text-left p-[16px] shadow-[0_6px_18px_rgba(15,23,42,0.1)] hover:-translate-y-1 hover:shadow-[0_16px_32px_rgba(15,23,42,0.22)] transition-[transform,box-shadow] duration-200 ease-out cursor-pointer border-0"
                style={{ background: c.gradient }}
                aria-label={`${c.name}, ${c.jobs} jobs`}
              >
                {/* Real high-resolution photo with full clarity */}
                <img
                  src={c.image}
                  alt={c.name}
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 pointer-events-none"
                  loading="lazy"
                />
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: c.gradient,
                    mixBlendMode: 'multiply',
                    opacity: 0.85,
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent pointer-events-none" />

                {/* Vertical flex layout guaranteeing clean separation between icon and text */}
                <div className="relative z-10 flex flex-col justify-between h-full pointer-events-none">
                  <div className="shrink-0 drop-shadow-md">
                    {c.icon}
                  </div>

                  <div className="pr-10 text-white">
                    <div
                      className="text-[14px] sm:text-[14.5px] font-bold leading-[1.24] line-clamp-2"
                      style={{ textShadow: '0 1px 4px rgba(0,0,0,0.5)' }}
                    >
                      {c.name}
                    </div>
                    <div className="mt-1 text-[12.5px] font-medium text-white/95">
                      {c.jobs} {c.jobs === '1' ? 'job' : 'jobs'}
                    </div>
                  </div>
                </div>

                {/* Bottom-right white circle with orange arrow */}
                <span className="absolute right-[12px] bottom-[12px] w-[34px] h-[34px] rounded-full bg-white inline-flex items-center justify-center shadow-[0_4px_12px_rgba(0,0,0,0.2)] group-hover:translate-x-0.5 transition-transform pointer-events-none z-10">
                  <ArrowRight className="w-[16px] h-[16px]" style={{ color: ORANGE }} strokeWidth={2.8} />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default CategoriesSection;