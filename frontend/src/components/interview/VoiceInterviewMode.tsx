import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getErrorMessage, isWhisperQuotaError } from '@/services/api';
import { voiceApi } from '@/services/endpoints';

interface VoiceProps {
  question: string;
  busy: boolean;
  useGemini: boolean;
  setUseGemini: (enabled: boolean) => void;
  setBusy: (busy: boolean) => void;
  onTranscript: (text: string) => void;
}

export function VoiceInterviewMode({ question, busy, setBusy, useGemini, setUseGemini, onTranscript }: VoiceProps) {
  const [recording, setRecording] = useState(false);
  const [failed, setFailed] = useState<{ audio: Blob; reason: string; gemini: boolean; quota: boolean }>();
  const recorder = useRef<MediaRecorder | null>(null);
  const mounted = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  function speak() {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(question);
    speech.rate = 0.94;
    window.speechSynthesis.speak(speech);
  }

  useEffect(() => {
    mounted.current = true;
    if ('speechSynthesis' in window) {
      const speech = new SpeechSynthesisUtterance(question);
      speech.rate = 0.94;
      window.speechSynthesis.speak(speech);
    }
    return () => {
      mounted.current = false;
      window.clearTimeout(timer.current);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      const active = recorder.current;
      if (active) {
        active.onstop = null;
        if (active.state !== 'inactive') active.stop();
        active.stream.getTracks().forEach(track => track.stop());
      }
    };
  }, [question]);

  async function transcribe(audio: Blob, gemini: boolean) {
    setBusy(true);
    try {
      if (!audio.size) throw new Error('No audio captured.');
      const result = await voiceApi.transcribe(audio, gemini ? 'gemini' : 'whisper');
      const text = result.data.data.transcript.trim();
      if (!text) throw new Error('No words detected.');
      if (mounted.current) {
        setFailed(undefined);
        onTranscript(text);
      }
    } catch (error) {
      if (mounted.current) setFailed({ audio, reason: getErrorMessage(error), gemini, quota: isWhisperQuotaError(error) });
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  async function record() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    let stream: MediaStream | undefined;
    setBusy(true);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const active = new MediaRecorder(stream);
      recorder.current = active;
      const chunks: Blob[] = [];
      active.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      active.onstop = async () => {
        window.clearTimeout(timer.current);
        active.stream.getTracks().forEach(track => track.stop());
        recorder.current = null;
        setRecording(false);
        await transcribe(new Blob(chunks, { type: active.mimeType || 'audio/webm' }), useGemini);
      };
      active.start();
      setFailed(undefined);
      setRecording(true);
      timer.current = window.setTimeout(() => { if (active.state === 'recording') active.stop(); }, 120000);
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      if (mounted.current) {
        setBusy(false);
        toast.error('Microphone unavailable. Check browser permission or type your answer.');
      }
    }
  }

  return <div className="my-4 space-y-2">
    <label className="flex items-start gap-2 text-sm text-text-secondary">
      <input className="mt-1" type="checkbox" checked={useGemini} disabled={busy} onChange={event => setUseGemini(event.target.checked)} />
      Use Gemini instead of Whisper for new recordings in this round
    </label>
    {failed && <div className="space-y-2 rounded-xl bg-warning/10 p-3 text-sm text-warning">
      <p role="alert">{failed.reason}</p>
      <p>Type below or record a new answer. Your current clip stays here until you leave or start recording again.</p>
      {failed.audio.size > 0 && <div className="flex flex-wrap gap-2">
        {failed.quota ? <Button size="sm" className="h-auto min-h-10 whitespace-normal" disabled={busy}
          onClick={() => { setUseGemini(true); void transcribe(failed.audio, true); }}>
          Use Gemini for this clip and round
        </Button> : <Button size="sm" className="h-auto min-h-10 whitespace-normal" variant="secondary" disabled={busy}
          onClick={() => transcribe(failed.audio, failed.gemini)}>
          Retry with {failed.gemini ? 'Gemini' : 'Whisper'}
        </Button>}
        {!failed.gemini && <Button size="sm" className="h-auto min-h-10 whitespace-normal" variant="secondary" disabled={busy}
          onClick={() => transcribe(failed.audio, true)}>Transcribe clip with Gemini</Button>}
      </div>}
    </div>}
    <div className="flex flex-wrap gap-2">
      {recording ? <Button variant="destructive" onClick={() => recorder.current?.stop()}>
        <Square size={15} /> Stop recording
      </Button> : <Button loading={busy} onClick={record}><Mic size={17} /> Record answer</Button>}
      {'speechSynthesis' in window && <Button variant="secondary" disabled={busy} onClick={speak}>
        <Volume2 size={17} /> Replay question
      </Button>}
    </div>
    <p className="text-xs text-text-muted" role="status">{recording ? 'Listening · Stops after two minutes'
      : busy ? 'Preparing your transcript…' : 'Recordings are sent for transcription. Edit the text below before submitting.'}</p>
  </div>;
}
