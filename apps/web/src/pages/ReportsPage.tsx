import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { jsPDF } from 'jspdf';
import toast from 'react-hot-toast';
import { Box, Camera, Download, FileCode2, FileSpreadsheet, FileText, Layers } from 'lucide-react';
import { bomToCsv, estimateCost, formatLakhCrore, planToDxf, planToSvg } from '@aih/shared';
import { Badge, Button, GlassCard } from '@/components/ui';
import { api } from '@/lib/api';
import { HouseView } from '@/three/HouseView';
import { useAuthStore } from '@/store/authStore';
import { usePlanStore } from '@/store/planStore';

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsPage() {
  const user = useAuthStore((s) => s.user);
  const plan = usePlanStore((s) => s.plan);
  const projectId = usePlanStore((s) => s.projectId);

  const stageRef = useRef<HTMLDivElement>(null);
  const houseGroupRef = useRef<THREE.Group>(null);
  const [pdfBusy, setPdfBusy] = useState<'en' | 'kn' | 'both' | null>(null);

  const cost = useMemo(() => estimateCost(plan), [plan]);
  const slug = plan.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'future-home';

  function captureSnapshotDataUrl(): string | null {
    const canvas = stageRef.current?.querySelector('canvas');
    if (!canvas) return null;
    try {
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  async function downloadPdf(lang: 'en' | 'kn' | 'both') {
    setPdfBusy(lang);
    const snap = captureSnapshotDataUrl();
    const images = snap ? [snap] : [];
    try {
      const endpoint = user && projectId ? `/api/v1/reports/${projectId}/pdf?lang=${lang}` : `/api/v1/reports/preview/pdf?lang=${lang}`;
      const blob = await api<Blob>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ plan, images }),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}-${lang}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${lang.toUpperCase()} design PDF`);
    } catch {
      // Client jsPDF fallback if backend unavailable
      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.text(`${plan.name} — Design Package (${lang.toUpperCase()})`, 16, 22);
      doc.setFontSize(11);
      doc.text(`Estimate: ${formatLakhCrore(cost.total)} · ${Math.round(cost.builtUpSqft)} sq ft`, 16, 34);
      if (snap) doc.addImage(snap, 'PNG', 16, 44, 170, 96);
      doc.save(`${slug}-${lang}-client.pdf`);
      toast.success('Generated client fallback PDF');
    } finally {
      setPdfBusy(null);
    }
  }

  function export4kPng() {
    const canvas = stageRef.current?.querySelector('canvas');
    if (!canvas) return;
    const out = document.createElement('canvas');
    out.width = 3840;
    out.height = 2160;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(canvas, 0, 0, out.width, out.height);
    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = `${slug}-4k.png`;
    a.click();
    toast.success('Exported 4K PNG render');
  }

  async function exportGlb() {
    if (!houseGroupRef.current) return;
    const exporter = new GLTFExporter();
    const res = await exporter.parseAsync(houseGroupRef.current, { binary: true });
    if (res instanceof ArrayBuffer) {
      const blob = new Blob([res], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}.glb`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Exported 3D GLB model');
    }
  }

  function exportObj() {
    if (!houseGroupRef.current) return;
    const exporter = new OBJExporter();
    const obj = exporter.parse(houseGroupRef.current);
    downloadText(`${slug}.obj`, obj, 'text/plain');
    toast.success('Exported 3D OBJ model');
  }

  return (
    <div className="max-w-7xl w-full mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-foam">Reports & CAD / 3D Exports · {plan.name}</h1>
          <p className="text-sm text-mute">Bilingual English & ಕನ್ನಡ PDF design package, 4K renders, 3D GLB/OBJ, CAD DXF/SVG, CSV BOM, and JSON.</p>
        </div>
        <Badge tone="gold">{formatLakhCrore(cost.total)} · {plan.rooms.length} rooms</Badge>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Live 3D Render Stage used for PDF cover + 4K + GLB/OBJ */}
        <GlassCard padding="none" className="lg:col-span-6 overflow-hidden min-h-[360px] bg-[#070b14] relative">
          <div ref={stageRef} className="w-full h-96">
            <Canvas shadows gl={{ preserveDrawingBuffer: true }} dpr={[1, 2]} camera={{ position: [14, 10, 14], fov: 44 }}>
              <color attach="background" args={['#09101d']} />
              <ambientLight intensity={0.65} />
              <directionalLight position={[15, 20, 10]} intensity={1.7} castShadow />
              <group ref={houseGroupRef}>
                <HouseView plan={plan} />
              </group>
              <OrbitControls target={[plan.plot.width / 2, 1.4, plan.plot.depth / 2]} />
            </Canvas>
          </div>
          <p className="px-4 py-2 text-xs text-mute border-t border-line">
            Rotate the 3D angle above to frame the exact cover snapshot included in your PDF & 4K render.
          </p>
        </GlassCard>

        {/* Export Controls */}
        <div className="lg:col-span-6 space-y-4">
          <GlassCard className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-gold flex items-center gap-2">
              <FileText className="w-5 h-5" /> Bilingual Architectural PDF Package
            </h2>
            <p className="text-xs text-mute">
              Includes 3D cover render, vector floor plan, room & furniture schedule, INR BOM, sunlight report, accessibility audit, AI recommendations, and QR share link. Embedded Noto Sans Kannada font ensures crisp Kannada script.
            </p>
            <div className="grid sm:grid-cols-3 gap-2">
              <Button variant="primary" loading={pdfBusy === 'en'} onClick={() => void downloadPdf('en')} icon={<Download className="w-4 h-4" />}>
                English PDF
              </Button>
              <Button variant="secondary" loading={pdfBusy === 'kn'} onClick={() => void downloadPdf('kn')} icon={<Download className="w-4 h-4" />}>
                ಕನ್ನಡ PDF
              </Button>
              <Button variant="glass" loading={pdfBusy === 'both'} onClick={() => void downloadPdf('both')} icon={<Download className="w-4 h-4" />}>
                Both (EN+KN)
              </Button>
            </div>
          </GlassCard>

          <GlassCard className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-teal flex items-center gap-2">
              <Box className="w-5 h-5" /> 3D, Render & CAD Formats
            </h2>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <Button variant="glass" onClick={export4kPng} icon={<Camera className="w-4 h-4 text-gold" />}>
                4K Render (.png)
              </Button>
              <Button variant="glass" onClick={() => void exportGlb()} icon={<Box className="w-4 h-4 text-teal" />}>
                Full House 3D (.glb)
              </Button>
              <Button variant="glass" onClick={exportObj} icon={<Layers className="w-4 h-4 text-gold" />}>
                Wavefront 3D (.obj)
              </Button>
              <Button variant="glass" onClick={() => downloadText(`${slug}.dxf`, planToDxf(plan), 'application/dxf')} icon={<FileCode2 className="w-4 h-4 text-teal" />}>
                AutoCAD DXF (.dxf)
              </Button>
              <Button variant="glass" onClick={() => downloadText(`${slug}.svg`, planToSvg(plan), 'image/svg+xml')} icon={<FileCode2 className="w-4 h-4 text-gold" />}>
                Vector Plan (.svg)
              </Button>
              <Button variant="glass" onClick={() => downloadText(`${slug}-bom.csv`, bomToCsv(plan, cost), 'text/csv')} icon={<FileSpreadsheet className="w-4 h-4 text-teal" />}>
                BOM Sheet (.csv)
              </Button>
              <Button variant="glass" className="sm:col-span-2" onClick={() => downloadText(`${slug}.json`, JSON.stringify(plan, null, 2), 'application/json')} icon={<Download className="w-4 h-4" />}>
                Project Blueprint (.json)
              </Button>
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}
