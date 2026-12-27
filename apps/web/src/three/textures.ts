import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  baseRoughness: number;
  metalness: number;
}

const MAX_CACHE_ENTRIES = 24;
const pbrCache = new Map<string, PbrTextureSet>();
let wallBumpTex: THREE.CanvasTexture | null = null;

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(canvas: HTMLCanvasElement, isColor: boolean, repeat = 0.45): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4; // Crisp at glancing angles while light on Radeon 680M
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Subtle deterministic pseudo-random generator for stable procedural grain. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getWallBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (wallBumpTex) return wallBumpTex;
  const [c, ctx] = makeCanvas(128);
  const rand = mulberry32(42);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1600; i++) {
    const x = Math.floor(rand() * 128);
    const y = Math.floor(rand() * 128);
    const v = 114 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }
  wallBumpTex = finalizeTexture(c, false, 1.4);
  return wallBumpTex;
}

export function getFloorPbr(materialId: string, baseHex: string): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  const key = `${materialId}:${baseHex}`;
  const existing = pbrCache.get(key);
  if (existing) return existing;

  // Simple bounded cache eviction with proper GPU disposal
  if (pbrCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = pbrCache.keys().next().value;
    if (firstKey) {
      const old = pbrCache.get(firstKey);
      if (old) {
        old.map.dispose();
        old.roughnessMap.dispose();
        old.bumpMap.dispose();
      }
      pbrCache.delete(firstKey);
    }
  }

  const size = 256;
  const [cCol, col] = makeCanvas(size);
  const [cRgh, rgh] = makeCanvas(size);
  const [cBmp, bmp] = makeCanvas(size);
  const rand = mulberry32(materialId.length * 131 + baseHex.charCodeAt(1) * 17);

  col.fillStyle = baseHex;
  col.fillRect(0, 0, size, size);
  rgh.fillStyle = '#909090';
  rgh.fillRect(0, 0, size, size);
  bmp.fillStyle = '#808080';
  bmp.fillRect(0, 0, size, size);

  let baseRoughness = 0.65;
  let metalness = 0.04;
  let repeat = 0.5;

  if (materialId === 'oak' || materialId === 'ash' || materialId === 'walnut') {
    baseRoughness = 0.52;
    repeat = 0.48;
    const planks = 4;
    const pw = size / planks;
    for (let i = 0; i < planks; i++) {
      const tone = (rand() - 0.5) * 0.14;
      col.fillStyle = tone > 0 ? `rgba(255,248,236,${tone})` : `rgba(30,18,8,${-tone})`;
      col.fillRect(i * pw, 0, pw - 2, size);
      // Plank seam
      col.fillStyle = 'rgba(20,12,6,0.34)';
      col.fillRect((i + 1) * pw - 2, 0, 2, size);
      bmp.fillStyle = '#252525';
      bmp.fillRect((i + 1) * pw - 2, 0, 2, size);
      rgh.fillStyle = '#d8d8d8';
      rgh.fillRect((i + 1) * pw - 2, 0, 2, size);
      // Horizontal plank stagger joint
      const jY = Math.floor(((i * 97 + 40) % (size - 32)) + 16);
      col.fillRect(i * pw, jY, pw, 2);
      bmp.fillRect(i * pw, jY, pw, 2);
      // Organic wood grain streaks
      for (let g = 0; g < 22; g++) {
        const gx = i * pw + rand() * (pw - 6) + 3;
        const alpha = 0.04 + rand() * 0.08;
        col.strokeStyle = rand() > 0.35 ? `rgba(40,22,8,${alpha})` : `rgba(255,242,222,${alpha * 0.7})`;
        col.lineWidth = 1;
        col.beginPath();
        col.moveTo(gx, 0);
        col.bezierCurveTo(gx + (rand() - 0.5) * 8, size * 0.33, gx + (rand() - 0.5) * 8, size * 0.66, gx, size);
        col.stroke();
        bmp.strokeStyle = `rgba(${100 + Math.floor(rand() * 60)},${100 + Math.floor(rand() * 60)},${100 + Math.floor(rand() * 60)},0.25)`;
        bmp.beginPath();
        bmp.moveTo(gx, 0);
        bmp.lineTo(gx, size);
        bmp.stroke();
      }
    }
  } else if (materialId === 'marble') {
    baseRoughness = 0.22;
    metalness = 0.08;
    repeat = 0.35;
    rgh.fillStyle = '#404040';
    rgh.fillRect(0, 0, size, size);
    // Soft cloud washes
    for (let i = 0; i < 12; i++) {
      const grad = col.createRadialGradient(rand() * size, rand() * size, 4, rand() * size, rand() * size, 90);
      grad.addColorStop(0, 'rgba(200,195,188,0.18)');
      grad.addColorStop(1, 'rgba(200,195,188,0)');
      col.fillStyle = grad;
      col.fillRect(0, 0, size, size);
    }
    // Delicate veins
    for (let i = 0; i < 9; i++) {
      const x0 = rand() * size;
      col.strokeStyle = i % 3 === 0 ? 'rgba(176,148,102,0.28)' : 'rgba(108,112,120,0.26)';
      col.lineWidth = i % 3 === 0 ? 1.5 : 1 + rand() * 1.8;
      col.beginPath();
      col.moveTo(x0, 0);
      col.bezierCurveTo(rand() * size, size * 0.3, rand() * size, size * 0.7, rand() * size, size);
      col.stroke();
      bmp.strokeStyle = 'rgba(100,100,100,0.3)';
      bmp.stroke();
    }
    // Subtle slab grid seams
    col.strokeStyle = 'rgba(120,118,114,0.2)';
    col.lineWidth = 1.5;
    col.strokeRect(0, 0, size, size);
  } else if (materialId === 'granite') {
    baseRoughness = 0.36;
    metalness = 0.08;
    repeat = 0.6;
    rgh.fillStyle = '#626262';
    rgh.fillRect(0, 0, size, size);
    for (let i = 0; i < 1800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const s = 1 + rand() * 2.4;
      const pick = rand();
      col.fillStyle = pick < 0.35 ? 'rgba(25,25,28,0.34)' : pick < 0.7 ? 'rgba(245,242,236,0.28)' : 'rgba(155,135,112,0.25)';
      col.fillRect(x, y, s, s);
      const bv = pick < 0.5 ? 105 : 155;
      bmp.fillStyle = `rgb(${bv},${bv},${bv})`;
      bmp.fillRect(x, y, s, s);
    }
  } else if (materialId === 'travertine') {
    baseRoughness = 0.68;
    repeat = 0.42;
    for (let y = 0; y < size; y += 3) {
      const alpha = 0.04 + rand() * 0.09;
      col.fillStyle = rand() > 0.5 ? `rgba(120,96,68,${alpha})` : `rgba(255,248,236,${alpha})`;
      col.fillRect(0, y, size, 2);
      bmp.fillStyle = rand() > 0.5 ? 'rgba(95,95,95,0.35)' : 'rgba(150,150,150,0.35)';
      bmp.fillRect(0, y, size, 2);
    }
    col.strokeStyle = 'rgba(90,74,56,0.25)';
    col.lineWidth = 2;
    col.strokeRect(1, 1, size - 2, size - 2);
  } else if (materialId === 'concrete') {
    baseRoughness = 0.76;
    repeat = 0.4;
    rgh.fillStyle = '#c4c4c4';
    rgh.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 2 + rand() * 14;
      col.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.03)';
      col.fillRect(x, y, r, r);
      const bv = 112 + Math.floor(rand() * 34);
      bmp.fillStyle = `rgb(${bv},${bv},${bv})`;
      bmp.fillRect(x, y, 3, 3);
    }
  } else {
    // Ceramic, vitrified, terracotta, and bathroom tiles with realistic grout
    baseRoughness = materialId === 'terracotta' ? 0.8 : 0.34;
    const step = 64;
    rgh.fillStyle = materialId === 'terracotta' ? '#cfcfcf' : '#565656';
    rgh.fillRect(0, 0, size, size);
    for (let ty = 0; ty < size; ty += step) {
      for (let tx = 0; tx < size; tx += step) {
        const shade = (rand() - 0.5) * 0.09;
        col.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(0,0,0,${-shade})`;
        col.fillRect(tx + 2, ty + 2, step - 4, step - 4);
      }
    }
    col.strokeStyle = 'rgba(42,38,34,0.34)';
    col.lineWidth = 3;
    rgh.strokeStyle = '#efefef';
    rgh.lineWidth = 3;
    bmp.strokeStyle = '#202020';
    bmp.lineWidth = 3;
    for (let p = 0; p <= size; p += step) {
      col.beginPath(); col.moveTo(p, 0); col.lineTo(p, size); col.stroke();
      col.beginPath(); col.moveTo(0, p); col.lineTo(size, p); col.stroke();
      rgh.beginPath(); rgh.moveTo(p, 0); rgh.lineTo(p, size); rgh.stroke();
      rgh.beginPath(); rgh.moveTo(0, p); rgh.lineTo(size, p); rgh.stroke();
      bmp.beginPath(); bmp.moveTo(p, 0); bmp.lineTo(p, size); bmp.stroke();
      bmp.beginPath(); bmp.moveTo(0, p); bmp.lineTo(size, p); bmp.stroke();
    }
  }

  const set: PbrTextureSet = {
    map: finalizeTexture(cCol, true, repeat),
    roughnessMap: finalizeTexture(cRgh, false, repeat),
    bumpMap: finalizeTexture(cBmp, false, repeat),
    baseRoughness,
    metalness,
  };
  pbrCache.set(key, set);
  return set;
}

/** Backwards-compatible albedo accessor. */
export function getFloorTexture(materialId: string, baseHex: string): THREE.CanvasTexture | null {
  return getFloorPbr(materialId, baseHex)?.map ?? null;
}

export function disposeTextureCache(): void {
  for (const set of pbrCache.values()) {
    set.map.dispose();
    set.roughnessMap.dispose();
    set.bumpMap.dispose();
  }
  pbrCache.clear();
  if (wallBumpTex) {
    wallBumpTex.dispose();
    wallBumpTex = null;
  }
}
