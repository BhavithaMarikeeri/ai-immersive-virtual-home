import * as THREE from 'three';

function makeMatCache() {
  const map = new Map<string, THREE.MeshStandardMaterial>();
  return (color: string, roughness = 0.6, metalness = 0.05, emissive?: string, emissiveIntensity = 0) => {
    const key = `${color}|${roughness}|${metalness}|${emissive ?? ''}|${emissiveIntensity}`;
    const hit = map.get(key);
    if (hit) return hit;
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      ...(emissive ? { emissive, emissiveIntensity } : {}),
    });
    map.set(key, mat);
    return mat;
  };
}

function addBox(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.MeshStandardMaterial,
  rx = 0,
  ry = 0,
  rz = 0,
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d)), mat);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}

function addCyl(
  g: THREE.Group,
  rt: number,
  rb: number,
  h: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.MeshStandardMaterial,
  seg = 10,
) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}

/** Recursively disposes geometries and materials created for a procedural group. */
export function disposeObject3D(root: THREE.Object3D): void {
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => mats.add(m));
      else mats.add(mesh.material);
    }
  });
  mats.forEach((m) => m.dispose());
}

export function buildFurniture(kind: string, color: string, dims: { w: number; d: number; h: number }, finish = ''): THREE.Group {
  const g = new THREE.Group();
  const { w, d, h } = dims;
  const getMat = makeMatCache();

  const finishName = finish.toLowerCase();
  const mainRoughness = /velvet|fabric|upholstered|linen|wool/.test(finishName) ? 0.9
    : /metal|steel|brass|chrome/.test(finishName) ? 0.28
      : /marble|stone|quartz|ceramic/.test(finishName) ? 0.42
        : /wood|oak|walnut|teak|veneer/.test(finishName) ? 0.5 : 0.65;
  const mainMetalness = /metal|steel|brass|chrome/.test(finishName) ? 0.72 : /marble|stone|quartz/.test(finishName) ? 0.12 : 0.04;
  const main = getMat(color || '#c4a574', mainRoughness, mainMetalness);
  const darkWood = getMat('#4b3525', 0.55, 0.06);
  const lightWood = getMat('#d7c4a8', 0.55, 0.03);
  const brass = getMat('#c6a15b', 0.28, 0.8);
  const chrome = getMat('#cfd6dc', 0.22, 0.86);
  const ceramic = getMat('#f6f6f2', 0.18, 0.06);
  const fabricLight = getMat('#f0ebe2', 0.92, 0);
  const pillowAccent = getMat('#d8a96e', 0.88, 0);
  const screenMat = getMat('#11161f', 0.14, 0.25);

  if (kind === 'sofa' || kind === 'sectional' || kind === 'armchair' || kind === 'bench') {
    const legH = 0.12;
    const baseH = 0.16;
    const cushionH = 0.15;
    // Tapered legs
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addCyl(g, 0.025, 0.018, legH, sx * (w / 2 - 0.1), legH / 2, sz * (d / 2 - 0.1), darkWood, 8);
      }
    }
    // Base frame
    addBox(g, w, baseH, d, 0, legH + baseH / 2, 0, darkWood);
    // Seat cushions
    const seats = kind === 'armchair' ? 1 : kind === 'sectional' ? 3 : Math.max(2, Math.round(w / 0.72));
    const innerW = w - (kind === 'bench' ? 0.04 : 0.3);
    const cw = innerW / seats - 0.03;
    for (let i = 0; i < seats; i++) {
      const cx = -innerW / 2 + (i + 0.5) * (innerW / seats);
      addBox(g, cw, cushionH, d - 0.2, cx, legH + baseH + cushionH / 2, 0.06, main);
    }
    if (kind !== 'bench') {
      // Backrest frame + angled back cushions
      addBox(g, w, 0.44, 0.14, 0, legH + baseH + 0.22, -d / 2 + 0.07, main);
      for (let i = 0; i < seats; i++) {
        const cx = -innerW / 2 + (i + 0.5) * (innerW / seats);
        addBox(g, cw, 0.32, 0.12, cx, legH + baseH + cushionH + 0.16, -d / 2 + 0.18, main, -0.14, 0, 0);
      }
      // Armrests
      addBox(g, 0.15, 0.34, d, -w / 2 + 0.075, legH + baseH + 0.16, 0, main);
      addBox(g, 0.15, 0.34, d, w / 2 - 0.075, legH + baseH + 0.16, 0, main);
      // Throw pillows
      addBox(g, 0.28, 0.26, 0.09, -w / 2 + 0.26, legH + baseH + cushionH + 0.12, -d / 2 + 0.28, pillowAccent, -0.25, 0.35, 0.08);
      if (kind !== 'armchair') {
        addBox(g, 0.28, 0.26, 0.09, w / 2 - 0.26, legH + baseH + cushionH + 0.12, -d / 2 + 0.28, fabricLight, -0.25, -0.35, -0.08);
      }
    }
    if (kind === 'sectional') {
      const chD = d * 0.85;
      addBox(g, 0.72, baseH, chD, w / 2 - 0.36, legH + baseH / 2, d / 2 + chD / 2 - 0.1, darkWood);
      addBox(g, 0.68, cushionH, chD - 0.04, w / 2 - 0.36, legH + baseH + cushionH / 2, d / 2 + chD / 2 - 0.1, main);
      addCyl(g, 0.025, 0.018, legH, w / 2 - 0.1, legH / 2, d / 2 + chD - 0.2, darkWood, 8);
      addCyl(g, 0.025, 0.018, legH, w / 2 - 0.62, legH / 2, d / 2 + chD - 0.2, darkWood, 8);
    }
  } else if (kind === 'bed' || kind === 'bunk') {
    const legH = 0.12;
    const frameH = 0.18;
    // Frame + recessed legs
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(g, 0.07, legH, 0.07, sx * (w / 2 - 0.08), legH / 2, sz * (d / 2 - 0.08), darkWood);
      }
    }
    addBox(g, w, frameH, d, 0, legH + frameH / 2, 0, lightWood);
    // Mattress
    addBox(g, w - 0.08, 0.18, d - 0.1, 0, legH + frameH + 0.09, 0.02, fabricLight);
    // Folded duvet blanket
    addBox(g, w - 0.04, 0.06, d * 0.66, 0, legH + frameH + 0.19, d * 0.15, main);
    addBox(g, w - 0.05, 0.03, 0.2, 0, legH + frameH + 0.22, -d * 0.16, fabricLight);
    // Two pillows (or one for single bed)
    const pCount = w > 1.2 ? 2 : 1;
    for (let i = 0; i < pCount; i++) {
      const px = pCount === 1 ? 0 : (i === 0 ? -w * 0.23 : w * 0.23);
      addBox(g, pCount === 1 ? w * 0.65 : w * 0.39, 0.11, 0.32, px, legH + frameH + 0.23, -d / 2 + 0.28, ceramic, 0.12, 0, 0);
    }
    // Upholstered / paneled headboard
    addBox(g, w + 0.08, 0.92, 0.09, 0, 0.56, -d / 2 + 0.045, darkWood);
    addBox(g, w - 0.06, 0.64, 0.05, 0, 0.62, -d / 2 + 0.095, main);
    if (kind === 'bunk') {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(g, 0.06, 1.55, 0.06, sx * (w / 2 - 0.04), 0.78, sz * (d / 2 - 0.04), darkWood);
        }
      }
      addBox(g, w, 0.14, d, 0, 1.22, 0, lightWood);
      addBox(g, w - 0.08, 0.14, d - 0.1, 0, 1.35, 0, fabricLight);
    }
  } else if (kind === 'chair') {
    const seatH = 0.45;
    // Tapered wooden legs
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addCyl(g, 0.02, 0.014, seatH, sx * (w * 0.36), seatH / 2, sz * (d * 0.36), darkWood, 8);
      }
    }
    // Seat cushion
    addBox(g, w * 0.86, 0.06, d * 0.84, 0, seatH, 0, main);
    // Backrest posts + curved horizontal slat
    addBox(g, 0.035, 0.42, 0.035, -w * 0.36, seatH + 0.21, -d * 0.38, darkWood);
    addBox(g, 0.035, 0.42, 0.035, w * 0.36, seatH + 0.21, -d * 0.38, darkWood);
    addBox(g, w * 0.82, 0.16, 0.04, 0, seatH + 0.34, -d * 0.38, main, -0.08, 0, 0);
  } else if (kind === 'dining-table' || kind === 'desk' || kind === 'coffee-table' || kind === 'side-table') {
    const topThick = 0.045;
    addBox(g, w, topThick, d, 0, h - topThick / 2, 0, main);
    addBox(g, w - 0.12, 0.06, d - 0.12, 0, h - topThick - 0.03, 0, darkWood);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addCyl(g, 0.032, 0.02, h - topThick, sx * (w / 2 - 0.08), (h - topThick) / 2, sz * (d / 2 - 0.08), darkWood, 8);
      }
    }
    if (kind === 'desk') {
      // Modesty drawer unit
      addBox(g, 0.34, 0.24, d - 0.16, w / 2 - 0.22, h - 0.18, 0, lightWood);
      addBox(g, 0.1, 0.018, 0.02, w / 2 - 0.22, h - 0.14, (d - 0.16) / 2 + 0.01, brass);
    }
  } else if (kind === 'wardrobe' || kind === 'cabinet' || kind === 'shoe-rack') {
    addBox(g, w, 0.08, d - 0.04, 0, 0.04, 0, darkWood); // toe kick
    addBox(g, w, h - 0.08, d, 0, 0.08 + (h - 0.08) / 2, 0, main);
    const doors = Math.max(2, Math.round(w / 0.52));
    const dw = w / doors;
    for (let i = 0; i < doors; i++) {
      const dx = -w / 2 + (i + 0.5) * dw;
      addBox(g, dw - 0.04, h - 0.22, 0.02, dx, h / 2 + 0.03, d / 2 + 0.008, lightWood);
      const handleX = i % 2 === 0 ? dx + dw * 0.32 : dx - dw * 0.32;
      addBox(g, 0.018, 0.22, 0.025, handleX, h * 0.52, d / 2 + 0.025, brass);
    }
  } else if (kind === 'bookshelf' || kind === 'pooja') {
    addBox(g, w, h, 0.04, 0, h / 2, -d / 2 + 0.02, darkWood);
    addBox(g, 0.04, h, d, -w / 2 + 0.02, h / 2, 0, main);
    addBox(g, 0.04, h, d, w / 2 - 0.02, h / 2, 0, main);
    const shelves = 4;
    for (let i = 0; i <= shelves; i++) {
      addBox(g, w, 0.035, d, 0, Math.max(0.03, (h * i) / shelves), 0, main);
    }
    if (kind === 'pooja') {
      // Decorative brass arch + diya glow pedestal
      addBox(g, w * 0.4, 0.05, d * 0.5, 0, h * 0.32, 0.05, brass);
      addCyl(g, 0.06, 0.08, 0.14, 0, h * 0.42, 0.05, brass, 10);
    }
  } else if (kind === 'tv-unit') {
    // Low floating console + mounted flat screen TV
    addBox(g, w, 0.42, d, 0, 0.24, 0, darkWood);
    addBox(g, w - 0.06, 0.04, d + 0.02, 0, 0.46, 0, main);
    addBox(g, Math.min(w * 0.82, 1.4), 0.78, 0.04, 0, 1.04, -d * 0.18, screenMat);
    addBox(g, 0.36, 0.03, 0.18, 0, 0.5, -d * 0.18, chrome);
  } else if (kind === 'kitchen-counter') {
    addBox(g, w, 0.1, d - 0.08, 0, 0.05, -0.02, darkWood); // toe-kick
    addBox(g, w, h - 0.14, d - 0.02, 0, 0.1 + (h - 0.14) / 2, 0, fabricLight);
    // Granite countertop with slight overhang
    addBox(g, w + 0.04, 0.05, d + 0.04, 0, h - 0.025, 0, getMat('#36383c', 0.28, 0.1));
    // Backsplash
    addBox(g, w + 0.04, 0.42, 0.03, 0, h + 0.21, -d / 2 + 0.015, getMat('#d8d3c9', 0.35, 0.05));
    // Cabinet doors & handles
    const doors = Math.max(2, Math.round(w / 0.55));
    for (let i = 0; i < doors; i++) {
      const dx = -w / 2 + (i + 0.5) * (w / doors);
      addBox(g, 0.12, 0.018, 0.025, dx, h - 0.18, d / 2 + 0.015, chrome);
    }
    // Inset sink basin & faucet
    addBox(g, 0.48, 0.02, 0.38, -w * 0.22, h + 0.005, 0, chrome);
    addCyl(g, 0.014, 0.014, 0.22, -w * 0.22, h + 0.12, -0.18, chrome, 8);
    // Stovetop glass hob
    addBox(g, 0.56, 0.015, 0.42, w * 0.22, h + 0.006, 0, screenMat);
  } else if (kind === 'fridge') {
    addBox(g, w, h, d, 0, h / 2, 0, getMat('#dfe5ea', 0.26, 0.55));
    // French door seams & vertical handles
    addBox(g, 0.012, h * 0.62, 0.015, 0, h * 0.66, d / 2 + 0.005, screenMat);
    addBox(g, w - 0.02, 0.012, 0.015, 0, h * 0.35, d / 2 + 0.005, screenMat);
    addCyl(g, 0.012, 0.012, 0.42, -0.05, h * 0.64, d / 2 + 0.035, chrome, 8);
    addCyl(g, 0.012, 0.012, 0.42, 0.05, h * 0.64, d / 2 + 0.035, chrome, 8);
  } else if (kind === 'wc') {
    addBox(g, w * 0.72, 0.46, 0.2, 0, 0.52, -d / 2 + 0.12, ceramic); // cistern
    addCyl(g, w * 0.3, w * 0.22, 0.38, 0, 0.19, 0.08, ceramic, 12); // pedestal
    addBox(g, w * 0.68, 0.05, d * 0.62, 0, 0.41, 0.08, ceramic); // seat
  } else if (kind === 'basin') {
    addBox(g, w, h * 0.86, d * 0.78, 0, h * 0.43, 0, main); // vanity cabinet
    addBox(g, w + 0.04, 0.05, d * 0.82, 0, h * 0.9, 0, ceramic); // top counter
    addCyl(g, 0.18, 0.14, 0.09, 0, h * 0.95, 0.02, ceramic, 14); // vessel sink
    addCyl(g, 0.014, 0.014, 0.18, 0, h + 0.09, -d * 0.22, chrome, 8); // faucet
  } else if (kind === 'bathtub') {
    addBox(g, w, h, d, 0, h / 2, 0, ceramic);
    addBox(g, w - 0.18, 0.12, d - 0.18, 0, h - 0.04, 0, getMat('#cfe5ee', 0.12, 0.08));
    addCyl(g, 0.02, 0.02, 0.22, w / 2 - 0.12, h + 0.1, 0, chrome, 8);
  } else if (kind === 'plant') {
    addCyl(g, 0.17, 0.12, 0.28, 0, 0.14, 0, getMat('#c46a45', 0.82, 0), 12);
    addCyl(g, 0.15, 0.15, 0.03, 0, 0.27, 0, darkWood, 12);
    const leafDark = getMat('#245536', 0.82, 0);
    const leafMid = getMat('#347448', 0.8, 0);
    const puffs: [number, number, number, number][] = [
      [0, 0.62, 0, 0.24],
      [-0.14, 0.72, 0.08, 0.16],
      [0.14, 0.68, -0.06, 0.17],
      [0.02, 0.85, 0.04, 0.15],
    ];
    puffs.forEach(([lx, ly, lz, lr], i) => {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(lr, 1), i % 2 === 0 ? leafDark : leafMid);
      m.position.set(lx, ly, lz);
      m.castShadow = true;
      g.add(m);
    });
  } else if (kind === 'lamp') {
    addCyl(g, 0.14, 0.16, 0.04, 0, 0.02, 0, brass, 12);
    addCyl(g, 0.015, 0.018, h - 0.18, 0, (h - 0.18) / 2 + 0.04, 0, brass, 8);
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.2, 0.24, 14, 1, true),
      getMat('#f6eedc', 0.7, 0, '#ffcf8a', 0.25),
    );
    shade.position.y = h - 0.08;
    shade.material.side = THREE.DoubleSide;
    g.add(shade);
  } else if (kind === 'fan') {
    addCyl(g, 0.02, 0.02, 0.28, 0, h - 0.14, 0, brass, 8);
    addCyl(g, 0.1, 0.1, 0.07, 0, h - 0.28, 0, brass, 12);
  } else if (kind === 'rug') {
    addBox(g, w, 0.018, d, 0, 0.009, 0, getMat(color || '#d8cfc0', 0.98, 0));
  } else if (kind === 'curtain') {
    addCyl(g, 0.014, 0.014, w + 0.2, 0, h - 0.03, 0, brass, 8).rotation.z = Math.PI / 2;
    const pleats = Math.max(4, Math.round(w / 0.18));
    for (let i = 0; i < pleats; i++) {
      const px = -w / 2 + (i + 0.5) * (w / pleats);
      addCyl(g, 0.06, 0.07, h - 0.08, px, (h - 0.08) / 2, (i % 2 === 0 ? 1 : -1) * 0.025, main, 8);
    }
  } else {
    addBox(g, w, h, d, 0, h / 2, 0, main);
  }

  g.userData = { kind };
  return g;
}
