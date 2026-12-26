import { ToolArt } from '@/components/ToolArt';
import { tools } from './placementTools';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { Link } from 'react-router-dom';

interface ToolPreviewProps {
  index: number | null;
  onChange: (index: number | null) => void;
  onClose: () => void;
}

export function ToolPreview({ index, onChange, onClose }: ToolPreviewProps) {
  const current = index ?? 0;
  const { name, color, Example } = tools[current];
  return (
    <Dialog.Root open={index !== null} onOpenChange={open => { if (!open) onChange(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[#0b1a3e]/45 backdrop-blur-sm" />
        <Dialog.Content className="public-page demo-window" onCloseAutoFocus={onClose}>
          <div className="flex items-center justify-between">
            <Dialog.Description className="text-sm font-semibold text-text-muted">Interactive demo · Sample data</Dialog.Description>
            <Dialog.Close className="circle-control" aria-label="Close demo"><X size={18} /></Dialog.Close>
          </div>
          <Dialog.Title className="my-4 flex items-center gap-3 text-xl font-bold tracking-tight" aria-live="polite">
            <ToolArt index={current} /> {name}
          </Dialog.Title>
          <div className="tool-example" style={{ background: color }}><Example /></div>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <button aria-label="Previous demo" className="circle-control" onClick={() => onChange((current + tools.length - 1) % tools.length)}><ArrowLeft size={18} /></button>
            <span className="text-sm text-text-muted">{current + 1} / {tools.length}</span>
            <button aria-label="Next demo" className="circle-control" onClick={() => onChange((current + 1) % tools.length)}><ArrowRight size={18} /></button>
            <Link to="/register" className="flight-button ml-auto">Get started <ArrowRight size={16} /></Link>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
