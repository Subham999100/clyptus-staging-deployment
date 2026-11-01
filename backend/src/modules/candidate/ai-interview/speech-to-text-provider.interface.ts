// ============================================================
// Clyptus Job Portal - Candidate Portal
// Interface: Speech-to-Text Provider Boundary
// Decoupled STT abstraction for ephemeral, in-memory voice transcription
// ============================================================

export interface SpeechTranscriptionResult {
  transcript: string;
  isSilentOrInaudible: boolean;
  durationSeconds?: number;
}

export interface ISpeechToTextProvider {
  /**
   * Transcribes an in-memory audio buffer.
   * Audio data is never written to disk or persisted.
   */
  transcribe(audioBuffer: Buffer, mimeType: string): Promise<SpeechTranscriptionResult>;
}

export const SPEECH_TO_TEXT_PROVIDER = Symbol('SPEECH_TO_TEXT_PROVIDER');
