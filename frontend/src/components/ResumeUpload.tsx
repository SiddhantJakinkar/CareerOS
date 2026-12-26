import { useRef, useState } from 'react';
import { FileCheck, Upload } from 'lucide-react';
import { ToolArt } from './ToolArt';
import { Button } from './ui/button';
import { cn } from '@/lib/utils';

interface ResumeUploadProps {
  onUpload: (file: File) => Promise<void>;
  fileName?: string;
  busy: boolean;
  disabled?: boolean;
  optional?: boolean;
}

export function ResumeUpload({ onUpload, busy, fileName, disabled, optional }: ResumeUploadProps) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');

  function select(file?: File) {
    if (disabled || busy || !file) return;
    if (!/\.(pdf|docx)$/i.test(file.name)) {
      setError('Choose a PDF or DOCX file.');
    } else if (file.size > 10 * 1024 * 1024) {
      setError('Choose a smaller file. The maximum size is 10 MB.');
    } else {
      setError('');
      void onUpload(file);
    }
  }

  return (
    <div
      className={cn(
        'flex flex-col items-center rounded-2xl border-2 border-dashed border-primary/25 bg-primary/4 px-4 py-7 text-center transition-colors',
        !optional && !fileName && 'sm:py-12',
        dragging && 'border-primary bg-primary/10'
      )}
      onDragOver={event => { event.preventDefault(); setDragging(!busy && !disabled); }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => {
        event.preventDefault();
        setDragging(false);
        select(event.dataTransfer.files[0]);
      }}
    >
      {fileName ? <FileCheck size={36} className="mb-3 text-success" /> : <div className="mb-3 [&>.tool-art]:w-20"><ToolArt index={0} /></div>}
      <h3 className="max-w-full text-xl font-bold tracking-tight [overflow-wrap:anywhere]">
        {fileName || (optional ? 'Add a resume (optional)' : 'Upload Your Resume')}
      </h3>
      <p className="mt-2 mb-5 text-sm text-text-muted">
        {busy ? 'Uploading your resume…' : 'Drop a PDF or DOCX here, up to 10 MB.'}
      </p>
      <input type="file" accept=".pdf,.docx" ref={input} hidden disabled={busy || disabled}
        onChange={event => { select(event.target.files?.[0]); event.target.value = ''; }} />
      <Button type="button" onClick={() => input.current?.click()} loading={busy} disabled={disabled}
        className="rounded-full" variant={fileName ? 'secondary' : 'default'}>
        <Upload size={16} /> {fileName ? 'Replace resume' : 'Choose file'}
      </Button>
      {error && <p className="mt-3 text-sm text-error" role="alert">{error}</p>}
    </div>
  );
}
