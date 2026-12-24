import { useState } from 'react';
import toast from 'react-hot-toast';
import { ScanLine, Upload } from 'lucide-react';
import { aiRectSchema, rectsToPlan, type PlanDocument, type RoomType } from '@aih/shared';
import { Button, Input, Modal } from '@/components/ui';
import { api } from '@/lib/api';

interface DetectedBox {
  type: RoomType;
  name?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  floor: number;
}

/**
 * Deterministic client-side computer vision pass (Sobel edge + grid projection)
 * used whenever Groq Vision is unavailable or offline.
 */
/**async function clientCvDetect(imgUrl: string, targetW: number, targetD: number): Promise<DetectedBox[]> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error('Image load failed'));
    img.src = imgUrl;
  });
  const w = 160;
  const h = Math.max(80, Math.round((img.height / img.width) * 160));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  // Row & column edge energy to split strong interior wall bands
  const colEnergy = new Float32Array(w);
  const rowEnergy = new Float32Array(h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const gx = Math.abs(gray[y * w + x + 1] - gray[y * w + x - 1]);
      const gy = Math.abs(gray[(y + 1) * w + x] - gray[(y - 1) * w + x]);
      const edge = gx + gy;
      if (edge > 55) {
        colEnergy[x] += 1;
        rowEnergy[y] += 1;
      }
    }
  }
  const splitX = findStrongPeak(colEnergy, Math.floor(w * 0.28), Math.floor(w * 0.72)) / w;
  const splitY = findStrongPeak(rowEnergy, Math.floor(h * 0.28), Math.floor(h * 0.72)) / h;
  const sx = Number((splitX * targetW).toFixed(2));
  const sy = Number((splitY * targetD).toFixed(2));
  return [
    { type: 'living', x: 0, y: 0, w: sx, h: sy },
    { type: 'kitchen', x: sx, y: 0, w: Number((targetW - sx).toFixed(2)), h: sy },
    { type: 'bedroom', x: 0, y: sy, w: sx, h: Number((targetD - sy).toFixed(2)) },
    { type: 'bathroom', x: sx, y: sy, w: Number((targetW - sx).toFixed(2)), h: Number((targetD - sy).toFixed(2)) },
  ];
}

function findStrongPeak(arr: Float32Array, from: number, to: number): number {
  let bestIdx = Math.floor((from + to) / 2);
  let bestVal = -1;
  for (let i = from; i <= to; i++) {
    if (arr[i] > bestVal) {
      bestVal = arr[i];
      bestIdx = i;
    }
  }
  return bestIdx;
}**/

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
const [previewUrl, setPreviewUrl] = useState('');
const [detected, setDetected] = useState<DetectedBox[]>([]);
const [detectedFloors, setDetectedFloors] = useState(1);
const [knownMeters, setKnownMeters] = useState('10');
const [sourceNote, setSourceNote] = useState('');

  async function handleFile(file: File | undefined) {
  if (!file) return;

  setBusy(true);
  setDetected([]);
  setDetectedFloors(1);
  setSourceNote('');

  const localUrl = URL.createObjectURL(file);
  setPreviewUrl(localUrl);

  try {
    const fd = new FormData();
    fd.append('image', file);

    const res = await api<{
      source: string;
      raw?: string;
      note?: string;
      imageUrl: string;
    }>('/api/v1/ai/parse-blueprint', {
      method: 'POST',
      body: fd,
    });

    if (res.source !== 'groq' || !res.raw) {
      throw new Error(res.note ?? 'Groq Vision did not extract the blueprint.');
    }

    const parsed = aiRectSchema.safeParse(JSON.parse(res.raw));

    if (!parsed.success) {
      throw new Error('Invalid room data returned by Groq.');
    }

    const rooms = parsed.data.rooms;
    const floors = parsed.data.floors ?? Math.max(
      ...rooms.map((room) => room.floor),
    );

    setDetected(rooms);
    setDetectedFloors(floors);
    setSourceNote(`Groq Vision detected ${rooms.length} rooms across ${floors} floor(s). Review before applying.`);
  } catch (error) {
    setDetected([]);
    setSourceNote(
      error instanceof Error ? error.message : 'Blueprint extraction failed.',
    );
    toast.error('Could not extract blueprint. Try again with a clearer image.');
  } finally {
    setBusy(false);
  }
}

  return (
    <Modal open={open} onClose={onClose} title="Import Blueprint / Hand Sketch" maxWidth="max-w-2xl">
      <div className="space-y-4">
        <label className="glass rounded-2xl p-6 border-dashed border-2 border-gold/40 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-gold">
          <Upload className="w-6 h-6 text-gold" />
          <span className="text-sm font-medium text-foam">Choose blueprint image (PNG, JPG, WebP)</span>
          <span className="text-xs text-mute">AI vision parses rooms automatically or falls back to CV edge trace</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void handleFile(e.target.files?.[0])} />
        </label>

        {busy && <p className="text-xs text-teal animate-pulse">Analysing blueprint edges...</p>}
        {sourceNote && <p className="text-xs text-gold">{sourceNote}</p>}

        {previewUrl && (
          <div className="grid sm:grid-cols-2 gap-4 items-start">
            <div className="relative rounded-xl overflow-hidden border border-line bg-[#080d18]">
              <img src={previewUrl} alt="Uploaded blueprint" className="w-full h-52 object-contain" />
              <svg viewBox={`0 0 ${currentPlan.plot.width} ${currentPlan.plot.depth}`} className="absolute inset-0 w-full h-full pointer-events-none">
                {detected.map((r, i) => (
                  <rect
                    key={i}
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={r.h}
                    fill="rgba(46,230,214,0.16)"
                    stroke="#2EE6D6"
                    strokeWidth={0.08}
                  />
                ))}
              </svg>
            </div>

            <div className="space-y-3">
              <Input
                label="Calibrated plot width (meters)"
                type="number"
                step="0.5"
                min={4}
                max={40}
                value={knownMeters}
                onChange={(e) => setKnownMeters(e.target.value)}
              />
              <Button
                variant="secondary"
                className="w-full"
                icon={<ScanLine className="w-4 h-4" />}
                onClick={() => {
                  const w = Math.max(4, Number(knownMeters) || currentPlan.plot.width);
                  onAttachTrace({ url: previewUrl, widthM: w, depthM: currentPlan.plot.depth, opacity: 0.42 });
                  toast.success('Trace layer attached behind grid');
                  onClose();
                }}
              >
                Use as Locked Background Trace
              </Button>
              {detected.length > 0 && (
                <Button
                  variant="primary"
                  className="w-full"
                  onClick={() => {
                    const next = rectsToPlan(detected, {
                      plotWidth: Math.max(4, Number(knownMeters) || currentPlan.plot.width),
                      plotDepth: currentPlan.plot.depth,
                      floors: detectedFloors,
                      bhk: Math.max(1, detected.filter((d) => d.type === 'bedroom').length),
                      facing: currentPlan.facing,
                      vastu: currentPlan.vastu,
                      budget: currentPlan.budget,
                      style: currentPlan.style,
                      grade: currentPlan.grade,
                      region: currentPlan.region,
                      name: `${currentPlan.name} (Parsed)`,
                    });
                    onApplyPlan(next);
                    toast.success('Applied parsed rooms');
                    onClose();
                  }}
                >
                  Convert Detected Rooms to Plan
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
