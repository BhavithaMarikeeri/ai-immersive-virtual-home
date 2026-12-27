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
  furnishPlan,
  type PlanDocument,
  type StyleName,
} from '@aih/shared';
import { Badge, Button, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { autosaveProject } from '@/features/projects/projectApi';
import { useAuthStore } from '@/store/authStore';
import { usePlanStore } from '@/store/planStore';
import { useUiStore } from '@/store/uiStore';

interface ChatProposal {
  plan: PlanDocument;
  changes: string[];
  basePlan: PlanDocument;
}

interface ChatFurnitureChoice extends ChatProposal {
  catalogId: string;
  name: string;
  category: string;
  price: number;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  didApply?: boolean;
  proposal?: ChatProposal;
  furnitureChoices?: ChatFurnitureChoice[];
}

interface ChatResponse {
  text: string;
  proposedPlan: PlanDocument | null;
  changes: string[];
  undo: boolean;
  offline: boolean;
  furnitureChoices?: Array<Omit<ChatFurnitureChoice, 'basePlan'>>;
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

export function AiChatDrawer() {
  const plan = usePlanStore((s) => s.plan);
  const projectId = usePlanStore((s) => s.projectId);
  const previewPlan = usePlanStore((s) => s.previewPlan);
  const setPlan = usePlanStore((s) => s.setPlan);
  const setPreviewPlan = usePlanStore((s) => s.setPreviewPlan);
  const undo = usePlanStore((s) => s.undo);
  const setSaving = usePlanStore((s) => s.setSaving);
  const markSaved = usePlanStore((s) => s.markSaved);
  const selectedRoomId = usePlanStore((s) => s.selectedRoomId);
  const selectedWallId = usePlanStore((s) => s.selectedWallId);
  const selectedFurnitureId = usePlanStore((s) => s.selectedFurnitureId);
  const activeFloor = usePlanStore((s) => s.activeFloor);
  const user = useAuthStore((s) => s.user);
  const guest = useAuthStore((s) => s.guest);
  const lang = useUiStore((s) => s.lang);
  const offlineAi = useUiStore((s) => s.offlineAi);
  const setOfflineAi = useUiStore((s) => s.setOfflineAi);

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'chat' | 'tools'>('chat');
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [listening, setListening] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'I’m your home architect. Ask a question, describe what you want to change, or tell me what feels wrong. I’ll use your current plan and show a preview before applying edits.',
    },
  ]);

  // Auto-furnish & Palette state
  const [furnishPending, setFurnishPending] = useState(false);
  const [style, setStyle] = useState<StyleName>(plan.style);
  const [mood, setMood] = useState<'calm' | 'energetic' | 'warm' | 'luxury' | 'nature'>('calm');
  const [paletteResult, setPaletteResult] = useState<{ colors: string[]; materials: string[]; note: string; source: string } | null>(null);
  const recRef = useRef<InstanceType<SpeechRecCtor> | null>(null);

  async function persistConfirmedPlan(nextPlan: PlanDocument) {
    if (!projectId) return false;
    setSaving(true);
    try {
      await autosaveProject(projectId, { plan: nextPlan }, !user || guest);
      if (usePlanStore.getState().plan === nextPlan) markSaved();
      return true;
    } catch {
      setSaving(false);
      return false;
    }
  }

  function discardProposal(messageId: string) {
    setPreviewPlan(null);
    setMessages((prev) => prev.map((item) => item.id === messageId
      ? { ...item, text: `${item.text}\n\nPreview canceled; no changes were applied.`, proposal: undefined }
      : item));
  }

  function chooseFurnitureChoice(messageId: string, choice: ChatFurnitureChoice) {
    if (usePlanStore.getState().plan !== choice.basePlan) {
      setMessages((prev) => prev.map((item) => item.id === messageId
        ? { ...item, text: `${item.text}\n\nThe home changed while I was preparing those options. Please ask again for a fresh preview.`, furnitureChoices: undefined }
        : item));
      toast.error('The home changed before that furniture preview could be selected.');
      return;
    }
    setPreviewPlan(choice.plan);
    setMessages((prev) => prev.map((item) => item.id === messageId
      ? { ...item, text: `${item.text}\n\n${choice.name} selected for preview.`, proposal: choice, furnitureChoices: undefined }
      : { ...item, proposal: undefined, furnitureChoices: undefined }));
  }

  async function applyProposal(messageId: string, proposal: NonNullable<ChatMsg['proposal']>) {
    const current = usePlanStore.getState();
    if (current.plan !== proposal.basePlan) {
      discardProposal(messageId);
      toast.error('The home changed since this preview. Ask me to review the latest plan again.');
      return;
    }
    setPreviewPlan(null);
    setPlan(proposal.plan);
    setMessages((prev) => prev.map((item) => item.id === messageId
      ? { ...item, text: `${item.text}\n\nApplied${projectId ? ' and saving to your project' : ' to the current plan'}.`, proposal: undefined, didApply: true }
      : { ...item, proposal: undefined }));
    const saved = await persistConfirmedPlan(proposal.plan);
    if (saved) toast.success('Changes applied and saved. You can undo them from this conversation.');
    else if (projectId) toast.error('Changes are applied locally, but saving failed. The project remains marked as unsaved.');
    else toast('Changes are applied to this plan. Open or save a project to keep them after reload.');
  }

  async function undoAppliedEdit(messageId: string) {
    const before = usePlanStore.getState().plan;
    undo();
    const restored = usePlanStore.getState().plan;
    if (restored === before) {
      toast.error('There is no edit to undo.');
      return;
    }
    const saved = await persistConfirmedPlan(restored);
    setMessages((prev) => prev.map((item) => item.id === messageId
      ? { ...item, didApply: false, text: `${item.text}\n\n${saved ? 'Undone and saved.' : 'Undone locally; saving may still be pending.'}` }
      : item));
    if (saved) toast.success('Reverted and saved the AI edit');
    else toast.error('The edit was reverted locally, but saving failed.');
  }

  async function sendPrompt(rawText: string) {
    const message = rawText.trim();
    if (!message || streaming) return;
    setInput('');
    const userMsg: ChatMsg = { id: `u_${Date.now()}`, role: 'user', text: message };
    const botId = `a_${Date.now()}`;
    setMessages((prev) => [...prev, userMsg, { id: botId, role: 'assistant', text: '' }]);
    setStreaming(true);

    try {
      const history = [...messages, userMsg].slice(-12).map(({ role, text }) => ({ role, text }));
      const result = await api<ChatResponse>('/api/v1/ai/chat', {
        method: 'POST',
        timeoutMs: 120_000,
        body: JSON.stringify({
          message,
          plan: previewPlan ?? plan,
          projectId: projectId ?? plan.id,
          lang,
          history,
          selection: { roomId: selectedRoomId, wallId: selectedWallId, furnitureId: selectedFurnitureId, floor: activeFloor },
        }),
      });
      setOfflineAi(result.offline);
      if (result.undo) {
        const before = usePlanStore.getState().plan;
        undo();
        const after = usePlanStore.getState().plan;
        const changed = after !== before;
        const saved = changed ? await persistConfirmedPlan(after) : false;
        setMessages((prev) => prev.map((item) => item.id === botId ? {
          ...item,
          text: changed
            ? `${result.text}${saved ? ' The previous edit is restored and saved.' : ' The previous edit is restored locally; saving may still be pending.'}`
            : `${result.text} There is no prior edit available to undo.`,
          proposal: undefined,
        } : item));
        setPreviewPlan(null);
        if (changed && saved) toast.success('Undid and saved the previous edit');
        return;
      }
      if (result.proposedPlan && usePlanStore.getState().plan !== plan) {
        setPreviewPlan(null);
        setMessages((prev) => prev.map((item) => item.id === botId ? { ...item, text: 'Your home changed while I was thinking. I have not applied this stale preview; please ask again so I can use the latest plan.' } : item));
        return;
      }
      if (result.furnitureChoices?.length) {
        setPreviewPlan(null);
        setMessages((prev) => prev.map((item) => {
          if (item.id === botId) return {
            ...item,
            text: result.text,
            furnitureChoices: result.furnitureChoices?.map((choice) => ({ ...choice, basePlan: plan })),
          };
          if (item.proposal || item.furnitureChoices) return { ...item, proposal: undefined, furnitureChoices: undefined };
          return item;
        }));
      } else if (result.proposedPlan) {
        setPreviewPlan(result.proposedPlan);
        setMessages((prev) => prev.map((item) => {
          if (item.id === botId) return { ...item, text: result.text, proposal: { plan: result.proposedPlan as PlanDocument, changes: result.changes, basePlan: plan } };
          if (item.proposal) return { ...item, text: `${item.text}\n\nReplaced by a newer preview; this proposal was not applied.`, proposal: undefined };
          return item;
        }));
      } else {
        setMessages((prev) => prev.map((item) => item.id === botId ? { ...item, text: result.text } : item));
      }
      if (result.offline) toast('AI reasoning is unavailable; no edit was made.');
    } catch (error) {
      const text = error instanceof Error ? error.message : 'I could not reach the design assistant. No changes were made.';
      setMessages((prev) => prev.map((item) => item.id === botId ? { ...item, text: `${text} No changes were applied or saved.` } : item));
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
              Conversational Architect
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
                    <p className="whitespace-pre-wrap">{m.text || '...'}</p>
                    {m.furnitureChoices && (
                      <div className="mt-3 grid gap-2">
                        {m.furnitureChoices.map((choice) => (
                          <button
                            key={`${m.id}-${choice.catalogId}`}
                            type="button"
                            aria-label={`Choose ${choice.name}`}
                            onClick={() => chooseFurnitureChoice(m.id, choice)}
                            className="flex items-center justify-between gap-3 rounded-xl border border-line bg-white/5 px-3 py-2 text-left hover:border-gold/60 hover:bg-gold/5 transition"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-semibold text-foam">{choice.name}</span>
                              <span className="block text-[10px] text-mute capitalize">{choice.category}</span>
                            </span>
                            <span className="shrink-0 text-[11px] text-gold">₹{choice.price.toLocaleString('en-IN')}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {m.proposal && (
                      <div className="mt-3 rounded-xl border border-gold/40 bg-gold/10 p-3">
                        <p className="text-[11px] font-semibold text-gold">Preview only · not applied or saved</p>
                        <ul className="mt-2 list-disc pl-4 text-[11px] text-foam space-y-1">
                          {m.proposal.changes.map((change, index) => <li key={`${m.id}-change-${index}`}>{change}</li>)}
                        </ul>
                        <div className="mt-3 flex gap-2">
                          <Button size="sm" variant="primary" className="flex-1" onClick={() => void applyProposal(m.id, m.proposal as NonNullable<ChatMsg['proposal']>)} icon={<Check className="w-3.5 h-3.5" />}>
                            Apply & Save
                          </Button>
                          <Button size="sm" variant="glass" onClick={() => discardProposal(m.id)} icon={<X className="w-3.5 h-3.5" />}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                    {m.didApply && m.role === 'assistant' && !m.proposal && (
                      <button
                        type="button"
                        onClick={() => void undoAppliedEdit(m.id)}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] text-gold hover:underline"
                      >
                        <Undo2 className="w-3 h-3" /> Undo edit
                      </button>
                    )}
                  </div>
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
                  placeholder={lang === 'kn' ? 'ನಿಮ್ಮ ಮನೆಯ ಬಗ್ಗೆ ಕೇಳಿ ಅಥವಾ ಬದಲಾವಣೆಯನ್ನು ವಿವರಿಸಿ...' : 'Ask anything about your home or describe a change…'}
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
