// Recruiter candidate-video preview (free) and one-token, organisation-wide full playback.
// NOTE: This is the uploaded Video Profile. AI Screening recordings are not present in this branch.
import React from 'react';
import { authFetch } from '../../../lib/portal-session';
import { orgSession } from '../../../lib/portal-sessions';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Calendar, Clock, Loader2, LockKeyhole, Play, Video, VideoOff } from 'lucide-react';
import { TalentDetail } from './types';
import { toast } from '../ui/toast';
import { qk } from '../lib/queryKeys';

interface Props { candidate: TalentDetail }
interface VideoStatus {
  hasVideo: boolean;
  unlocked?: boolean;
  unlockCost?: number;
  hasThumbnail?: boolean;
  durationSeconds?: number;
  createdAt?: string;
  thumbnailUrl?: string | null;
  storageProvider?: 'local' | 'r2';
}
interface Playback { playbackUrl: string; storageProvider: 'local' | 'r2'; }

async function secureFetch(pathOrUrl: string, method = 'GET'): Promise<Response> {
  // Attaches the org token only to our own API, and refreshes an expired one once.
  const response = await authFetch(orgSession, pathOrUrl, { method });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try { const payload = await response.json(); message = payload?.error?.message || payload?.message || message; } catch { /* media error */ }
    throw new Error(message);
  }
  return response;
}

async function secureJson<T>(path: string, method?: string): Promise<T> {
  const data = await (await secureFetch(path, method)).json();
  return (data?.data || data) as T;
}

export const RecruiterVideoProfilePanel: React.FC<Props> = ({ candidate }) => {
  const qc = useQueryClient();
  const id = encodeURIComponent(candidate.id);
  const prefix = `/recruiter/candidates/${id}/video-profile`;
  const [status, setStatus] = React.useState<VideoStatus | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [working, setWorking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [poster, setPoster] = React.useState<string | null>(null);
  const [player, setPlayer] = React.useState<string | null>(null);
  const urls = React.useRef<string[]>([]);
  const generation = React.useRef(0);

  const loadStatus = React.useCallback(async () => {
    const current = ++generation.current;
    setLoading(true); setError(null);
    try { const next = await secureJson<VideoStatus>(prefix); if (generation.current === current) setStatus(next); }
    catch (err) { if (generation.current === current) setError(err instanceof Error ? err.message : 'Preview unavailable'); }
    finally { if (generation.current === current) setLoading(false); }
  }, [prefix]);

  React.useEffect(() => {
    setStatus(null); setPoster(null); setPlayer(null); setError(null); setLoading(true);
    urls.current.forEach((url) => URL.revokeObjectURL(url)); urls.current = [];
    void loadStatus();
    return () => { generation.current++; urls.current.forEach((url) => URL.revokeObjectURL(url)); urls.current = []; };
  }, [loadStatus]);
  React.useEffect(() => {
    let cancelled = false;
    const thumbnail = status?.thumbnailUrl;
    if (!status?.hasThumbnail || !thumbnail) { setPoster(null); return; }
    if (status.storageProvider === 'r2') { setPoster(thumbnail); return; }
    void secureFetch(`/recruiter/candidates/${id}/video-profile/thumbnail`).then((res) => res.blob()).then((blob) => {
      const objectUrl = URL.createObjectURL(blob);
      if (cancelled) URL.revokeObjectURL(objectUrl);
      else { urls.current.push(objectUrl); setPoster(objectUrl); }
    }).catch(() => { if (!cancelled) setPoster(null); });
    return () => { cancelled = true; };
  }, [id, status?.hasThumbnail, status?.thumbnailUrl, status?.storageProvider]);
  React.useEffect(() => () => { urls.current.forEach((url) => URL.revokeObjectURL(url)); }, []);

  const unlock = async () => {
    if (!window.confirm('Unlock this candidate video for 1 token? All authorized recruiters in your organization will have access afterward.')) return;
    setWorking(true); setError(null);
    try {
      const result = await secureJson<{ chargedTokens: number }>(`${prefix}/unlock`, 'POST');
      toast.success(result.chargedTokens ? 'Video unlocked · 1 token charged' : 'Video already unlocked · free');
      void qc.invalidateQueries({ queryKey: qk.tokens.all });
      void qc.invalidateQueries({ queryKey: qk.me });
      await loadStatus();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to unlock video'); }
    finally { setWorking(false); }
  };

  const watch = async () => {
    setWorking(true); setError(null);
    try {
      const access = await secureJson<Playback>(`${prefix}/playback`);
      if (access.storageProvider === 'r2') { setPlayer(access.playbackUrl); }
      else {
        // HTML <video> cannot attach a bearer header. Use an authenticated blob URL for local storage.
        // Production environments should prefer R2 presigned URLs for efficient streaming.
        const blob = await (await secureFetch(`${prefix}/stream`)).blob();
        const objectUrl = URL.createObjectURL(blob);
        urls.current.push(objectUrl);
        setPlayer(objectUrl);
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to play video'); }
    finally { setWorking(false); }
  };

  const formatDuration = (seconds?: number) => seconds ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '—';

  return (
    <section className="r-card r-video-profile-panel" aria-labelledby="r-video-heading">
      <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#E8DFD4]/60">
        <h2 id="r-video-heading" className="flex items-center gap-2 text-base font-semibold text-[#1B1A17]"><Video size={17} className="text-[#C2410C]" /> Candidate Video Profile</h2>
        {status?.hasVideo && <span className="text-xs font-semibold text-green-700">Available</span>}
      </div>
      {loading ? <div className="p-6 text-center text-xs text-[#5C564E]"><Loader2 className="mx-auto mb-2 animate-spin" />Loading preview…</div>
      : !status?.hasVideo ? (
        <div className="rounded-xl border border-dashed border-[#E8DFD4] p-6 text-center text-xs text-[#5C564E]">
          <VideoOff className="mx-auto mb-2" />No shared video profile available.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-[#191919] text-white">
            {player ? <video controls autoPlay preload="metadata" poster={poster || undefined} src={player} className="h-full w-full object-contain" />
              : <>
                  {poster && <img src={poster} alt="Candidate video preview thumbnail" className="absolute inset-0 h-full w-full object-cover opacity-60" />}
                  <div className="relative z-10 flex flex-col items-center gap-2 p-4 text-center">
                    {status.unlocked ? <Play size={28} /> : <LockKeyhole size={28} />}
                    <span className="text-sm font-semibold">{status.unlocked ? 'Full video unlocked' : 'Free preview · Full video locked'}</span>
                    <span className="text-xs opacity-90">{status.unlocked ? 'Play the candidate recording' : 'Thumbnail and basic video details are free'}</span>
                  </div>
                </>}
          </div>
          <div className="flex flex-wrap justify-between gap-3 text-xs text-[#5C564E]">
            <span className="flex items-center gap-1"><Clock size={13} />{formatDuration(status.durationSeconds)}</span>
            {status.createdAt && <span className="flex items-center gap-1"><Calendar size={13} />{new Date(status.createdAt).toLocaleDateString()}</span>}
          </div>
          {!player && (status.unlocked ? (
            <button type="button" disabled={working} onClick={() => void watch()} className="r-button w-full justify-center">
              <Play size={15} />{working ? 'Loading…' : 'Watch full video · Unlocked'}
            </button>
          ) : (
            <button type="button" disabled={working} onClick={() => void unlock()} className="r-button w-full justify-center">
              <LockKeyhole size={15} />{working ? 'Unlocking…' : 'Unlock full video · 1 token'}
            </button>
          ))}
        </div>
      )}
      {error && <div role="alert" className="mt-3 flex items-center gap-2 text-xs text-red-700"><AlertCircle size={14} />{error}</div>}
    </section>
  );
};
