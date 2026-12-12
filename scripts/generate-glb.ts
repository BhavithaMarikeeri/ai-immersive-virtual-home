import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { CATALOG } from '../packages/shared/src/catalog';
import { buildFurniture } from '../apps/web/src/three/furniture';

// Minimal FileReader polyfill for GLTFExporter in Node.js
if (typeof globalThis.FileReader === 'undefined') {
  class NodeFileReader {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    async readAsArrayBuffer(blob: Blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend?.();
    }
    async readAsDataURL(blob: Blob) {
      const buf = Buffer.from(await blob.arrayBuffer());
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${buf.toString('base64')}`;
      this.onloadend?.();
    }
  }
  globalThis.FileReader = NodeFileReader as unknown as typeof FileReader;
}

const outDir = path.resolve(process.cwd(), 'apps/web/public/models');
mkdirSync(outDir, { recursive: true });

async function main() {
  const exporter = new GLTFExporter();
  const seen = new Set<string>();

  for (const item of CATALOG) {
    if (seen.has(item.procedural)) continue;
    seen.add(item.procedural);
    const group = buildFurniture(item.procedural, item.color, item.dimensions);
    const scene = new THREE.Scene();
    scene.add(group);
    const glb = await exporter.parseAsync(scene, { binary: true });
    if (glb instanceof ArrayBuffer) {
      const file = path.join(outDir, `${item.procedural}.glb`);
      writeFileSync(file, Buffer.from(glb));
    }
  }

  console.log(`Generated ${seen.size} procedural GLB models in ${outDir}`);
}

void main();
