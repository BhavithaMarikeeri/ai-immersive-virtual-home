import { resolveFromApi } from './config';
import type { CostReport, PlanDocument, AnalysisReport, SunReport } from '@aih/shared';
import { estimateCost, analysePlan, analyseSun, formatLakhCrore, formatArea, polygonArea } from '@aih/shared';
import QRCode from 'qrcode';

type GlyphFont = {
  unitsPerEm: number;
  layout: (text: string) => {
    glyphs: { path: { commands: { command: string; args: number[] }[] } }[];
    positions: { xAdvance: number; xOffset: number; yOffset: number }[];
    advanceWidth: number;
  };
};

async function loadKannadaFont(): Promise<GlyphFont> {
  const fontkit = (await import('fontkit')) as {
    openSync?: (p: string) => GlyphFont;
    default?: { openSync?: (p: string) => GlyphFont };
  };
  const open = fontkit.openSync ?? fontkit.default?.openSync;
  if (!open) throw new Error('fontkit cannot open fonts');
  return open(resolveFromApi('assets', 'fonts', 'NotoSansKannada-Regular.ttf'));
}

type Doc = PDFKit.PDFDocument;

function measure(font: GlyphFont, text: string, size: number): number {
  return (font.layout(text).advanceWidth / font.unitsPerEm) * size;
}

function drawText(doc: Doc, font: GlyphFont, text: string, x: number, y: number, size: number, color = '#142033'): void {
  const run = font.layout(text);
  const scale = size / font.unitsPerEm;
  let cx = x;
  doc.save();
  doc.fillColor(color);
  run.glyphs.forEach((glyph, i) => {
    const pos = run.positions[i];
    const path = glyph.path;
    if (!path?.commands?.length) {
      cx += (pos?.xAdvance ?? 0) * scale;
      return;
    }
    doc.save();
    doc.translate(cx + (pos?.xOffset ?? 0) * scale, y - (pos?.yOffset ?? 0) * scale);
    doc.scale(scale, -scale);
    let started = false;
    for (const cmd of path.commands) {
      const a = cmd.args;
      if (cmd.command === 'moveTo') {
        doc.moveTo(a[0], a[1]);
        started = true;
      } else if (cmd.command === 'lineTo') doc.lineTo(a[0], a[1]);
      else if (cmd.command === 'quadraticCurveTo') doc.quadraticCurveTo(a[0], a[1], a[2], a[3]);
      else if (cmd.command === 'bezierCurveTo' || cmd.command === 'curveTo') doc.bezierCurveTo(a[0], a[1], a[2], a[3], a[4], a[5]);
      else if (cmd.command === 'closePath') doc.closePath();
    }
    if (started) doc.fill();
    doc.restore();
    cx += (pos?.xAdvance ?? 0) * scale;
  });
  doc.restore();
}

function wrap(doc: Doc, font: GlyphFont, text: string, x: number, y: number, size: number, maxW: number): number {
  const words = text.split(/\s+/);
  let line = '';
  let cy = y;
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (measure(font, next, size) > maxW && line) {
      drawText(doc, font, line, x, cy, size);
      cy += size + 4;
      line = word;
    } else line = next;
  }
  if (line) {
    drawText(doc, font, line, x, cy, size);
    cy += size + 6;
  }
  return cy;
}

export async function buildDesignPdf(opts: {
  plan: PlanDocument;
  lang: 'en' | 'kn' | 'both';
  shareUrl: string;
  images?: string[];
}): Promise<Buffer> {
  const PDFDocument = (await import('pdfkit')).default;
  const font = await loadKannadaFont();
  const cost: CostReport = estimateCost(opts.plan);
  const analysis: AnalysisReport = analysePlan(opts.plan);
  const sun: SunReport = analyseSun(opts.plan);
  const qr = await QRCode.toBuffer(opts.shareUrl, { width: 180, margin: 0 });
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const langs: Array<'en' | 'kn'> = opts.lang === 'both' ? ['en', 'kn'] : [opts.lang];
  const copy = {
    en: {
      title: opts.plan.name,
      sub: 'AI Future Home design package',
      rooms: 'Room schedule',
      cost: 'Cost estimate',
      sun: 'Sunlight',
      access: 'Accessibility',
      ideas: 'Suggestions',
    },
    kn: {
      title: opts.plan.name,
      sub: 'ಎಐ ಫ್ಯೂಚರ್ ಹೋಮ್ ವಿನ್ಯಾಸ ಪ್ಯಾಕೇಜ್',
      rooms: 'ಕೋಣೆ ಪಟ್ಟಿ',
      cost: 'ವೆಚ್ಚ ಅಂದಾಜು',
      sun: 'ಸೂರ್ಯನ ಬೆಳಕು',
      access: 'ಪ್ರವೇಶಸಾಧ್ಯತೆ',
      ideas: 'ಸಲಹೆಗಳು',
    },
  };

  langs.forEach((lang, page) => {
    if (page > 0) doc.addPage();
    const t = copy[lang];
    doc.rect(0, 0, doc.page.width, 110).fill('#142033');
    drawText(doc, font, t.sub, 48, 42, 11, '#E8B86D');
    drawText(doc, font, t.title, 48, 68, 22, '#F7F4EE');
    drawText(doc, font, lang === 'kn' ? 'ಬೆಂಗಳೂರು · ಮೀಟರ್' : `${opts.plan.location.address} · ${opts.plan.facing} facing`, 48, 92, 10, '#D5DDD8');
    let y = 130;
    if (opts.images?.[0]?.startsWith('data:image')) {
      try {
        const buf = Buffer.from(opts.images[0].split(',')[1] ?? '', 'base64');
        doc.image(buf, 48, y, { fit: [230, 130] });
      } catch {
        /* ignore bad image */
      }
    }
    // Draw 2D floor plan schematic in vector
    const fpX = 295;
    const fpY = y;
    const scale = Math.min(110 / Math.max(4, opts.plan.plot.width), 120 / Math.max(4, opts.plan.plot.depth));
    for (const room of opts.plan.rooms.filter((r) => r.floor === 0)) {
      if (room.polygon.length < 3) continue;
      doc.save();
      doc.moveTo(fpX + room.polygon[0].x * scale, fpY + room.polygon[0].y * scale);
      for (let i = 1; i < room.polygon.length; i++) {
        doc.lineTo(fpX + room.polygon[i].x * scale, fpY + room.polygon[i].y * scale);
      }
      doc.closePath().fillAndStroke('#F4EFE4', '#1F6F6A');
      doc.restore();
    }
    doc.image(qr, 435, y, { width: 105 });
    y = 280;
    drawText(doc, font, t.rooms, 48, y, 13, '#1F6F6A');
    y += 20;
    for (const room of opts.plan.rooms.filter((r) => r.floor === 0).slice(0, 10)) {
      const label = lang === 'kn' ? room.nameKn : room.name;
      const area = formatArea(polygonArea(room.polygon), 'metric');
      drawText(doc, font, `${label}  ·  ${area}`, 48, y, 10);
      y += 15;
    }
    y += 8;
    drawText(doc, font, t.cost, 48, y, 13, '#1F6F6A');
    y += 20;
    drawText(doc, font, `${formatLakhCrore(cost.total)}  ·  ${Math.round(cost.builtUpSqft)} sq ft · ₹${cost.ratePerSqft}/sq ft · ${Math.ceil(cost.paintLitres)}L paint · ${cost.tileCount} tiles`, 48, y, 10);
    y += 22;
    drawText(doc, font, `${t.sun}: ${sun.score}/100 (Summer ${sun.summerScore} / Winter ${sun.winterScore})    ${t.access}: ${analysis.accessibility}/100`, 48, y, 10);
    y += 24;
    drawText(doc, font, t.ideas, 48, y, 13, '#1F6F6A');
    y += 18;
    for (const sug of analysis.suggestions.slice(0, 4)) {
      y = wrap(doc, font, lang === 'kn' ? sug.detailKn : sug.detail, 48, y, 9.5, 495);
    }
    doc.moveTo(48, 760).lineTo(547, 760).stroke('#E8B86D');
  });

  doc.end();
  return done;
}
