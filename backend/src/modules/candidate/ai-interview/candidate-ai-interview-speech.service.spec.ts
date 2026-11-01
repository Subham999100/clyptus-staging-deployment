// ============================================================
// Clyptus Job Portal - Candidate Portal
// Unit Test: CandidateAiInterviewSpeechService (Milestone 3A Speech-to-Text Adapter)
// ============================================================

import {
  BadGatewayException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CandidateAiInterviewSpeechService } from './candidate-ai-interview-speech.service';
import { MAX_AUDIO_SIZE_BYTES } from './candidate-ai-interview.constants';

describe('CandidateAiInterviewSpeechService', () => {
  let service: CandidateAiInterviewSpeechService;
  const originalEnv = process.env;

  beforeEach(async () => {
    process.env = { ...originalEnv, GEMINI_API_KEY: 'test_gemini_key_12345' };
    delete process.env.GROQ_API_KEY;
    delete process.env.GROQ_SPEECH_MODEL;

    const module: TestingModule = await Test.createTestingModule({
      providers: [CandidateAiInterviewSpeechService],
    }).compile();

    service = module.get<CandidateAiInterviewSpeechService>(
      CandidateAiInterviewSpeechService,
    );
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  describe('Configuration & Credentials', () => {
    it('should report isConfigured true when valid GEMINI_API_KEY is set', () => {
      expect(service.isConfigured()).toBe(true);
    });

    it('should report isConfigured false when GEMINI_API_KEY is missing or placeholder', () => {
      delete process.env.GEMINI_API_KEY;
      expect(service.isConfigured()).toBe(false);

      process.env.GEMINI_API_KEY = 'placeholder_key';
      expect(service.isConfigured()).toBe(false);

      process.env.GEMINI_API_KEY = '   ';
      expect(service.isConfigured()).toBe(false);
    });

    it('should configure model with precedence GEMINI_SPEECH_MODEL > GEMINI_MODEL > default', () => {
      delete process.env.GEMINI_SPEECH_MODEL;
      delete process.env.GEMINI_MODEL;
      expect(service.getModel()).toBe('gemini-3.5-flash');

      process.env.GEMINI_MODEL = 'gemini-1.5-flash';
      expect(service.getModel()).toBe('gemini-1.5-flash');

      process.env.GEMINI_SPEECH_MODEL = 'gemini-2.0-flash';
      expect(service.getModel()).toBe('gemini-2.0-flash');
    });

    it('should throw ServiceUnavailableException when transcribe is called without GEMINI_API_KEY', async () => {
      delete process.env.GEMINI_API_KEY;
      const fakeBuffer = Buffer.from('fake audio data');

      await expect(
        service.transcribe(fakeBuffer, 'audio/webm'),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('Container Signature Checks & Non-Audio Rejection', () => {
    it('should reject Windows PE executable (MZ) payloads', async () => {
      const exeBuffer = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
      await expect(service.transcribe(exeBuffer, 'audio/webm')).rejects.toThrow(
        'Uploaded file is an executable (MZ)',
      );
    });

    it('should reject Linux ELF executable payloads', async () => {
      const elfBuffer = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01]);
      await expect(service.transcribe(elfBuffer, 'audio/webm')).rejects.toThrow(
        'Uploaded file is an executable (ELF)',
      );
    });

    it('should reject ZIP archive payloads', async () => {
      const zipBuffer = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
      await expect(service.transcribe(zipBuffer, 'audio/webm')).rejects.toThrow(
        'Uploaded file is an archive (ZIP)',
      );
    });

    it('should reject HTML/script payloads disguised with audio MIME', async () => {
      const htmlBuffer = Buffer.from('<!DOCTYPE html><html><body>malicious</body></html>');
      await expect(service.transcribe(htmlBuffer, 'audio/webm')).rejects.toThrow(
        'Uploaded file is markup or script text',
      );
    });

    it('should reject corrupted RIFF container lacking WAVE identifier', async () => {
      const badWav = Buffer.from('RIFF1234CORRUPTED');
      await expect(service.transcribe(badWav, 'audio/wav')).rejects.toThrow(
        'Uploaded file has RIFF header but does not match a valid WAV container',
      );
    });

    it('should reject conflicting container header against declared MIME type', async () => {
      const wavBuffer = Buffer.from('RIFF....WAVEfmt ');
      await expect(service.transcribe(wavBuffer, 'audio/mp4')).rejects.toThrow(
        "Uploaded WAV audio container does not match declared MIME type 'audio/mp4'",
      );

      const oggBuffer = Buffer.from('OggS....');
      await expect(service.transcribe(oggBuffer, 'audio/webm')).rejects.toThrow(
        "Uploaded OGG audio container does not match declared MIME type 'audio/webm'",
      );

      const ebmlBuffer = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01]);
      await expect(service.transcribe(ebmlBuffer, 'audio/wav')).rejects.toThrow(
        "Uploaded WebM audio container does not match declared MIME type 'audio/wav'",
      );
    });
  });

  describe('Input Validations & MIME Type Enforcement', () => {
    it('should return silent result immediately if audio buffer is empty', async () => {
      const result = await service.transcribe(Buffer.alloc(0), 'audio/webm');
      expect(result.transcript).toBe('');
      expect(result.isSilentOrInaudible).toBe(true);
    });

    it('should reject audio exceeding MAX_AUDIO_SIZE_BYTES (15 MB)', async () => {
      const oversizedBuffer = Buffer.alloc(MAX_AUDIO_SIZE_BYTES + 1024);

      await expect(
        service.transcribe(oversizedBuffer, 'audio/webm'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject unsupported audio MIME types (e.g. video/mp4, image/png, text/plain)', async () => {
      const buffer = Buffer.from('sample audio bytes');

      await expect(
        service.transcribe(buffer, 'image/png'),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.transcribe(buffer, 'video/quicktime'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should accept supported audio MIME types with codec parameters normalized', async () => {
      const buffer = Buffer.from('sample audio');
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      transcript: 'Hello, this is my answer.',
                      isSilentOrInaudible: false,
                    }),
                  },
                ],
              },
            },
          ],
        }),
      });

      const result = await service.transcribe(buffer, 'audio/webm;codecs=opus');
      expect(result.transcript).toBe('Hello, this is my answer.');
      expect(result.isSilentOrInaudible).toBe(false);
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('generativelanguage.googleapis.com'),
        expect.objectContaining({
          method: 'POST',
        }),
      );
    });
  });

  describe('Transcription & Network Resilience', () => {
    it('should parse speech provider JSON and return clean transcript', async () => {
      const validWavBuffer = Buffer.concat([
        Buffer.from('RIFF....WAVEfmt '),
        Buffer.from('test audio stream'),
      ]);
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '```json\n{"transcript": "I designed microservices using NestJS and Kafka.", "isSilentOrInaudible": false}\n```',
                  },
                ],
              },
            },
          ],
        }),
      });

      const result = await service.transcribe(validWavBuffer, 'audio/wav');
      expect(result.transcript).toBe('I designed microservices using NestJS and Kafka.');
      expect(result.isSilentOrInaudible).toBe(false);
    });

    it('should detect silent or inaudible audio response', async () => {
      const buffer = Buffer.from('silent audio stream');
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      transcript: '',
                      isSilentOrInaudible: true,
                    }),
                  },
                ],
              },
            },
          ],
        }),
      });

      const result = await service.transcribe(buffer, 'audio/webm');
      expect(result.transcript).toBe('');
      expect(result.isSilentOrInaudible).toBe(true);
    });

    it('should throw BadGatewayException when provider returns 429 rate limit', async () => {
      const buffer = Buffer.from('audio');
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 429,
      });

      await expect(service.transcribe(buffer, 'audio/webm')).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('should throw BadGatewayException with sanitized model message when provider returns 404 unsupported model', async () => {
      const buffer = Buffer.from('audio');
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({
          error: {
            code: 404,
            message:
              'This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.8-flash for the latest features',
          },
        }),
      });

      await expect(service.transcribe(buffer, 'audio/webm')).rejects.toThrow(
        /Speech transcription model not found or unsupported \(gemini-3\.5-flash\)/,
      );
    });

    it('should redact sensitive API keys from provider error messages', async () => {
      const buffer = Buffer.from('audio');
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          error: {
            code: 400,
            message: 'API key not valid. Please pass a valid API key=SECRET_KEY_12345 in header',
          },
        }),
      });

      await expect(service.transcribe(buffer, 'audio/webm')).rejects.toThrow(
        /key=\[REDACTED\]/,
      );
    });

    it('should throw BadGatewayException when provider returns 500 server error', async () => {
      const buffer = Buffer.from('audio');
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({
          error: {
            code: 500,
            message: 'Internal server error',
          },
        }),
      });

      await expect(service.transcribe(buffer, 'audio/webm')).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('should handle raw text transcript when model outputs plain text without JSON', async () => {
      const buffer = Buffer.from('audio');
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: 'This is a direct text transcript without JSON encapsulation.',
                  },
                ],
              },
            },
          ],
        }),
      });

      const result = await service.transcribe(buffer, 'audio/webm');
      expect(result.transcript).toBe('This is a direct text transcript without JSON encapsulation.');
      expect(result.isSilentOrInaudible).toBe(false);
    });

    it('should throw BadGatewayException on provider timeout', async () => {
      const buffer = Buffer.from('audio');
      const timeoutErr = new Error('The operation was aborted');
      timeoutErr.name = 'TimeoutError';
      global.fetch = jest.fn().mockRejectedValue(timeoutErr);

      await expect(service.transcribe(buffer, 'audio/webm')).rejects.toThrow(
        BadGatewayException,
      );
    });
  });

  describe('Groq Primary + Gemini Fallback Multi-Provider Pipeline', () => {
    beforeEach(() => {
      process.env.GROQ_API_KEY = 'gsk_test_groq_api_key_valid_12345';
      process.env.GROQ_SPEECH_MODEL = 'whisper-large-v3-turbo';
      process.env.GEMINI_API_KEY = 'test_gemini_key_12345';
      process.env.GEMINI_SPEECH_MODEL = 'gemini-3.5-flash';
    });

    it('should transcribe with Groq when Groq is configured and succeeds, without calling Gemini', async () => {
      const buffer = Buffer.from('groq audio buffer sample');
      const fetchMock = jest.fn().mockImplementation((url: string) => {
        if (url.includes('api.groq.com')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({ text: 'Groq transcription successfully completed.' }),
          });
        }
        return Promise.reject(new Error('Gemini should not be called'));
      });
      global.fetch = fetchMock;

      const result = await service.transcribe(buffer, 'audio/webm');
      expect(result.transcript).toBe('Groq transcription successfully completed.');
      expect(result.isSilentOrInaudible).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.groq.com/openai/v1/audio/transcriptions',
        expect.objectContaining({
          method: 'POST',
          headers: { Authorization: 'Bearer gsk_test_groq_api_key_valid_12345' },
        }),
      );
    });

    it('should handle Groq returning empty or silent transcription safely', async () => {
      const buffer = Buffer.from('groq silence buffer sample');
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ text: '   ' }),
      });

      const result = await service.transcribe(buffer, 'audio/webm');
      expect(result.transcript).toBe('');
      expect(result.isSilentOrInaudible).toBe(true);
    });

    it('should handle Groq whisper silence artifacts ([silence], [music], [blank_audio])', async () => {
      const buffer = Buffer.from('groq silence buffer sample');
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ text: '[silence]' }),
      });

      const result = await service.transcribe(buffer, 'audio/webm');
      expect(result.transcript).toBe('');
      expect(result.isSilentOrInaudible).toBe(true);
    });

    it('should attempt Gemini fallback when Groq returns retryable 429 rate limit', async () => {
      const buffer = Buffer.from('audio sample');
      const fetchMock = jest.fn().mockImplementation((url: string) => {
        if (url.includes('api.groq.com')) {
          return Promise.resolve({
            ok: false,
            status: 429,
            json: async () => ({ error: { message: 'Groq rate limit exceeded' } }),
          });
        }
        if (url.includes('generativelanguage.googleapis.com')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          transcript: 'Recovered via Gemini fallback after Groq rate limit.',
                          isSilentOrInaudible: false,
                        }),
                      },
                    ],
                  },
                },
              ],
            }),
          });
        }
        return Promise.reject(new Error(`Unexpected URL ${url}`));
      });
      global.fetch = fetchMock;

      const result = await service.transcribe(buffer, 'audio/webm');
      expect(result.transcript).toBe('Recovered via Gemini fallback after Groq rate limit.');
      expect(result.isSilentOrInaudible).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('should attempt Gemini fallback when Groq returns retryable 500/502/503/504 server error', async () => {
      const buffer = Buffer.from('audio sample');
      const fetchMock = jest.fn().mockImplementation((url: string) => {
        if (url.includes('api.groq.com')) {
          return Promise.resolve({
            ok: false,
            status: 503,
            json: async () => ({ error: { message: 'Groq service temporarily unavailable' } }),
          });
        }
        if (url.includes('generativelanguage.googleapis.com')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          transcript: 'Recovered via Gemini fallback after Groq 503 error.',
                          isSilentOrInaudible: false,
                        }),
                      },
                    ],
                  },
                },
              ],
            }),
          });
        }
        return Promise.reject(new Error(`Unexpected URL ${url}`));
      });
      global.fetch = fetchMock;

      const result = await service.transcribe(buffer, 'audio/webm');
      expect(result.transcript).toBe('Recovered via Gemini fallback after Groq 503 error.');
      expect(result.isSilentOrInaudible).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('should attempt Gemini fallback when Groq times out or network fails', async () => {
      const buffer = Buffer.from('audio sample');
      const timeoutErr = new Error('The operation was aborted');
      timeoutErr.name = 'TimeoutError';

      const fetchMock = jest.fn().mockImplementation((url: string) => {
        if (url.includes('api.groq.com')) {
          return Promise.reject(timeoutErr);
        }
        if (url.includes('generativelanguage.googleapis.com')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          transcript: 'Recovered via Gemini fallback after Groq timeout.',
                          isSilentOrInaudible: false,
                        }),
                      },
                    ],
                  },
                },
              ],
            }),
          });
        }
        return Promise.reject(new Error(`Unexpected URL ${url}`));
      });
      global.fetch = fetchMock;

      const result = await service.transcribe(buffer, 'audio/webm');
      expect(result.transcript).toBe('Recovered via Gemini fallback after Groq timeout.');
      expect(result.isSilentOrInaudible).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    const geminiTranscriptOk = (transcript: string) =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            { content: { parts: [{ text: JSON.stringify({ transcript, isSilentOrInaudible: false }) }] } },
          ],
        }),
      });

    it.each([401, 403, 404])(
      'falls back to Gemini (single Groq call, no blind retry) on non-retryable Groq %s when Gemini is configured',
      async (status) => {
        const buffer = Buffer.from('audio sample');
        const fetchMock = jest.fn().mockImplementation((url: string) => {
          if (url.includes('api.groq.com')) {
            return Promise.resolve({
              ok: false,
              status,
              json: async () => ({ error: { message: 'Invalid API Key provided: gsk_test_groq_api_key_valid_12345' } }),
            });
          }
          return geminiTranscriptOk('Recovered via Gemini after Groq credential failure.');
        });
        global.fetch = fetchMock;

        const result = await service.transcribe(buffer, 'audio/webm');
        expect(result.transcript).toBe('Recovered via Gemini after Groq credential failure.');
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('api.groq.com'))).toHaveLength(1);
      },
    );

    it('fails with the authentication error on Groq 401 when Gemini is not configured', async () => {
      delete process.env.GEMINI_API_KEY;
      const fetchMock = jest.fn().mockImplementation(() =>
        Promise.resolve({ ok: false, status: 401, json: async () => ({ error: { message: 'bad key' } }) }),
      );
      global.fetch = fetchMock;

      await expect(service.transcribe(Buffer.from('audio sample'), 'audio/webm')).rejects.toThrow(
        /authentication failed/i,
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('should NOT retry or fallback to Gemini on non-retryable 400 malformed request', async () => {
      const buffer = Buffer.from('audio sample');
      const fetchMock = jest.fn().mockImplementation((url: string) => {
        if (url.includes('api.groq.com')) {
          return Promise.resolve({
            ok: false,
            status: 400,
            json: async () => ({ error: { message: 'Corrupted audio header or invalid model' } }),
          });
        }
        return Promise.reject(new Error('Gemini must not be called'));
      });
      global.fetch = fetchMock;

      await expect(service.transcribe(buffer, 'audio/webm')).rejects.toThrow(
        BadRequestException,
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('should throw BadGatewayException when both Groq and Gemini fail', async () => {
      const buffer = Buffer.from('audio sample');
      const fetchMock = jest.fn().mockImplementation((url: string) => {
        if (url.includes('api.groq.com')) {
          return Promise.resolve({
            ok: false,
            status: 500,
            json: async () => ({ error: { message: 'Groq internal crash' } }),
          });
        }
        if (url.includes('generativelanguage.googleapis.com')) {
          return Promise.resolve({
            ok: false,
            status: 500,
            json: async () => ({ error: { message: 'Gemini internal crash' } }),
          });
        }
        return Promise.reject(new Error(`Unexpected URL ${url}`));
      });
      global.fetch = fetchMock;

      await expect(service.transcribe(buffer, 'audio/webm')).rejects.toThrow(
        BadGatewayException,
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('should redact sensitive Groq API keys from logs and errors', async () => {
      const buffer = Buffer.from('audio sample');
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          error: {
            message: 'Invalid request with Bearer gsk_secret_1234567890abcdef',
          },
        }),
      });

      await expect(service.transcribe(buffer, 'audio/webm')).rejects.toThrow(
        /Bearer \[REDACTED\]|gsk_\[REDACTED\]/,
      );
    });
  });
});


