import * as THREE from 'three';

const cache = new Map<string, THREE.CanvasTexture>();

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function getFloorTexture(materialId: string, baseHex: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const key = `${materialId}:${baseHex}`;
  if (cache.has(key)) return cache.get(key)!;

  const [c, ctx] = makeCanvas(256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  if (materialId === 'oak' || materialId === 'ash' || materialId === 'walnut') {
    // Wood planks + subtle grain lines
    const planks = 4;
    const pw = 256 / planks;
    for (let i = 0; i < planks; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(i * pw, 0, pw - 2, 256);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect((i + 1) * pw - 2, 0, 2, 256);
      for (let g = 0; g < 18; g++) {
        ctx.strokeStyle = 'rgba(0,0,0,0.08)';
        ctx.beginPath();
        const gx = i * pw + ((g * 17) % (pw - 6)) + 3;
        ctx.moveTo(gx, 0);
        ctx.bezierCurveTo(gx + 3, 85, gx - 3, 170, gx, 256);
        ctx.stroke();
      }
    }
  } else if (materialId === 'marble') {
    ctx.strokeStyle = 'rgba(130,130,135,0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo((i * 47) % 256, 0);
      ctx.bezierCurveTo(90, 80 + i * 15, 180, 140, (i * 83 + 40) % 256, 256);
      ctx.stroke();
    }
  } else if (materialId === 'granite' || materialId === 'concrete') {
    for (let i = 0; i < 420; i++) {
      const x = (i * 73) % 256;
      const y = (i * 137) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.14)';
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    // Vitrified / terracotta / blue bath tiles
    const step = 64;
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 2;
    for (let p = 0; p <= 256; p += step) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(256, p);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.5, 0.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}
