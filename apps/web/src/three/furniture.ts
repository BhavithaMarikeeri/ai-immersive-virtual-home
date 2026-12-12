import * as THREE from 'three';

function mat(color: string, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function box(g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, color: string, rough = 0.6) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, rough));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}

export function buildFurniture(kind: string, color: string, dims: { w: number; d: number; h: number }): THREE.Group {
  const g = new THREE.Group();
  const { w, d, h } = dims;
  const wood = color || '#c4a574';
  if (kind === 'sofa' || kind === 'sectional' || kind === 'armchair' || kind === 'bench') {
    box(g, w, 0.22, d, 0, 0.28, 0, wood);
    box(g, w, 0.42, 0.18, 0, 0.55, -d / 2 + 0.1, wood, 0.8);
    box(g, 0.16, 0.32, d, -w / 2 + 0.08, 0.42, 0, wood);
    box(g, 0.16, 0.32, d, w / 2 - 0.08, 0.42, 0, wood);
    if (kind === 'sectional') box(g, 0.7, 0.22, d * 0.9, w / 2 - 0.2, 0.28, d * 0.35, wood);
  } else if (kind === 'bed' || kind === 'bunk') {
    box(g, w, 0.18, d, 0, 0.28, 0, '#d7c4a8');
    box(g, w, 0.16, d * 0.72, 0, 0.42, 0.1, '#f4f0e8', 0.9);
    box(g, w * 0.45, 0.12, 0.28, -w * 0.15, 0.52, -d / 2 + 0.25, '#fff');
    box(g, w, 0.5, 0.08, 0, 0.55, -d / 2 + 0.05, wood);
    if (kind === 'bunk') box(g, w, 0.12, d, 0, 1.15, 0, '#e4d5c3');
  } else if (kind === 'chair') {
    box(g, w * 0.85, 0.08, d * 0.85, 0, 0.45, 0, wood);
    box(g, w * 0.85, 0.4, 0.06, 0, 0.7, -d / 2 + 0.06, wood);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.05, 0.45, 0.05, (sx * w) / 2.4, 0.22, (sz * d) / 2.4, wood);
  } else if (kind === 'dining-table' || kind === 'desk' || kind === 'coffee-table' || kind === 'side-table') {
    box(g, w, 0.06, d, 0, h * 0.92, 0, wood, 0.4);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.06, h * 0.9, 0.06, (sx * w) / 2.4, h * 0.42, (sz * d) / 2.4, wood);
  } else if (kind === 'wardrobe' || kind === 'bookshelf' || kind === 'cabinet' || kind === 'shoe-rack' || kind === 'tv-unit' || kind === 'pooja') {
    box(g, w, h, d, 0, h / 2, 0, wood, 0.55);
    if (kind === 'bookshelf' || kind === 'pooja' || kind === 'shoe-rack') {
      for (let i = 1; i <= 3; i++) box(g, w * 0.92, 0.04, d * 0.9, 0, (h * i) / 4, 0, '#efe8dc');
    }
  } else if (kind === 'kitchen-counter') {
    box(g, w, h * 0.9, d, 0, h * 0.45, 0, '#f4f1ea');
    box(g, w, 0.04, d, 0, h * 0.92, 0, '#d9d4cc', 0.25);
  } else if (kind === 'fridge') {
    box(g, w, h, d, 0, h / 2, 0, '#e8eef2', 0.3);
    box(g, w * 0.9, 0.02, 0.02, 0, h * 0.62, d / 2, '#9aa');
  } else if (kind === 'wc') {
    box(g, w, 0.4, d, 0, 0.22, 0, '#f7f7f5', 0.2);
  } else if (kind === 'basin') {
    box(g, w, h, d * 0.8, 0, h / 2, 0, '#f7f7f5', 0.25);
  } else if (kind === 'bathtub') {
    box(g, w, h, d, 0, h / 2, 0, '#f7f7f5', 0.2);
  } else if (kind === 'plant') {
    box(g, 0.28, 0.26, 0.28, 0, 0.13, 0, '#c46a45');
    const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), mat('#2f6b45', 0.8));
    leaves.position.y = 0.7;
    leaves.castShadow = true;
    g.add(leaves);
  } else if (kind === 'lamp' || kind === 'fan') {
    box(g, 0.04, h, 0.04, 0, h / 2, 0, '#c6a15b', 0.3);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.2, 12), mat('#f4efe4', 0.5));
    shade.position.y = h;
    g.add(shade);
  } else if (kind === 'rug') {
    box(g, w, 0.02, d, 0, 0.01, 0, color, 1);
  } else if (kind === 'curtain') {
    box(g, w, h, 0.05, 0, h / 2, 0, color, 0.9);
  } else {
    box(g, w, h, d, 0, h / 2, 0, wood);
  }
  g.userData = { kind };
  return g;
}
