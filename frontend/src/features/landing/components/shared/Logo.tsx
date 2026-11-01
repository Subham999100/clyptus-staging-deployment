// ============================================================
// Clyptus Landing Page - Logo Component
// Renders the official Clyptus logo from assets (clyptuslogo1.png).
// Rock-solid stability on hover without blinking or resizing jitter.
// ============================================================

import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import clyptusLogoImg from '@/assets/clyptuslogo1.png';

interface LogoProps {
  className?: string;
  imgClassName?: string;
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg' | 'landing';
  tagline?: string;
}

export const Logo: React.FC<LogoProps> = ({
  className = '',
  imgClassName = '',
  size = 'md',
  tagline,
}) => {
  const location = useLocation();
  const heightClass =
    size === 'sm'
      ? 'h-7'
      : size === 'lg'
      ? 'h-11'
      : size === 'landing'
      ? 'h-[36px] sm:h-[42px]'
      : 'h-9 sm:h-10';

  const handleLogoClick = (e: React.MouseEvent) => {
    if (location.pathname === '/' || window.location.pathname === '/') {
      e.preventDefault();
      window.location.reload();
    }
  };

  return (
    <Link
      to="/"
      onClick={handleLogoClick}
      className={`inline-flex items-center gap-2 text-decoration-none select-none cursor-pointer ${className}`}
      aria-label="Clyptus Software Solutions Home"
    >
      <img
        src={clyptusLogoImg}
        alt="Clyptus Software Solutions"
        className={`${imgClassName || heightClass} w-auto object-contain shrink-0 pointer-events-none`}
      />
      {tagline && (
        <span className="text-xs text-[#62564E] font-normal hidden sm:inline">
          {tagline}
        </span>
      )}
    </Link>
  );
};
