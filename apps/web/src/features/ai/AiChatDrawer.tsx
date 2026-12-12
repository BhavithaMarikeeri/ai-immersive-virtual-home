import { useRef, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import {
  Check,
  Mic,
  MicOff,
  Palette,
  RefreshCw,
  Send,
  Sparkles,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import {
  STYLE_LIST,
  applyCommand,
  commandReply,
  furnishPlan,
  parseCommand,
  type PlanDocument,
  type StyleName,
} from '@aih/shared';
import { Badge, Button, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { usePlanStore } from '@/store/planStore';
import { useUiStore } from '@/store/uiStore';

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  appliedCommand?: boolean;
}

type SpeechRecCtor = new () => {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const QUICK_PROMPTS = [
  'Make the living room bigger',
  'Paint the bedroom sage green',
  'Swap the sofa for a sectional',
  'ವಾಸದ ಕೋಣೆ ದೊಡ್ಡದು ಮಾಡು',
];

export function AiChatDrawer() {
  const plan = usePlanStore((s) => s.plan);
  const setPlan = usePlanStore((s) => s.setPlan);
  const undo = usePlanStore((s) => s.undo);
  const lang = useUiStore((s) => s.lang);
  const offlineAi = useUiStore((s) => s.offlineAi);

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'chat' | 'tools'>('chat');
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [listening, setListening] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'I can inspect your current floor plan and execute edits directly. Try a command or speak in English / ಕನ್ನಡ.',
    },
  ]);

  // Auto-furnish & Palette state
  const [furnishPending, setFurnishPending] = useState(false);
  const [style, setStyle] = useState<StyleName>(plan.style);
  const [mood, setMood] = useState<'calm' | 'energetic' | 'warm' | 'luxury' | 'nature'>('calm');
  const [paletteResult, setPaletteResult] = useState<{ colors: string[]; materials: string[]; note: string; source: string } | null>(null);
  const recRef = useRef<InstanceType<SpeechRecCtor> | null>(null);

  async function sendPrompt(rawText: string) {
    const message = rawText.trim();
    if (!message || streaming) return;
    setInput('');
    const userMsg: ChatMsg = { id: `u_${Date.now()}`, role: 'user', text: message };
    const botId = `a_${Date.now()}`;
    setMessages((prev) => [...prev, userMsg, { id: botId, role: 'assistant', text: '' }]);
    setStreaming(true);

    try {
      const base = import.meta.env.VITE_API_URL ?? '';
      const access = sessionStorage.getItem('aih-access');
      const res = await fetch(`${base}/api/v1/ai/chat`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(access ? { Authorization: `Bearer ${access}` } : {}),
        },
        body: JSON.stringify({ message, plan, lang }),
      });

      if (!res.ok || !res.body) throw new Error('Stream unavailable');
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let fullText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const events = buf.split('\n\n');
        buf = events.pop() ?? '';
        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith('data:')) continue;
          const payload = JSON.parse(line.slice(5).trim()) as {
            token?: string;
            done?: boolean;
            command?: unknown;
            plan?: PlanDocument;
          };
          if (payload.token) {
            fullText += payload.token;
            setMessages((prev) => prev.map((m) => (m.id === botId ? { ...m, text: fullText } : m)));
          }
          if (payload.done && payload.command && payload.plan) {
            setPlan(payload.plan);
            setMessages((prev) => prev.map((m) => (m.id === botId ? { ...m, appliedCommand: true } : m)));
          }
        }
      }
    } catch {
      const cmd = parseCommand(message);
      const next = cmd ? applyCommand(plan, cmd) : plan;
      if (cmd) setPlan(next);
      const reply = commandReply(cmd, lang);
      setMessages((prev) => prev.map((m) => (m.id === botId ? { ...m, text: reply, appliedCommand: Boolean(cmd) } : m)));
    } finally {
      setStreaming(false);
    }
  }

  function toggleVoice() {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as { SpeechRecognition?: SpeechRecCtor; webkitSpeechRecognition?: SpeechRecCtor };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) {
      toast.error('Voice input not supported in this browser');
      return;
    }
    const rec = new Ctor();
    rec.lang = lang === 'kn' ? 'kn-IN' : 'en-IN';
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript ?? '';
      if (transcript) void sendPrompt(transcript);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  async function runAutoFurnish() {
    try {
      const res = await api<{ plan: PlanDocument }>('/api/v1/ai/furnish', {
        method: 'POST',
        body: JSON.stringify({ plan }),
      });
      setPlan(res.plan);
    } catch {
      setPlan(furnishPlan({ ...plan, furniture: [] }));
    }
    setFurnishPending(true);
    toast.success('Auto-furnished rooms — Accept, Regenerate, or Undo');
  }

  async function runPalette() {
    try {
      const res = await api<{ colors: string[]; materials: string[]; note: string; source: string }>('/api/v1/ai/palette', {
        method: 'POST',
        body: JSON.stringify({ style, mood }),
      });
      setPaletteResult(res);
    } catch {
      setPaletteResult({
        colors: ['#F4EFE4', '#B7C4B2', '#E7E2DC', '#1F6F6A'],
        materials: ['oak', 'linen', 'limewash'],
        note: `${style} ${mood} offline palette`,
        source: 'rules',
      });
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open AI Architect"
        className="fixed bottom-5 right-5 z-40 rounded-full bg-gradient-to-r from-[#E8B86D] to-[#2EE6D6] text-[#070B14] px-4 py-2.5 text-xs font-bold shadow-2xl flex items-center gap-2 hover:brightness-110 transition"
      >
        <Sparkles className="w-4 h-4" />
        <span>AI Architect</span>
      </button>

      {open && (
        <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md glass border-y-0 border-r-0 flex flex-col shadow-2xl">
          <div className="p-4 border-b border-line flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-gold" />
              <span className="font-display font-bold text-foam">AI Design Assistant</span>
              {offlineAi && <Badge tone="gold">Offline AI</Badge>}
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close AI drawer" className="p-1.5 rounded-lg hover:bg-white/10 text-mute">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-4 pt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setTab('chat')}
              className={`flex-1 py-1.5 rounded-xl text-xs font-medium ${tab === 'chat' ? 'bg-[#E8B86D] text-[#070B14]' : 'bg-white/5 text-mute'}`}
            >
              Chat & Voice Commands
            </button>
            <button
              type="button"
              onClick={() => setTab('tools')}
              className={`flex-1 py-1.5 rounded-xl text-xs font-medium ${tab === 'tools' ? 'bg-[#E8B86D] text-[#070B14]' : 'bg-white/5 text-mute'}`}
            >
              Auto-Furnish & Palette
            </button>
          </div>

          {tab === 'chat' ? (
            <>
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-2xl p-3 text-xs leading-relaxed ${
                      m.role === 'user' ? 'bg-[#2EE6D6]/15 border border-[#2EE6D6]/30 ml-8 text-foam' : 'glass mr-6 text-foam'
                    }`}
                  >
                    <p>{m.text || '...'}</p>
                    {m.appliedCommand && (
                      <button
                        type="button"
                        onClick={() => {
                          undo();
                          toast.success('Reverted AI edit');
                        }}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] text-gold hover:underline"
                      >
                        <Undo2 className="w-3 h-3" /> Undo edit
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="px-4 pb-2 flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendPrompt(q)}
                    className="rounded-full border border-line bg-white/5 px-2.5 py-1 text-[11px] text-mute hover:text-gold hover:border-gold/40"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  void sendPrompt(input);
                }}
                className="p-4 border-t border-line flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={toggleVoice}
                  aria-label="Voice input"
                  className={`p-2.5 rounded-xl border transition ${listening ? 'border-[#ff8b7a] bg-[#ff8b7a]/20 text-[#ff8b7a]' : 'border-line bg-white/5 text-teal'}`}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={lang === 'kn' ? 'ಆದೇಶವನ್ನು ಹೇಳಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ...' : 'Ask or command (e.g. paint bedroom sage)...'}
                  className="flex-1 rounded-xl border border-line bg-white/5 px-3 py-2 text-xs text-foam focus:border-teal focus:outline-none"
                />
                <Button type="submit" variant="primary" size="sm" loading={streaming} icon={<Send className="w-3.5 h-3.5" />} />
              </form>
            </>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Auto-Furnish Flow */}
              <div className="glass rounded-2xl p-4 space-y-3">
                <h3 className="font-display font-semibold text-sm text-gold flex items-center gap-1.5">
                  <Wand2 className="w-4 h-4" /> Smart Auto-Furnish
                </h3>
                <p className="text-xs text-mute">
                  Arranges furniture per room respecting 90cm walkways, door swings, and window sightlines.
                </p>
                <Button variant="primary" size="sm" className="w-full" onClick={() => void runAutoFurnish()}>
                  Auto-Furnish All Rooms
                </Button>
                {furnishPending && (
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" variant="secondary" className="flex-1" onClick={() => setFurnishPending(false)} icon={<Check className="w-3.5 h-3.5" />}>
                      Accept
                    </Button>
                    <Button size="sm" variant="glass" onClick={() => void runAutoFurnish()} icon={<RefreshCw className="w-3.5 h-3.5" />}>
                      Regen
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        undo();
                        setFurnishPending(false);
                      }}
                      icon={<Undo2 className="w-3.5 h-3.5" />}
                    >
                      Undo
                    </Button>
                  </div>
                )}
              </div>

              {/* Palette & Style Recommender */}
              <div className="glass rounded-2xl p-4 space-y-3">
                <h3 className="font-display font-semibold text-sm text-teal flex items-center gap-1.5">
                  <Palette className="w-4 h-4" /> Palette & Material Recommender
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <Select label="Style" value={style} onChange={(e) => setStyle(e.target.value as StyleName)}>
                    {STYLE_LIST.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </Select>
                  <Select label="Mood" value={mood} onChange={(e) => setMood(e.target.value as typeof mood)}>
                    <option value="calm">Calm</option>
                    <option value="energetic">Energetic</option>
                    <option value="warm">Warm</option>
                    <option value="luxury">Luxury</option>
                    <option value="nature">Nature</option>
                  </Select>
                </div>
                <Button variant="secondary" size="sm" className="w-full" onClick={() => void runPalette()}>
                  Recommend Palette
                </Button>

                {paletteResult && (
                  <div className="space-y-3 pt-2 border-t border-line">
                    <div className="flex gap-2">
                      {paletteResult.colors.map((hex) => (
                        <div key={hex} className="flex-1 text-center space-y-1">
                          <div className="h-8 rounded-lg border border-white/20" style={{ backgroundColor: hex }} />
                          <span className="text-[10px] font-mono text-mute">{hex}</span>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-foam">{paletteResult.note} · Materials: {paletteResult.materials.join(', ')}</p>
                    <Button
                      size="sm"
                      variant="primary"
                      className="w-full"
                      onClick={() => {
                        setPlan({
                          ...plan,
                          style,
                          rooms: plan.rooms.map((r, idx) => ({
                            ...r,
                            materials: {
                              ...r.materials,
                              wall: paletteResult.colors[idx % paletteResult.colors.length] ?? r.materials.wall,
                            },
                          })),
                        });
                        toast.success('Applied AI palette across rooms');
                      }}
                    >
                      Apply Palette to Home
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
