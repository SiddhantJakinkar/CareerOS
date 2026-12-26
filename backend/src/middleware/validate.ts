import { Request, Response, NextFunction } from 'express';
import { z, ZodSchema, ZodError } from 'zod';
import { AppError } from './errorHandler.js';

type ValidationTarget = 'body' | 'query' | 'params';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const objectIdSchema = z.string().regex(OBJECT_ID_REGEX, 'Invalid ID format');

// Multipart form fields arrive as strings. Missing or blank indices must never default to question zero.
export const questionIndexSchema = z.union([z.number(), z.string().regex(/^[0-9]+$/).transform(Number)])
  .pipe(z.number().int().nonnegative().safe());

export function objectIdParamSchema(paramName = 'id') {
  return z.object({
    [paramName]: z.string().regex(OBJECT_ID_REGEX, `Invalid ${paramName}`),
  });
}

export function validate(schema: ZodSchema, target: ValidationTarget = 'body') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const parsed = schema.parse(req[target]);
      req[target] = parsed;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const messages = error.errors.map((e) => `${e.path.join('.')}: ${e.message}`);
        next(new AppError(messages.join('; '), 400));
        return;
      }
      next(error);
    }
  };
}
