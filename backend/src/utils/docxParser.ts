import { unzipSync } from 'fflate';
import { SaxesParser } from 'saxes';
import { AppError } from '../middleware/errorHandler.js';

export function extractTextFromDocx(buffer: Buffer): string {
  const document = 'word/document.xml';
  try {
    let found = false;
    const files = unzipSync(buffer, {
      filter: ({ name, originalSize }) => {
        if (name !== document) return false;
        if (found || originalSize > 8 * 1024 * 1024) throw new Error('Invalid document size');
        found = true;
        return true;
      },
    });
    if (!files[document]) throw new Error('Missing Word document');

    const parser = new SaxesParser({ xmlns: true });
    let inText = false;
    let text = '';
    parser.on('doctype', () => { throw new Error('Unexpected doctype'); });
    parser.on('opentag', ({ local }) => {
      inText = local === 't';
      if (local === 'br' || local === 'tab') text += ' ';
    });
    parser.on('text', (value) => { if (inText) text += value; });
    parser.on('closetag', ({ local }) => {
      inText = false;
      if (local === 'p') text += '\n';
    });
    parser.write(new TextDecoder('utf-8', { fatal: true }).decode(files[document])).close();
    return text.trim();
  } catch {
    throw new AppError('Could not read this DOCX. Please export it again or use a PDF.', 400);
  }
}
