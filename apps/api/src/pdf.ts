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

type Doc = import('pdfkit').PDFDocument;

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
    doc.rect(0, 0, doc.page.width, 120).fill('#142033');
    drawText(doc, font, t.sub, 48, 46, 11, '#E8B86D');
    drawText(doc, font, t.title, 48, 72, 22, '#F7F4EE');
    drawText(doc, font, lang === 'kn' ? 'ಬೆಂಗಳೂರು · ಮೀಟರ್' : `${opts.plan.location.address} · ${opts.plan.facing} facing`, 48, 98, 10, '#D5DDD8');
    let y = 150;
    if (opts.images?.[0]?.startsWith('data:image')) {
      try {
        const buf = Buffer.from(opts.images[0].split(',')[1] ?? '', 'base64');
        doc.image(buf, 48, y, { fit: [240, 140] });
      } catch {
        /* ignore bad image */
      }
    }
    doc.image(qr, 420, 145, { width: 110 });
    y = 310;
    drawText(doc, font, t.rooms, 48, y, 14, '#1F6F6A');
    y += 24;
    for (const room of opts.plan.rooms.filter((r) => r.floor === 0).slice(0, 12)) {
      const label = lang === 'kn' ? room.nameKn : room.name;
      const area = formatArea(polygonArea(room.polygon), 'metric');
      drawText(doc, font, `${label}  ·  ${area}`, 48, y, 11);
      y += 16;
    }
    y += 10;
    drawText(doc, font, t.cost, 48, y, 14, '#1F6F6A');
    y += 22;
    drawText(doc, font, `${formatLakhCrore(cost.total)}  ·  ${Math.round(cost.builtUpSqft)} sq ft · ₹${cost.ratePerSqft}/sq ft`, 48, y, 12);
    y += 28;
    drawText(doc, font, `${t.sun}: ${sun.score}/100    ${t.access}: ${analysis.accessibility}/100`, 48, y, 12);
    y += 28;
    drawText(doc, font, t.ideas, 48, y, 14, '#1F6F6A');
    y += 22;
    for (const sug of analysis.suggestions.slice(0, 4)) {
      y = wrap(doc, font, lang === 'kn' ? sug.detailKn : sug.detail, 48, y, 10, 500);
    }
    doc.moveTo(48, 760).lineTo(360, 760).stroke('#E8B86D');
  });

  doc.end();
  return done;
}
