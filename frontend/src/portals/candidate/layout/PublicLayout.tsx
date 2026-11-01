// ============================================================
// Clyptus Job Portal - Candidate Portal
// Layout: PublicLayout
// Provides standard header, outlet container, and footer
// ============================================================

import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from '@/features/landing/components/sections/Navbar';
import { Footer } from '@/features/landing/components/sections/Footer';
import { ComingSoonModal } from '@/features/landing/components/shared/ComingSoonModal';
import '../candidate.css';

export const PublicLayout: React.FC = () => {
  const [comingSoonModalOpen, setComingSoonModalOpen] = useState(false);
  const [comingSoonFeatureName, setComingSoonFeatureName] = useState('This feature');
  const location = useLocation();
  const isAuthPage = location.pathname === '/login' || location.pathname === '/register';

  const handleOpenComingSoonModal = (featureName?: string) => {
    if (featureName) setComingSoonFeatureName(featureName);
    setComingSoonModalOpen(true);
  };

  return (
    <div className="candidate-portal flex flex-col min-h-screen bg-slate-50 relative">
      <Navbar
        onOpenComingSoonModal={handleOpenComingSoonModal}
        className={isAuthPage ? 'absolute top-0 left-0 right-0 z-40' : undefined}
      />
      <main className="flex-1 flex flex-col">
        <Outlet />
      </main>
      <Footer onOpenComingSoonModal={handleOpenComingSoonModal} />
      <ComingSoonModal
        isOpen={comingSoonModalOpen}
        onClose={() => setComingSoonModalOpen(false)}
        featureName={comingSoonFeatureName}
      />
    </div>
  );
};

