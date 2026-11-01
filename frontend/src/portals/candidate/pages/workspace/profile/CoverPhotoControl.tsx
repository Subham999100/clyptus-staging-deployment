// ============================================================
// Clyptus Job Portal - Candidate Portal
// Component: CoverPhotoControl — "Edit cover" button for the profile
// header: upload (4:1 crop), choose a preset, or remove the cover.
// The header itself renders the cover; this owns only the actions.
// ============================================================

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Palette, Trash2, Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { PhotoCropModal } from '../../../components/PhotoCropModal';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { Modal } from '../../../components/Modal';
import { profileApi } from '../../../lib/profileApi';
import { candidateQueryKeys } from '../../../lib/queryKeys';
import { PROFILE_IMAGE_ACCEPT, PROFILE_IMAGE_MAX_BYTES, PROFILE_IMAGE_MAX_MB } from '../../../lib/constants';
import { CandidateFullProfile } from '../../../lib/types';
import { toast } from '@/portals/org/ui/toast';
import { CoverPreset, PRESET_COVERS, PRESET_PREFIX } from './coverPresets';

export interface CoverPhotoControlProps {
  coverUrl?: string | null;
  /** Lets the header show a local preview while an upload is in flight. */
  onPreviewChange: (url: string | null) => void;
}

export const CoverPhotoControl: React.FC<CoverPhotoControlProps> = ({ coverUrl, onPreviewChange }) => {
  const queryClient = useQueryClient();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isPresetOpen, setIsPresetOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [savingPresetId, setSavingPresetId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isCropOpen, setIsCropOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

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

  const applyServerProfile = (updated: CandidateFullProfile | undefined) => {
    if (updated?.id) queryClient.setQueryData(candidateQueryKeys.profile, updated);
    void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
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
      toast.error(`Cover photo must be less than ${PROFILE_IMAGE_MAX_MB} MB.`);
      return;
    }
    setSelectedFile(file);
    setIsCropOpen(true);
  };

  const handleCropComplete = async (croppedBlob: Blob, previewUrl: string) => {
    onPreviewChange(previewUrl);
    setIsUploading(true);
    try {
      applyServerProfile(await profileApi.uploadCover(croppedBlob));
      toast.success('Cover photo updated.');
      setIsCropOpen(false);
      setSelectedFile(null);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload cover photo.');
    } finally {
      onPreviewChange(null);
      setIsUploading(false);
    }
  };

  const handleSelectPreset = async (preset: CoverPreset) => {
    setSavingPresetId(preset.id);
    onPreviewChange(`${PRESET_PREFIX}${preset.id}`);
    try {
      applyServerProfile(await profileApi.updateProfile({ coverUrl: `${PRESET_PREFIX}${preset.id}` }));
      toast.success(`Applied ${preset.name} cover.`);
      setIsPresetOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to apply preset cover.');
    } finally {
      onPreviewChange(null);
      setSavingPresetId(null);
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      applyServerProfile(await profileApi.deleteCover());
      toast.success('Cover photo removed.');
      setIsDeleteOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to remove cover photo.');
    } finally {
      setIsDeleting(false);
    }
  };

  const itemClass =
    'w-full px-3 py-2 text-left text-xs font-medium flex items-center gap-2 focus-visible:outline-none';

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setIsMenuOpen((o) => !o)}
        aria-label="Edit cover photo"
        aria-haspopup="true"
        aria-expanded={isMenuOpen}
        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white hover:bg-chip text-xs font-semibold text-ink border border-line shadow-card transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
      >
        <Camera className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Edit cover</span>
      </button>

      {isMenuOpen && (
        <div
          role="menu"
          aria-label="Cover photo options"
          className="absolute right-0 top-full mt-2 w-48 bg-white rounded-xl shadow-xl border border-line py-1 z-40"
        >
          <button
            type="button"
            role="menuitem"
            autoFocus
            onClick={() => {
              setIsMenuOpen(false);
              fileInputRef.current?.click();
            }}
            className={`${itemClass} text-ink hover:bg-soft focus-visible:bg-soft`}
          >
            <Upload className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
            Upload photo
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsMenuOpen(false);
              setIsPresetOpen(true);
            }}
            className={`${itemClass} text-ink hover:bg-soft focus-visible:bg-soft`}
          >
            <Palette className="w-3.5 h-3.5 text-muted" aria-hidden="true" />
            Choose preset
          </button>
          {coverUrl && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsMenuOpen(false);
                setIsDeleteOpen(true);
              }}
              className={`${itemClass} text-danger hover:bg-danger-soft focus-visible:bg-danger-soft border-t border-line`}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Remove cover
            </button>
          )}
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
        }}
        onCropComplete={handleCropComplete}
        isLoading={isUploading}
        aspectRatio="4:1"
      />

      <Modal
        isOpen={isPresetOpen}
        onClose={() => setIsPresetOpen(false)}
        title="Choose preset cover"
        subtitle="Pick a theme for your profile header."
        showFooter={false}
        maxWidth="md"
      >
        <div className="grid grid-cols-2 gap-3">
          {PRESET_COVERS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={savingPresetId !== null}
              onClick={() => handleSelectPreset(preset)}
              className="group rounded-xl border border-line hover:border-brand p-1 text-left transition-colors focus-visible:outline-2 focus-visible:outline-action disabled:opacity-60"
            >
              <div className="h-14 rounded-lg w-full mb-2" style={preset.style} aria-hidden="true" />
              <span className="text-xs font-semibold text-ink group-hover:text-link px-1 pb-1 block">
                {savingPresetId === preset.id ? 'Applying…' : preset.name}
              </span>
            </button>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={isDeleteOpen}
        title="Remove cover photo?"
        message="The default header background will be shown instead."
        confirmLabel="Remove cover"
        cancelLabel="Keep cover"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleDelete}
        onCancel={() => setIsDeleteOpen(false)}
      />
    </div>
  );
};

export default CoverPhotoControl;
