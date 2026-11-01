// ============================================================
// Clyptus Job Portal - Candidate Portal
// Hook: useVideoProfile
// Queries and manages candidate video profile state, upload progress,
// direct Cloudflare R2 synchronous upload lifecycle, and delete operations
// with cache invalidation and duplicate submission guards.
// ============================================================

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { candidateApi } from '../../../../lib/api';
import { candidateQueryKeys } from '../../../../lib/queryKeys';
import {
  MediaProcessingStatus,
  VideoProfileResponse,
} from '../../../../lib/video-profile.constants';
import { toast } from '@/portals/org/ui/toast';
import { useEffect, useRef, useState } from 'react';

export function useVideoProfile() {
  const queryClient = useQueryClient();
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [processingStatus, setProcessingStatus] = useState<MediaProcessingStatus>('IDLE');
  const [activeUploadId, setActiveUploadId] = useState<string | null>(null);
  const [processingError, setProcessingError] = useState<string | null>(null);
  const isUploadingRefInFlight = useRef<boolean>(false);

  const query = useQuery<VideoProfileResponse>({
    queryKey: candidateQueryKeys.videoProfile,
    queryFn: async () => {
      return candidateApi.getVideoProfile<VideoProfileResponse>();
    },
    staleTime: 30000,
  });

  // Support both direct synchronous R2 uploads and legacy/background media processing
  const serverProcessingStatus = query.data?.mediaProcessing?.status;
  const isProcessing =
    processingStatus === 'FAILED' || processingStatus === 'COMPLETED'
      ? false
      : processingStatus === 'QUEUED' ||
        processingStatus === 'PROCESSING' ||
        serverProcessingStatus === 'QUEUED' ||
        serverProcessingStatus === 'PROCESSING';

  useEffect(() => {
    if (query.data?.hasVideo && !serverProcessingStatus) {
      setProcessingStatus('COMPLETED');
    } else if (serverProcessingStatus) {
      setProcessingStatus(serverProcessingStatus);
      if (query.data?.mediaProcessing?.uploadId) {
        setActiveUploadId(query.data.mediaProcessing.uploadId);
      }
    }
  }, [query.data?.hasVideo, serverProcessingStatus, query.data?.mediaProcessing?.uploadId]);

  // Status polling query for background processing (active when status is QUEUED or PROCESSING)
  const statusQuery = useQuery({
    queryKey: candidateQueryKeys.videoProfileStatus,
    queryFn: () => candidateApi.getVideoProcessingStatus<any>(),
    enabled: isProcessing,
    refetchInterval: isProcessing ? 1000 : false,
  });

  useEffect(() => {
    if (!isProcessing || !statusQuery.data) return;

    const data = statusQuery.data;

    // Discard polling response if it belongs to an older/superseded upload
    if (activeUploadId && data.uploadId && data.uploadId !== activeUploadId) {
      return;
    }

    if (data.status === 'PROCESSING' && processingStatus !== 'PROCESSING') {
      setProcessingStatus('PROCESSING');
    } else if (data.status === 'COMPLETED') {
      setProcessingStatus('COMPLETED');
      setProcessingError(null);
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.videoProfile });
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
    } else if (data.status === 'FAILED') {
      setProcessingStatus('FAILED');
      const msg = data.error || 'Video processing failed. Please try again.';
      setProcessingError(msg);
      toast.error(msg);
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.videoProfile });
    }
  }, [statusQuery.data, isProcessing, activeUploadId, processingStatus, queryClient]);

  const uploadMutation = useMutation({
    mutationFn: async ({
      file,
      consent,
      clientDurationSeconds,
    }: {
      file: Blob | File;
      consent: boolean;
      clientDurationSeconds?: number;
    }) => {
      // Guard against concurrent/duplicate in-flight submissions
      if (isUploadingRefInFlight.current) {
        throw new Error('An upload is already in progress. Please wait.');
      }
      isUploadingRefInFlight.current = true;

      try {
        setUploadProgress(0);
        setProcessingError(null);
        return await candidateApi.uploadVideoProfile<VideoProfileResponse>(
          file,
          consent,
          clientDurationSeconds,
          (progressEvent) => {
            if (progressEvent.total) {
              const pct = Math.round((progressEvent.loaded * 100) / progressEvent.total);
              setUploadProgress(pct);
            }
          },
        );
      } finally {
        isUploadingRefInFlight.current = false;
      }
    },
    onSuccess: (data: VideoProfileResponse) => {
      setUploadProgress(100);
      setProcessingStatus('COMPLETED');
      setProcessingError(null);

      // Unwrap data envelope if wrapped { success: true, data }
      const profileData =
        data && typeof data === 'object' && 'data' in data && (data as any).data
          ? (data as any).data
          : data;

      // Update query cache immediately with the HTTP 201 response payload
      queryClient.setQueryData(candidateQueryKeys.videoProfile, profileData);
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
      toast.success('Video profile uploaded successfully!');
    },
    onError: (err: any) => {
      setUploadProgress(0);
      setProcessingStatus('FAILED');
      const rawMsg =
        err?.response?.data?.message ||
        err?.response?.data?.error?.message ||
        err?.message ||
        'Failed to upload video profile.';
      const msg = Array.isArray(rawMsg) ? rawMsg.join(', ') : rawMsg;
      setProcessingError(msg);
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      return candidateApi.deleteVideoProfile<{ success: boolean; message: string }>();
    },
    onSuccess: () => {
      setProcessingStatus('IDLE');
      setActiveUploadId(null);
      setProcessingError(null);
      queryClient.setQueryData<VideoProfileResponse>(candidateQueryKeys.videoProfile, (prev) => {
        return {
          hasVideo: false,
          videoMode: 'NONE',
          videoInterviewStatus: prev?.videoInterviewStatus || 'NOT_STARTED',
          canRecordProfile: true,
          canStartInterview: true,
          modeConflictNote: null,
        };
      });
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.videoProfile });
      void queryClient.invalidateQueries({ queryKey: candidateQueryKeys.profile });
      toast.success('Video profile removed successfully.');
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to delete video profile.');
    },
  });

  return {
    ...query,
    videoProfile: query.data,
    uploadMutation,
    deleteMutation,
    uploadProgress,
    setUploadProgress,
    processingStatus,
    isProcessing,
    processingError,
    activeUploadId,
  };
}

