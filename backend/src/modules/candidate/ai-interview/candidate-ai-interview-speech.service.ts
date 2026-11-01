// ============================================================
// Clyptus Job Portal - Candidate Portal
// Service: Candidate AI Video Interview - Speech-to-Text Service
// In-memory audio transcription adapter with Groq (Primary) + Gemini (Fallback)
// ============================================================

import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ALLOWED_AUDIO_MIME_TYPES,
  MAX_AUDIO_SIZE_BYTES,
} from './candidate-ai-interview.constants';
import {
  ISpeechToTextProvider,
  SpeechTranscriptionResult,
} from './speech-to-text-provider.interface';

interface RetryableSpeechError extends Error {
  isRetryable: boolean;
  status?: number;
}

@Injectable()
export class CandidateAiInterviewSpeechService implements ISpeechToTextProvider {
  private readonly logger = new Logger(CandidateAiInterviewSpeechService.name);

  /**
   * Checks whether Groq API credentials are validly configured.
   */
  isGroqConfigured(): boolean {
    const key = process.env.GROQ_API_KEY;
    return !!key && !/placeholder/i.test(key) && key.trim().length > 0;
  }

  /**
   * Checks whether Gemini API credentials are validly configured.
   */
  isGeminiConfigured(): boolean {
    const key = process.env.GEMINI_API_KEY;
    return !!key && !/placeholder/i.test(key) && key.trim().length > 0;
  }

  /**
   * Checks whether at least one speech-to-text provider is configured.
   */
  isConfigured(): boolean {
    return this.isGroqConfigured() || this.isGeminiConfigured();
  }

  /**
   * Returns the configured Groq speech model, defaulting to 'whisper-large-v3-turbo'.
   */
  getGroqModel(): string {
    return process.env.GROQ_SPEECH_MODEL?.trim() || 'whisper-large-v3-turbo';
  }

  /**
   * Returns the configured Gemini speech model, supporting GEMINI_SPEECH_MODEL,
   * GEMINI_MODEL, or falling back to 'gemini-3.5-flash'.
   */
  getModel(): string {
    return (
      process.env.GEMINI_SPEECH_MODEL?.trim() ||
      process.env.GEMINI_MODEL?.trim() ||
      'gemini-3.5-flash'
    );
  }

  /**
   * Sanitizes error message string, redacting any API keys or tokens.
   */
  private sanitizeErrorMessage(msg: string): string {
    if (!msg) return '';
    return msg
      .replace(/key=[^&\s]+/gi, 'key=[REDACTED]')
      .replace(/Bearer\s+[^&\s]+/gi, 'Bearer [REDACTED]')
      .replace(/gsk_[a-zA-Z0-9_-]+/gi, 'gsk_[REDACTED]');
  }

  /**
   * Derives file extension from clean MIME type.
   */
  private getExtensionForMime(cleanMimeType: string): string {
    switch (cleanMimeType) {
      case 'audio/webm':
        return 'webm';
      case 'audio/wav':
        return 'wav';
      case 'audio/mp4':
        return 'mp4';
      case 'audio/ogg':
        return 'ogg';
      case 'audio/mpeg':
        return 'mp3';
      case 'audio/x-m4a':
        return 'm4a';
      case 'audio/aac':
        return 'aac';
      default:
        return 'webm';
    }
  }

  /**
   * Detects silent or inaudible transcript text, including whisper silence artifacts.
   */
  private detectSilenceOrInaudible(text: string): boolean {
    if (!text || text.trim().length === 0) return true;
    const lower = text.trim().toLowerCase();
    const silencePatterns = [
      /^\[silent\]$/,
      /^\[silence\]$/,
      /^\[blank_audio\]$/,
      /^\[music\]$/,
      /^\[noise\]$/,
      /^\[applause\]$/,
      /^\(silence\)$/,
      /^\(bell dings\)$/,
      /^\.+$/,
    ];
    return silencePatterns.some((pattern) => pattern.test(lower));
  }

  /**
   * Lightweight container signature verification to reject obvious non-audio payloads
   * (executables, scripts, HTML, archives) and conflicting containers without rejecting
   * legitimate browser recordings through simplistic byte checks.
   */
  validateAudioSignature(audioBuffer: Buffer, cleanMimeType: string): void {
    if (!audioBuffer || audioBuffer.length === 0) return;

    // Reject obvious non-audio binary payloads
    if (audioBuffer.length >= 2 && audioBuffer[0] === 0x4d && audioBuffer[1] === 0x5a) {
      throw new BadRequestException('Uploaded file is an executable (MZ), not an audio recording');
    }
    if (
      audioBuffer.length >= 4 &&
      audioBuffer[0] === 0x7f &&
      audioBuffer[1] === 0x45 &&
      audioBuffer[2] === 0x4c &&
      audioBuffer[3] === 0x46
    ) {
      throw new BadRequestException('Uploaded file is an executable (ELF), not an audio recording');
    }
    if (
      audioBuffer.length >= 4 &&
      audioBuffer[0] === 0x50 &&
      audioBuffer[1] === 0x4b &&
      audioBuffer[2] === 0x03 &&
      audioBuffer[3] === 0x04
    ) {
      throw new BadRequestException('Uploaded file is an archive (ZIP), not an audio recording');
    }

    // Reject obvious text / script / markup payloads
    if (audioBuffer.length >= 5) {
      const startStr = audioBuffer.slice(0, 32).toString('utf8').trim().toLowerCase();
      if (
        startStr.startsWith('<!doctype') ||
        startStr.startsWith('<html') ||
        startStr.startsWith('<?xml') ||
        startStr.startsWith('<script')
      ) {
        throw new BadRequestException('Uploaded file is markup or script text, not an audio recording');
      }
    }

    // Reject explicitly conflicting container headers when format signatures are present
    if (audioBuffer.length >= 12 && audioBuffer.slice(0, 4).toString('ascii') === 'RIFF') {
      const isWave = audioBuffer.slice(8, 12).toString('ascii') === 'WAVE';
      if (!isWave) {
        throw new BadRequestException('Uploaded file has RIFF header but does not match a valid WAV container');
      }
      if (cleanMimeType !== 'audio/wav') {
        throw new BadRequestException(
          `Uploaded WAV audio container does not match declared MIME type '${cleanMimeType}'`,
        );
      }
    }

    if (audioBuffer.length >= 8 && audioBuffer.slice(4, 8).toString('ascii') === 'ftyp') {
      if (
        cleanMimeType !== 'audio/mp4' &&
        cleanMimeType !== 'audio/x-m4a' &&
        cleanMimeType !== 'audio/aac'
      ) {
        throw new BadRequestException(
          `Uploaded MP4/M4A audio container does not match declared MIME type '${cleanMimeType}'`,
        );
      }
    }

    if (audioBuffer.length >= 4 && audioBuffer.slice(0, 4).toString('ascii') === 'OggS') {
      if (cleanMimeType !== 'audio/ogg') {
        throw new BadRequestException(
          `Uploaded OGG audio container does not match declared MIME type '${cleanMimeType}'`,
        );
      }
    }

    if (
      audioBuffer.length >= 4 &&
      audioBuffer[0] === 0x1a &&
      audioBuffer[1] === 0x45 &&
      audioBuffer[2] === 0xdf &&
      audioBuffer[3] === 0xa3
    ) {
      if (cleanMimeType !== 'audio/webm') {
        throw new BadRequestException(
          `Uploaded WebM audio container does not match declared MIME type '${cleanMimeType}'`,
        );
      }
    }
  }

  /**
   * Transcribes an in-memory audio buffer using Groq as the primary provider
   * with Gemini as the automatic fallback on retryable errors.
   * Audio data is never written to disk, Cloudflare R2, or AWS S3.
   */
  async transcribe(
    audioBuffer: Buffer,
    mimeType: string,
  ): Promise<SpeechTranscriptionResult> {
    if (!audioBuffer || audioBuffer.length === 0) {
      return { transcript: '', isSilentOrInaudible: true };
    }

    if (audioBuffer.length > MAX_AUDIO_SIZE_BYTES) {
      throw new BadRequestException(
        `Audio file exceeds maximum allowed size of ${MAX_AUDIO_SIZE_BYTES / (1024 * 1024)} MB`,
      );
    }

    // Normalize MIME type (strip codec parameters if present, e.g. "audio/webm;codecs=opus" -> "audio/webm")
    const cleanMimeType = mimeType.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_MIME_TYPES.includes(cleanMimeType)) {
      throw new BadRequestException(
        `Unsupported audio MIME type '${mimeType}'. Supported formats: ${ALLOWED_AUDIO_MIME_TYPES.join(', ')}`,
      );
    }

    this.validateAudioSignature(audioBuffer, cleanMimeType);

    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'Speech transcription service is currently unavailable (no speech provider API key configured).',
      );
    }

    // Attempt Groq as primary provider if configured
    if (this.isGroqConfigured()) {
      try {
        return await this.transcribeWithGroq(audioBuffer, cleanMimeType);
      } catch (err: any) {
        const isRetryable = Boolean(err?.isRetryable);
        const status = err?.status;

        // Non-retryable errors: a rejected audio payload (400) is the caller's problem and is not
        // forwarded. Any other non-retryable Groq failure (401/403 bad or revoked key, 404 model,
        // unexpected 4xx, unreadable body) is a provider-side/config problem that Gemini can still
        // serve, so fall back when Gemini is configured.
        if (!isRetryable) {
          this.logger.error(
            `[Speech Provider] Groq non-retryable error (status: ${status || 'unknown'}): ${this.sanitizeErrorMessage(err?.message)}`,
          );
          if (err instanceof BadRequestException) {
            throw err;
          }
          if (this.isGeminiConfigured()) {
            this.logger.warn('[Speech Provider] Falling back to Gemini STT after Groq non-retryable failure (stt_provider=gemini)');
            return await this.transcribeWithGemini(audioBuffer, cleanMimeType);
          }
          if (err instanceof BadGatewayException) {
            throw err;
          }
          throw new BadGatewayException(
            `Groq speech transcription failed: ${this.sanitizeErrorMessage(err?.message)}`,
          );
        }

        // Retryable error (429, 500, 502, 503, 504, timeout, network error) -> attempt Gemini fallback
        this.logger.warn(
          `[Speech Provider] Groq transcription encountered retryable error (status: ${status || 'timeout/network'}). Attempting Gemini fallback...`,
        );

        if (!this.isGeminiConfigured()) {
          this.logger.error('[Speech Provider] Gemini fallback is not configured. Failing request.');
          throw new BadGatewayException(
            'Primary speech transcription provider failed and fallback is unavailable.',
          );
        }

        return await this.transcribeWithGemini(audioBuffer, cleanMimeType);
      }
    }

    // If Groq is not configured, fall directly to Gemini
    return await this.transcribeWithGemini(audioBuffer, cleanMimeType);
  }

  /**
   * Transcribes audio using Groq official OpenAI-compatible endpoint.
   */
  private async transcribeWithGroq(
    audioBuffer: Buffer,
    cleanMimeType: string,
  ): Promise<SpeechTranscriptionResult> {
    const apiKey = process.env.GROQ_API_KEY!;
    const model = this.getGroqModel();
    const endpoint = 'https://api.groq.com/openai/v1/audio/transcriptions';
    const extension = this.getExtensionForMime(cleanMimeType);
    const filename = `recording.${extension}`;

    const formData = new FormData();
    const blob = new Blob([new Uint8Array(audioBuffer)], { type: cleanMimeType });
    formData.append('file', blob as any, filename);
    formData.append('model', model);
    formData.append('response_format', 'json');
    formData.append('temperature', '0');

    const startTime = Date.now();
    let response: Response;

    try {
      this.logger.log(
        `[Speech Provider] Initiating Groq transcription (model: "${model}", mimeType: "${cleanMimeType}", bytes: ${audioBuffer.length})`,
      );

      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        body: formData,
        signal: AbortSignal.timeout(30000), // 30s timeout
      });
    } catch (err: any) {
      const durationMs = Date.now() - startTime;
      const isTimeout = err?.name === 'TimeoutError' || err?.message?.includes('aborted');
      this.logger.error(
        `[Speech Provider] Groq ${isTimeout ? 'timed out' : 'network failure'} after ${durationMs}ms (model: "${model}"): ${this.sanitizeErrorMessage(err?.message)}`,
      );

      const retryError: RetryableSpeechError = new Error(
        isTimeout ? 'Groq speech provider timed out' : 'Groq speech provider unreachable',
      ) as RetryableSpeechError;
      retryError.isRetryable = true;
      throw retryError;
    }

    const durationMs = Date.now() - startTime;

    if (!response.ok) {
      let errorDetail = '';
      try {
        if (typeof response.json === 'function') {
          const errJson = await response.json().catch(() => null);
          if (errJson?.error?.message && typeof errJson.error.message === 'string') {
            errorDetail = this.sanitizeErrorMessage(errJson.error.message);
          }
        }
      } catch {
        // Fallback safely if response body cannot be parsed
      }

      this.logger.error(
        `[Speech Provider] Groq HTTP ${response.status} in ${durationMs}ms (model: "${model}")${errorDetail ? ` - ${errorDetail}` : ''}`,
      );

      // Check retryable status codes: 429, 500, 502, 503, 504
      const retryableStatuses = [429, 500, 502, 503, 504];
      if (retryableStatuses.includes(response.status)) {
        const retryErr: RetryableSpeechError = new Error(
          `Groq provider returned retryable status ${response.status}${errorDetail ? `: ${errorDetail}` : ''}`,
        ) as RetryableSpeechError;
        retryErr.isRetryable = true;
        retryErr.status = response.status;
        throw retryErr;
      }

      // Non-retryable provider errors (400, 401, 403, 404, etc.)
      if (response.status === 401 || response.status === 403) {
        throw new BadGatewayException(
          'Groq speech transcription authentication failed (invalid credentials)',
        );
      }

      if (response.status === 400) {
        throw new BadRequestException(
          `Groq rejected the audio payload (${response.status})${errorDetail ? `: ${errorDetail}` : ''}`,
        );
      }

      throw new BadGatewayException(
        `Groq speech provider error (${response.status})${errorDetail ? `: ${errorDetail}` : ''}`,
      );
    }

    this.logger.log(
      `[Speech Provider] Completed Groq transcription in ${durationMs}ms (model: "${model}", status: ${response.status})`,
    );

    let json: any;
    try {
      json = await response.json();
    } catch {
      throw new BadGatewayException('Groq speech provider returned an unreadable response body');
    }

    const rawText = typeof json?.text === 'string' ? json.text.trim() : '';
    const isSilentOrInaudible = this.detectSilenceOrInaudible(rawText);

    return {
      transcript: isSilentOrInaudible ? '' : rawText,
      isSilentOrInaudible,
    };
  }

  /**
   * Transcribes an in-memory audio buffer using the Gemini Multimodal REST API.
   * Serves as reliable fallback when Groq encounters transient or retryable errors.
   */
  private async transcribeWithGemini(
    audioBuffer: Buffer,
    cleanMimeType: string,
  ): Promise<SpeechTranscriptionResult> {
    if (!this.isGeminiConfigured()) {
      throw new ServiceUnavailableException(
        'Gemini fallback speech transcription is not configured (GEMINI_API_KEY is missing).',
      );
    }

    const apiKey = process.env.GEMINI_API_KEY!;
    const model = this.getModel();
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const base64Data = audioBuffer.toString('base64');

    const promptText = `You are an expert audio transcriber for technical job interview responses.
Provide an accurate, faithful word-for-word transcription of the spoken audio response.
If the audio is completely silent, contains only unintelligible background noise or static, or has no discernible human words, respond with:
{"transcript": "", "isSilentOrInaudible": true}
Otherwise, respond with:
{"transcript": "<exact spoken transcript>", "isSilentOrInaudible": false}

Output ONLY a single valid JSON object. No markdown backticks, no comments.`;

    const startTime = Date.now();
    let response: Response;
    try {
      this.logger.log(
        `[Speech Provider] Initiating Gemini fallback transcription request (model: "${model}", mimeType: "${cleanMimeType}", bytes: ${audioBuffer.length})`,
      );
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  inlineData: {
                    mimeType: cleanMimeType,
                    data: base64Data,
                  },
                },
                { text: promptText },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1, // Minimal temperature for accurate transcription
          },
        }),
        signal: AbortSignal.timeout(30000), // 30s timeout
      });
    } catch (err: any) {
      const durationMs = Date.now() - startTime;
      if (err?.name === 'TimeoutError' || err?.message?.includes('aborted')) {
        this.logger.error(`[Speech Provider] Gemini timed out after ${durationMs}ms (model: "${model}")`);
        throw new BadGatewayException('Speech transcription provider timed out');
      }
      this.logger.error(
        `[Speech Provider] Gemini network failure after ${durationMs}ms (model: "${model}"): ${this.sanitizeErrorMessage(err?.message)}`,
      );
      throw new BadGatewayException(
        `Speech provider unreachable: ${this.sanitizeErrorMessage(err?.message) || 'Network error'}`,
      );
    }

    const durationMs = Date.now() - startTime;

    if (!response.ok) {
      let errorDetail = '';
      try {
        if (typeof response.json === 'function') {
          const errJson = await response.json().catch(() => null);
          if (errJson?.error?.message && typeof errJson.error.message === 'string') {
            errorDetail = this.sanitizeErrorMessage(errJson.error.message);
          }
        }
      } catch {
        // Fallback safely if error response body cannot be parsed
      }

      this.logger.error(
        `[Speech Provider] Gemini HTTP ${response.status} in ${durationMs}ms (model: "${model}")${errorDetail ? ` - ${errorDetail}` : ''}`,
      );
      if (response.status === 429) {
        throw new BadGatewayException(
          'Speech transcription rate limit exceeded. Please try again shortly.',
        );
      }
      if (response.status === 404) {
        throw new BadGatewayException(
          `Speech transcription model not found or unsupported (${model})${errorDetail ? `: ${errorDetail}` : ''}`,
        );
      }
      throw new BadGatewayException(
        `Speech transcription provider error (${response.status})${errorDetail ? `: ${errorDetail}` : ''}`,
      );
    }

    this.logger.log(
      `[Speech Provider] Completed Gemini transcription in ${durationMs}ms (model: "${model}", status: ${response.status})`,
    );

    let json: any;
    try {
      json = await response.json();
    } catch {
      throw new BadGatewayException('Speech provider returned an unreadable response body');
    }

    const text = json?.candidates?.[0]?.content?.parts
      ?.map((p: any) => p.text ?? '')
      .join('')
      .trim();

    if (!text) {
      return { transcript: '', isSilentOrInaudible: true };
    }

    // Clean any markdown backticks defensively
    const cleaned = text
      .replace(/^\s*```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/, '')
      .trim();

    try {
      const parsed = JSON.parse(cleaned);
      const transcript = typeof parsed.transcript === 'string' ? parsed.transcript.trim() : '';
      const isSilentOrInaudible =
        Boolean(parsed.isSilentOrInaudible) || this.detectSilenceOrInaudible(transcript);

      return {
        transcript: isSilentOrInaudible ? '' : transcript,
        isSilentOrInaudible,
      };
    } catch {
      // If LLM returned raw text transcript without JSON
      if (cleaned.length > 0 && !cleaned.startsWith('{')) {
        const isSilent = this.detectSilenceOrInaudible(cleaned);
        return {
          transcript: isSilent ? '' : cleaned,
          isSilentOrInaudible: isSilent,
        };
      }
      return { transcript: '', isSilentOrInaudible: true };
    }
  }
}

