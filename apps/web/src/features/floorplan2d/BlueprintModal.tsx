import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle, CheckCircle2, Plus, ScanLine, Trash2, Upload } from 'lucide-react';
import {
  MAX_FLOORS,
  blueprintExtractionToPlan,
  type BlueprintExtraction,
  type BlueprintRoom,
  type PlanDocument,
  type RoomType,
} from '@aih/shared';
import { Badge, Button, Input, Modal, Select } from '@/components/ui';
import { api } from '@/lib/api';

const ROOM_TYPES: RoomType[] = [
  'living',
  'bedroom',
  'kitchen',
  'bathroom',
  'dining',
  'study',
  'pooja',
  'balcony',
  'garage',
  'utility',
  'corridor',
];

function emptyExtraction(plotW: number, plotD: number): BlueprintExtraction {
  return {
    floorCount: 1,
    orientation: 'unknown',
    unit: 'm',
    estimatedPlotWidthM: plotW,
    estimatedPlotDepthM: plotD,
    floors: [{ level: 0, name: 'Ground', heightM: 3, confidence: 1 }],
    rooms: [],
    overallConfidence: 0,
    warnings: [],
  };
}

export function BlueprintModal({
  open,
  onClose,
  currentPlan,
  onApplyPlan,
  onAttachTrace,
}: {
  open: boolean;
  onClose: () => void;
  currentPlan: PlanDocument;
  onApplyPlan: (plan: PlanDocument) => void;
  onAttachTrace: (trace: { url: string; widthM: number; depthM: number; opacity: number }) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [extraction, setExtraction] = useState<BlueprintExtraction | null>(null);
  const [source, setSource] = useState<'groq' | 'none' | 'manual'>('none');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [modelUsed, setModelUsed] = useState<string>('');
  const [reviewFloor, setReviewFloor] = useState(0);
  const [plotWidth, setPlotWidth] = useState(String(currentPlan.plot.width));
  const [plotDepth, setPlotDepth] = useState(String(currentPlan.plot.depth));
  const [wallThick, setWallThick] = useState('0.20');

  // Revoke object URLs on change / unmount to avoid memory leaks
  useEffect(() => {
    return () => {
      if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    const localUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : '';
    setPreviewUrl(localUrl);
    setBusy(true);
    setWarnings([]);
    setExtraction(null);
    setModelUsed('');
    setReviewFloor(0);

    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api<{
        source: 'groq' | 'none';
        extraction: BlueprintExtraction | null;
        warnings?: string[];
        modelUsed?: string;
        imageUrl?: string;
      }>('/api/v1/ai/parse-blueprint', {
        method: 'POST',
        body: fd,
        timeoutMs: 50_000,
      });
      setSource(res.source);
      setWarnings(res.warnings ?? []);
      setModelUsed(res.modelUsed ?? '');
      if (res.extraction) {
        setExtraction(res.extraction);
        if (res.extraction.estimatedPlotWidthM) setPlotWidth(String(res.extraction.estimatedPlotWidthM.toFixed(1)));
        if (res.extraction.estimatedPlotDepthM) setPlotDepth(String(res.extraction.estimatedPlotDepthM.toFixed(1)));
        if (res.extraction.defaultWallThicknessM) setWallThick(String(res.extraction.defaultWallThicknessM.toFixed(2)));
        toast.success(`Extracted ${res.extraction.rooms.length} rooms across ${res.extraction.floorCount} floor(s). Review before applying.`);
      } else {
        setExtraction(emptyExtraction(currentPlan.plot.width, currentPlan.plot.depth));
        toast('Could not auto-extract rooms — review warnings or trace manually.', { icon: '⚠️' });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Blueprint upload failed';
      setSource('none');
      setWarnings([msg, 'No rooms were fabricated. You can trace the image or enter rooms manually below.']);
      setExtraction(emptyExtraction(currentPlan.plot.width, currentPlan.plot.depth));
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  function updateRoom(idx: number, patch: Partial<BlueprintRoom>) {
    setExtraction((prev) => {
      if (!prev) return prev;
      const rooms = prev.rooms.map((r, i) => (i === idx ? { ...r, ...patch } : r));
      return { ...prev, rooms };
    });
  }

  function deleteRoom(idx: number) {
    setExtraction((prev) => {
      if (!prev) return prev;
      return { ...prev, rooms: prev.rooms.filter((_, i) => i !== idx) };
    });
  }

  function addRoom() {
    setExtraction((prev) => {
      const base = prev ?? emptyExtraction(Number(plotWidth) || 10, Number(plotDepth) || 12);
      return {
        ...base,
        rooms: [
          ...base.rooms,
          {
            name: `Room ${base.rooms.length + 1}`,
            type: 'bedroom',
            floor: reviewFloor,
            x: 0,
            y: 0,
            w: 3.5,
            h: 3.5,
            confidence: 1,
          },
        ],
      };
    });
  }

  function setFloorCount(nextCount: number) {
    const clamped = Math.max(1, Math.min(MAX_FLOORS, Math.round(nextCount)));
    setExtraction((prev) => {
      if (!prev) return prev;
      const floors = Array.from({ length: clamped }, (_, i) => {
        return prev.floors.find((f) => f.level === i) ?? { level: i, name: i === 0 ? 'Ground' : `Floor ${i + 1}`, heightM: 3, confidence: 1 };
      });
      return { ...prev, floorCount: clamped, floors };
    });
    if (reviewFloor >= clamped) setReviewFloor(clamped - 1);
  }

  const calW = Math.max(4, Number(plotWidth) || currentPlan.plot.width);
  const calD = Math.max(4, Number(plotDepth) || currentPlan.plot.depth);
  const visibleRooms = extraction ? extraction.rooms.map((r, idx) => ({ r, idx })).filter((x) => x.r.floor === reviewFloor) : [];
  const confPct = Math.round((extraction?.overallConfidence ?? 0) * 100);

  return (
    <Modal open={open} onClose={onClose} title="AI Blueprint Extraction & Review" maxWidth="max-w-4xl">
      <div className="space-y-4">
        {/* Upload box */}
        <label className="glass rounded-2xl p-5 border-dashed border-2 border-gold/40 flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:border-gold transition">
          <Upload className="w-5 h-5 text-gold" />
          <span className="text-sm font-medium text-foam">Upload blueprint, photo, or hand sketch (PNG, JPG, WebP)</span>
          <span className="text-[11px] text-mute">
            For PDF architectural drawings, export pages as PNG/JPG first. No rooms are invented when uncertain.
          </span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => void handleFile(e.target.files?.[0])}
          />
        </label>

        {busy && (
          <div className="glass rounded-xl p-3 flex items-center gap-2 text-xs text-teal">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2EE6D6] animate-ping" />
            <span>Running Groq Vision extraction — detecting floors, room boundaries, dimensions, openings, stairs, and orientation...</span>
          </div>
        )}

        {/* Warnings */}
        {warnings.length > 0 && (
          <div className="rounded-xl border border-[#E8B86D]/40 bg-[#E8B86D]/10 p-3 space-y-1">
            <p className="text-xs font-semibold text-gold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> Extraction Warnings — Please Review
            </p>
            {warnings.map((w, i) => (
              <p key={i} className="text-[11px] text-foam/90">• {w}</p>
            ))}
          </div>
        )}

        {/* Review Workspace */}
        {extraction && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={source === 'groq' ? 'ok' : 'gold'}>
                  {source === 'groq' ? `Groq Vision${modelUsed ? ` · ${modelUsed.split('/').pop()}` : ''}` : 'Manual Review Required'}
                </Badge>
                {source === 'groq' && (
                  <Badge tone={confPct >= 70 ? 'ok' : confPct >= 45 ? 'gold' : 'danger'}>
                    Confidence: {confPct}%
                  </Badge>
                )}
                {extraction.orientation !== 'unknown' && (
                  <Badge tone="teal">Compass: {extraction.orientation}</Badge>
                )}
                {(extraction.stairs?.length ?? 0) > 0 && (
                  <Badge tone="muted">{extraction.stairs!.length} stair(s)</Badge>
                )}
                {(extraction.openings?.length ?? 0) > 0 && (
                  <Badge tone="muted">{extraction.openings!.length} opening(s)</Badge>
                )}
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                {Array.from({ length: extraction.floorCount }, (_, lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setReviewFloor(lvl)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                      reviewFloor === lvl ? 'bg-[#E8B86D] text-[#070B14]' : 'bg-white/5 text-mute hover:text-foam'
                    }`}
                  >
                    {extraction.floors.find((f) => f.level === lvl)?.name ?? (lvl === 0 ? 'Ground' : `Floor ${lvl + 1}`)}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid lg:grid-cols-12 gap-4 items-start">
              {/* Image + Floor Overlay */}
              <div className="lg:col-span-5 space-y-3">
                {previewUrl ? (
                  <div className="relative rounded-xl overflow-hidden border border-line bg-[#080d18]">
                    <img src={previewUrl} alt="Uploaded blueprint" className="w-full h-56 object-contain" />
                    <svg viewBox={`0 0 ${calW} ${calD}`} className="absolute inset-0 w-full h-full pointer-events-none">
                      {visibleRooms.map(({ r, idx }) => (
                        <g key={idx}>
                          <rect
                            x={r.x}
                            y={r.y}
                            width={r.w}
                            height={r.h}
                            fill={r.confidence < 0.55 ? 'rgba(232,184,109,0.22)' : 'rgba(46,230,214,0.18)'}
                            stroke={r.confidence < 0.55 ? '#E8B86D' : '#2EE6D6'}
                            strokeWidth={0.09}
                          />
                          <text x={r.x + r.w / 2} y={r.y + r.h / 2} fontSize={0.35} textAnchor="middle" fill="#ffffff">
                            {r.name}
                          </text>
                        </g>
                      ))}
                    </svg>
                  </div>
                ) : (
                  <div className="h-44 rounded-xl border border-line bg-white/5 flex items-center justify-center text-xs text-mute">
                    No raster preview available
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <Input
                    label="Plot Width (m)"
                    type="number"
                    step="0.25"
                    min={4}
                    max={120}
                    value={plotWidth}
                    onChange={(e) => setPlotWidth(e.target.value)}
                  />
                  <Input
                    label="Plot Depth (m)"
                    type="number"
                    step="0.25"
                    min={4}
                    max={120}
                    value={plotDepth}
                    onChange={(e) => setPlotDepth(e.target.value)}
                  />
                  <Input
                    label={`Floors (1–${MAX_FLOORS})`}
                    type="number"
                    min={1}
                    max={MAX_FLOORS}
                    value={extraction.floorCount}
                    onChange={(e) => setFloorCount(Number(e.target.value))}
                  />
                  <Select
                    label="Orientation"
                    value={extraction.orientation}
                    onChange={(e) =>
                      setExtraction((prev) =>
                        prev ? { ...prev, orientation: e.target.value as BlueprintExtraction['orientation'] } : prev,
                      )
                    }
                  >
                    <option value="unknown">Unknown</option>
                    <option value="N">North</option>
                    <option value="NE">North-East</option>
                    <option value="E">East</option>
                    <option value="SE">South-East</option>
                    <option value="S">South</option>
                    <option value="SW">South-West</option>
                    <option value="W">West</option>
                    <option value="NW">North-West</option>
                  </Select>
                  <Input
                    label="Wall Thickness (m)"
                    type="number"
                    step="0.02"
                    min={0.08}
                    max={0.6}
                    value={wallThick}
                    onChange={(e) => setWallThick(e.target.value)}
                  />
                </div>
              </div>

              {/* Editable Room Review Table */}
              <div className="lg:col-span-7 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-teal">
                    Rooms on Floor {reviewFloor + 1} ({visibleRooms.length} shown / {extraction.rooms.length} total)
                  </p>
                  <Button size="sm" variant="glass" onClick={addRoom} icon={<Plus className="w-3.5 h-3.5" />}>
                    Add Room
                  </Button>
                </div>

                {visibleRooms.length === 0 ? (
                  <div className="glass rounded-xl p-4 text-xs text-mute text-center">
                    No rooms assigned to this floor yet. Add rooms manually or switch floor tab.
                  </div>
                ) : (
                  <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                    {visibleRooms.map(({ r, idx }) => (
                      <div key={idx} className="glass rounded-xl p-2 grid grid-cols-12 gap-1.5 items-center text-[11px]">
                        <input
                          value={r.name}
                          onChange={(e) => updateRoom(idx, { name: e.target.value })}
                          aria-label="Room name"
                          className="col-span-3 rounded-lg border border-line bg-white/5 px-2 py-1 text-foam"
                        />
                        <select
                          value={r.type}
                          onChange={(e) => updateRoom(idx, { type: e.target.value as RoomType })}
                          aria-label="Room type"
                          className="col-span-2 rounded-lg border border-line bg-[#0f1726] px-1.5 py-1 text-foam"
                        >
                          {ROOM_TYPES.map((rt) => (
                            <option key={rt} value={rt}>{rt}</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          value={r.x}
                          title="X (m)"
                          onChange={(e) => updateRoom(idx, { x: Number(e.target.value) })}
                          className="col-span-1 rounded-lg border border-line bg-white/5 px-1 py-1 text-foam text-center"
                        />
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          value={r.y}
                          title="Y (m)"
                          onChange={(e) => updateRoom(idx, { y: Number(e.target.value) })}
                          className="col-span-1 rounded-lg border border-line bg-white/5 px-1 py-1 text-foam text-center"
                        />
                        <input
                          type="number"
                          step="0.1"
                          min={0.5}
                          value={r.w}
                          title="Width (m)"
                          onChange={(e) => updateRoom(idx, { w: Number(e.target.value) })}
                          className="col-span-1 rounded-lg border border-line bg-white/5 px-1 py-1 text-foam text-center"
                        />
                        <input
                          type="number"
                          step="0.1"
                          min={0.5}
                          value={r.h}
                          title="Depth (m)"
                          onChange={(e) => updateRoom(idx, { h: Number(e.target.value) })}
                          className="col-span-1 rounded-lg border border-line bg-white/5 px-1 py-1 text-foam text-center"
                        />
                        <select
                          value={r.floor}
                          title="Floor"
                          onChange={(e) => updateRoom(idx, { floor: Number(e.target.value) })}
                          className="col-span-1 rounded-lg border border-line bg-[#0f1726] px-1 py-1 text-foam text-center"
                        >
                          {Array.from({ length: extraction.floorCount }, (_, f) => (
                            <option key={f} value={f}>F{f + 1}</option>
                          ))}
                        </select>
                        <span
                          className={`col-span-1 text-center font-mono ${r.confidence < 0.55 ? 'text-gold' : 'text-[#8ddeb6]'}`}
                          title={r.dimensionLabel ?? 'Extraction confidence'}
                        >
                          {Math.round(r.confidence * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteRoom(idx)}
                          aria-label="Delete room"
                          className="col-span-1 flex justify-center text-mute hover:text-[#ff8b7a]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-[10px] text-mute">Columns: Name · Type · X(m) · Y(m) · W(m) · D(m) · Floor · Conf%</p>

                <div className="flex flex-wrap gap-2 pt-2">
                  {previewUrl && (
                    <Button
                      variant="secondary"
                      icon={<ScanLine className="w-4 h-4" />}
                      onClick={() => {
                        onAttachTrace({ url: previewUrl, widthM: calW, depthM: calD, opacity: 0.4 });
                        toast.success('Locked background trace attached behind grid');
                        onClose();
                      }}
                    >
                      Attach Trace Layer
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    disabled={extraction.rooms.length === 0}
                    icon={<CheckCircle2 className="w-4 h-4" />}
                    onClick={() => {
                      const next = blueprintExtractionToPlan(
                        { ...extraction, defaultWallThicknessM: Math.max(0.08, Number(wallThick) || 0.2) },
                        {
                          plotWidth: calW,
                          plotDepth: calD,
                          name: `${currentPlan.name} (Reviewed)`,
                          facing: currentPlan.facing,
                          style: currentPlan.style,
                          grade: currentPlan.grade,
                          region: currentPlan.region,
                          budget: currentPlan.budget,
                          vastu: currentPlan.vastu,
                        },
                      );
                      onApplyPlan(next);
                      toast.success(`Applied ${extraction.rooms.length} reviewed room(s) across ${next.floors.length} floor(s)`);
                      onClose();
                    }}
                  >
                    Apply Reviewed Plan
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
