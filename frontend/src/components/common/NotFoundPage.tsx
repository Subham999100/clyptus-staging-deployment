import React from 'react';
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';

interface NotFoundPageProps {
  homeHref?: string;
  homeLabel?: string;
}

/** Shared 404 for every portal area; each area passes its own way back home. */
export const NotFoundPage: React.FC<NotFoundPageProps> = ({ homeHref = '/', homeLabel = 'Go to home' }) => (
  <div className="min-h-[60vh] w-full bg-canvas p-8 flex flex-col items-center justify-center text-center">
    <div className="w-12 h-12 rounded-xl border border-line flex items-center justify-center text-muted mb-4">
      <Compass className="w-6 h-6" aria-hidden="true" />
    </div>
    <p className="text-xs font-semibold tracking-widest text-muted mb-1">404</p>
    <h1 className="text-lg font-bold text-ink mb-2">Page not found</h1>
    <p className="text-sm text-muted max-w-md mb-6">
      The page you are looking for does not exist or may have been moved.
    </p>
    <Link to={homeHref} className="button button-primary button-small">
      {homeLabel}
    </Link>
  </div>
);

export default NotFoundPage;
