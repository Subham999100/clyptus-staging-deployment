// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: ProfileAvatar — circular photo inside the completeness ring,
// with a camera button (upload → crop/preview → save, or remove).
// Falls back to initials.
// ============================================================

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Trash2, Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { PhotoCropModal } from '../../../components/PhotoCropModal';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { profileApi } from '../../../lib/profileApi';
import { candidateQueryKeys } from '../../../lib/queryKeys';
import { PROFILE_IMAGE_ACCEPT, PROFILE_IMAGE_MAX_BYTES, PROFILE_IMAGE_MAX_MB } from '../../../lib/constants';
import { CandidateFullProfile } from '../../../lib/types';
import { toast } from '@/portals/org/ui/toast';
import { AvatarCompletenessRing } from './AvatarCompletenessRing';
import { ProfileCompleteness } from './profileCompleteness';
import { ProfileSectionKey } from './profileSections';

export interface ProfileAvatarProps {
  profile: CandidateFullProfile;
  displayName: string;
  completeness: ProfileCompleteness;
  onOpenSection: (key: ProfileSectionKey) => void;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({ profile, displayName, completeness, onOpenSection }) => {
  const queryClient = useQueryClient();
  const [avatarImage, setAvatarImage] = useState<string | null>(profile.photoUrl || null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isCropOpen, setIsCropOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAvatarImage(profile.photoUrl || null);
  }, [profile.photoUrl]);

  useEffect(() => {
    if (!isMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && setIsMenuOpen(false);
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setIsMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClick);
    };
  }, [isMenuOpen]);

  const initials = ((profile.firstName?.[0] || '') + (profile.lastName?.[0] || '')).toUpperCase() || 'C';

  const openFilePicker = () => {
    setIsMenuOpen(false);
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!PROFILE_IMAGE_ACCEPT.split(',').includes(file.type)) {
      toast.error('Please upload a JPG, PNG, or WEBP image.');
      return;
    }
    if (file.size > PROFILE_IMAGE_MAX_BYTES) {
      toast.error(`Profile photo must be less than ${PROFILE_IMAGE_MAX_MB} MB.`);
      return;
    }
    setSelectedFile(file);
    setIsCropOpen(true);
  };

  const handleCropComplete = async (croppedBlob: Blob, previewUrl: string) => {
    setAvatarImage(previewUrl); // instant preview while uploading
    setIsUploading(true);
    try {
      const updated = await profileApi.uploadPhoto(croppedBlob);
      if (updated?.id) queryClient.setQueryData(candidateQueryKeys.profile, updated);
      setAvatarImage(updated?.photoUrl || previewUrl);
      toast.success('Profile photo updated.');
      setIsCropOpen(false);
      setSelectedFile(null);
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload photo.');
      setAvatarImage(profile.photoUrl || null);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const updated = await profileApi.deletePhoto();
      if (updated?.id) queryClient.setQueryData(candidateQueryKeys.profile, updated);
      setAvatarImage(null);
      setIsDeleteOpen(false);
      toast.success('Profile photo removed.');
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to remove photo.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div ref={menuRef} className="relative shrink-0">
      <AvatarCompletenessRing completeness={completeness} onOpenSection={onOpenSection} suppressed={isMenuOpen}>
        <div className="w-full h-full bg-brand-soft flex items-center justify-center select-none">
          {avatarImage ? (
            <img src={avatarImage} alt={displayName} className="w-full h-full object-cover" />
          ) : (
            <span className="candidate-heading text-2xl font-bold text-link" aria-label={displayName}>
              {initials}
            </span>
          )}
        </div>
      </AvatarCompletenessRing>

      <button
        type="button"
        onClick={() => (avatarImage ? setIsMenuOpen((o) => !o) : openFilePicker())}
        aria-label={avatarImage ? 'Change profile photo' : 'Upload profile photo'}
        aria-haspopup={avatarImage ? 'menu' : undefined}
        aria-expanded={avatarImage ? isMenuOpen : undefined}
        disabled={isUploading}
        className="absolute top-0 right-0 w-8 h-8 rounded-full bg-white text-ink hover:text-link shadow-md border border-line flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-60"
      >
        <Camera className="w-4 h-4" aria-hidden="true" />
      </button>

      {isMenuOpen && (
        <div
          role="menu"
          aria-label="Profile photo options"
          className="absolute left-0 top-full mt-5 w-44 bg-white rounded-xl shadow-xl border border-line py-1 z-40"
        >
          <button
            type="button"
            role="menuitem"
            autoFocus
            onClick={openFilePicker}
            className="w-full px-3 py-2 text-left text-xs font-medium text-ink hover:bg-soft focus-visible:bg-soft focus-visible:outline-none flex items-center gap-2"
          >
            <Upload className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
            Upload new photo
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsMenuOpen(false);
              setIsDeleteOpen(true);
            }}
            className="w-full px-3 py-2 text-left text-xs font-medium text-danger hover:bg-danger-soft focus-visible:bg-danger-soft focus-visible:outline-none flex items-center gap-2 border-t border-line"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Remove photo
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={PROFILE_IMAGE_ACCEPT}
        onChange={handleFileChange}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />

      <PhotoCropModal
        imageFile={selectedFile}
        isOpen={isCropOpen}
        onClose={() => {
          setIsCropOpen(false);
          setSelectedFile(null);
          setAvatarImage(profile.photoUrl || null);
        }}
        onCropComplete={handleCropComplete}
        isLoading={isUploading}
        aspectRatio="1:1"
      />

      <ConfirmDialog
        isOpen={isDeleteOpen}
        title="Remove profile photo?"
        message="Your initials will be shown instead."
        confirmLabel="Remove photo"
        cancelLabel="Keep photo"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleDelete}
        onCancel={() => setIsDeleteOpen(false)}
      />
    </div>
  );
};

export default ProfileAvatar;
