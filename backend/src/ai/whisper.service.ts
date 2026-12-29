import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { AppError } from '../middleware/errorHandler.js';

interface WhisperResponse {
  text: string;
}

export async function transcribeAudio(audioBuffer: Buffer, mimeType: string): Promise<string> {
  if (!env.WHISPER_API_KEY) {
    throw new AppError('Voice transcription service not configured.', 503);
  }

  const formData = new FormData();
  const blob = new Blob([audioBuffer], { type: mimeType });
  const extensions: Record<string, string> = {
    'audio/mpeg': 'mp3', 'audio/mp4': 'mp4', 'video/mp4': 'mp4',
    'audio/wav': 'wav', 'audio/ogg': 'ogg', 'video/quicktime': 'mov', 'video/mpeg': 'mpeg',
  };
  formData.append('file', blob, 'audio.' + (extensions[mimeType.split(';')[0]] ?? 'webm'));
  formData.append('model', 'whisper-1');
  formData.append('language', 'en');

  try {
    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.WHISPER_API_KEY}`,
      },
      body: formData,
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: { code?: string; type?: string } } | null;
      const quota = [body?.error?.code, body?.error?.type].includes('insufficient_quota');
      logger.warn('Transcription rejected', { status: response.status, quota });
      if (response.status === 429) {
        if (quota) {
          throw new AppError('Whisper quota exhausted. Choose Gemini or type your answer.', 429, 'WHISPER_QUOTA');
        }
        throw new AppError('Transcription is busy. Try again shortly or type your answer.', 429);
      }
      throw new AppError('Audio transcription failed. Try another recording or type your answer.', 502);
    }

    const data = (await response.json()) as WhisperResponse;
    if (!data.text?.trim()) throw new AppError('No speech detected. Try again or type your answer.', 422);
    return data.text.trim();
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.warn('Could not reach transcription service');
    throw new AppError('Transcription unavailable. Type your answer to continue.', 503);
  }
}
