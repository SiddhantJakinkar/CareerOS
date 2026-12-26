import { questionIndexSchema } from '../middleware/validate.js';
import { trusted } from 'mongoose';
import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import { geminiService } from '../ai/gemini.service.js';
import { transcribeAudio } from '../ai/whisper.service.js';
import { Interview } from '../models/Interview.js';
import { AppError } from '../middleware/errorHandler.js';
import { recordPracticeAnswer } from '../services/practice.service.js';
import { assertAllowedExtension, assertFileSignature } from '../utils/fileValidation.js';

export const voiceEvaluateSchema = z.object({
  interviewId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid interviewId'),
  questionIndex: questionIndexSchema,
  transcript: z.string().max(15000).optional(),
});

export async function transcribeVoice(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.file) throw new AppError('No audio file uploaded', 400);
    assertAllowedExtension(req.file.originalname, ['mp3', 'wav', 'webm', 'ogg', 'm4a', 'mp4']);
    assertFileSignature(req.file.buffer, req.file.mimetype);

    const transcript = req.body?.provider === 'gemini'
      ? await geminiService.transcribeSpeech(req.user!.userId, req.file.buffer, req.file.mimetype)
      : await transcribeAudio(req.file.buffer, req.file.mimetype);
    res.json({ success: true, data: { transcript } });
  } catch (error) {
    next(error);
  }
}

export async function evaluateVoice(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { interviewId, transcript: textAnswer } = req.body;

    const interview = await Interview.findOne({
      _id: interviewId,
      userId,
      type: trusted({ $in: ['voice', 'video'] }),
    });
    if (!interview) throw new AppError('Voice interview not found', 404);

    if (interview.status !== 'in_progress' || interview.currentQuestionIndex !== req.body.questionIndex) {
      throw new AppError('This question was already answered.', 409);
    }
    let transcript = typeof textAnswer === 'string' ? textAnswer.trim() : '';
    if (!transcript) {
      if (!req.file) throw new AppError('No audio file uploaded', 400);
      assertAllowedExtension(req.file.originalname, ['mp3', 'wav', 'webm', 'ogg', 'm4a', 'mp4']);
      assertFileSignature(req.file.buffer, req.file.mimetype);
      transcript = await transcribeAudio(req.file.buffer, req.file.mimetype);
    }

    if (!transcript) throw new AppError('Could not transcribe your answer. Type your response instead.', 400);
    const result = await recordPracticeAnswer(userId, interview, transcript, req.body.questionIndex, { transcript });
    res.json({ success: true, data: { ...result, transcript } });
  } catch (error) {
    next(error);
  }
}
