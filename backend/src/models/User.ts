import mongoose, { Document, Schema } from 'mongoose';

export interface IUser extends Document {
  name: string;
  email: string;
  password?: string;
  googleId?: string;
  role: 'user' | 'admin' | 'counselor';
  assignedCollege?: string;
  isEmailVerified: boolean;
  emailVerificationToken?: string;
  emailVerificationExpires?: Date;
  totpEnabled: boolean;
  totpSecret?: string;
  onboardingCompleted: boolean;
  failedLoginAttempts: number;
  lockUntil?: Date;
  refreshToken?: string;
  sessionVersion?: number;
  passwordResetHash?: string;
  passwordResetExpires?: Date;
  passwordResetRequestedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  isLocked: boolean;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    password: { type: String, select: false },
    googleId: { type: String, sparse: true, index: true },
    role: { type: String, enum: ['user', 'admin', 'counselor'], default: 'user', index: true },
    assignedCollege: { type: String, trim: true, maxlength: 200 },
    isEmailVerified: { type: Boolean, default: false },
    emailVerificationToken: { type: String, select: false },
    emailVerificationExpires: { type: Date, select: false },
    totpEnabled: { type: Boolean, default: false },
    totpSecret: { type: String, select: false },
    onboardingCompleted: { type: Boolean, default: false },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date },
    refreshToken: { type: String, select: false },
    sessionVersion: { type: Number, select: false },
    passwordResetHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    passwordResetRequestedAt: { type: Date, select: false },
  },
  { timestamps: true }
);

userSchema.index({ passwordResetHash: 1 }, { unique: true, sparse: true });
userSchema.index({ emailVerificationToken: 1 }, { sparse: true });

userSchema.virtual('isLocked').get(function (this: IUser) {
  return !!(this.lockUntil && this.lockUntil > new Date());
});

export const User = mongoose.model<IUser>('User', userSchema);
