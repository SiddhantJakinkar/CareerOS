import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IAnswerSubmission {
  questionId: string;
  answer: string;
  isCorrect: boolean;
  pointsEarned: number;
  timeSpent: number;
}

export interface ICodingResult extends Document {
  userId: Types.ObjectId;
  testId: Types.ObjectId;
  attemptId?: string;
  category: string;
  score: number;
  maxScore: number;
  percentage: number;
  answers: IAnswerSubmission[];
  topicAnalysis: Record<string, { correct: number; total: number; percentage: number }>;
  weakAreas: string[];
  recommendations: string[];
  timeTaken: number;
  completedAt: Date;
  createdAt: Date;
}

const codingResultSchema = new Schema<ICodingResult>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    testId: { type: Schema.Types.ObjectId, ref: 'CodingTest', required: true },
    attemptId: String,
    category: { type: String, required: true },
    score: { type: Number, default: 0 },
    maxScore: { type: Number, default: 100 },
    percentage: { type: Number, default: 0 },
    answers: [
      {
        questionId: String,
        answer: String,
        isCorrect: Boolean,
        pointsEarned: Number,
        timeSpent: Number,
      },
    ],
    // This complete record is computed by the grader. A Mongoose Map rejects labels like "Node.js".
    topicAnalysis: { type: Schema.Types.Mixed, default: () => ({}) },
    weakAreas: { type: [String], default: [] },
    recommendations: { type: [String], default: [] },
    timeTaken: { type: Number, default: 0 },
    completedAt: { type: Date, default: Date.now },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

codingResultSchema.index({ userId: 1, completedAt: -1 });
// Old attempts have no key. New clients reuse one key for every delivery of the same attempt.
codingResultSchema.index({ userId: 1, attemptId: 1 }, {
  unique: true, partialFilterExpression: { attemptId: { $type: 'string' } },
});

export const CodingResult = mongoose.model<ICodingResult>('CodingResult', codingResultSchema);
