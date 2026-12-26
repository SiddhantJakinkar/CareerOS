import path from 'path';
import { AppError } from '../middleware/errorHandler.js';

const SIGNATURES: Record<string, number[][]> = {
  'application/pdf': [[0x25, 0x50, 0x44, 0x46]], // %PDF
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [
    [0x50, 0x4b, 0x03, 0x04], // ZIP/DOCX
  ],
  'audio/mpeg': [[0xff, 0xfb], [0xff, 0xf3], [0xff, 0xf2], [0x49, 0x44, 0x33]],
  'audio/wav': [[0x52, 0x49, 0x46, 0x46]],
  'audio/webm': [[0x1a, 0x45, 0xdf, 0xa3]],
  'audio/ogg': [[0x4f, 0x67, 0x67, 0x53]], // OggS
  'video/webm': [[0x1a, 0x45, 0xdf, 0xa3]],
  'video/mpeg': [[0x00, 0x00, 0x01, 0xba], [0x00, 0x00, 0x01, 0xb3], [0x49, 0x44, 0x33]],
};

const FTYP_MIME_TYPES = new Set(['video/mp4', 'audio/mp4', 'video/quicktime']);
const QUICKTIME_ATOMS = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip']);

function matchesSignature(buffer: Buffer, signature: number[], offset = 0): boolean {
  if (buffer.length < offset + signature.length) return false;
  return signature.every((byte, i) => buffer[offset + i] === byte);
}

function isValidIsoBmffHeader(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 8) return false;
  const atomSize = buffer.readUInt32BE(0);
  const atom = buffer.slice(4, 8).toString('ascii');

  if (mimeType !== 'video/quicktime') {
    if (atom !== 'ftyp' || buffer.length < 12) return false;
  } else {
    if (!QUICKTIME_ATOMS.has(atom)) return false;
    if (atom === 'ftyp' && buffer.length < 12) return false;
  }

  if (atomSize === 0) return true;
  if (atomSize === 1) {
    if (buffer.length < 16) return false;
    const hi = buffer.readUInt32BE(8);
    const lo = buffer.readUInt32BE(12);
    const extSize = hi * 2 ** 32 + lo;
    return extSize >= 16 && extSize <= buffer.length;
  }
  const minAtomSize = atom === 'ftyp' ? 12 : 8;
  return atomSize >= minAtomSize && atomSize <= buffer.length;
}

export function assertFileSignature(buffer: Buffer, mimeType: string): void {
  if (FTYP_MIME_TYPES.has(mimeType)) {
    if (!isValidIsoBmffHeader(buffer, mimeType)) {
      throw new AppError('File content does not match declared type', 400);
    }
    return;
  }

  const patterns = SIGNATURES[mimeType];
  if (!patterns) {
    throw new AppError('Unsupported file type', 400);
  }

  const ok = patterns.some((sig) => matchesSignature(buffer, sig));
  if (!ok) {
    throw new AppError('File content does not match declared type', 400);
  }
}

export function assertAllowedExtension(filename: string, allowed: string[]): void {
  const ext = filename.split('.').pop()?.toLowerCase();
  if (!ext || !allowed.includes(ext)) {
    throw new AppError(`Invalid file extension. Allowed: ${allowed.join(', ')}`, 400);
  }
}

export function sanitizeFileName(filename: string): string {
  const base = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const trimmed = base.replace(/^\.+/, '') || 'upload';
  return trimmed.slice(0, 120);
}
