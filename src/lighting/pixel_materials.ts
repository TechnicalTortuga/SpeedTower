import * as THREE from 'three';
/** Original 32x32 replaceable tile placeholders, not sourced art. */
export type Tile = 'stone' | 'wood' | 'metal' | 'boost' | 'lava' | 'lava-emissive';
const localImages = new Map<Tile, ImageData>();
/** Optional licensed game art is installed locally, never committed as standalone files. */
export async function preloadLocalArt(): Promise<void> {
  await Promise.all((['stone','wood','metal','boost','lava','lava-emissive'] as const).map(async kind => {
    try {
      const response = await fetch(import.meta.env.BASE_URL + 'local-art/' + kind + '.png');
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return;
      const bitmap = await createImageBitmap(await response.blob());
      try {
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width; canvas.height = bitmap.height;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.drawImage(bitmap, 0, 0);
        localImages.set(kind, context.getImageData(0, 0, canvas.width, canvas.height));
      } finally { bitmap.close(); }
    } catch { /* standalone fallback remains valid */ }
  }));
}
export function pixelTile(kind: Tile): THREE.DataTexture {
  const size = 32, bytes = new Uint8Array(size * size * 4);
  const hash = (x: number, y: number) => ((x * 92837111 ^ y * 689287499) >>> 0) % 17;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const noise = hash(x, y) - 8;
    let rgb: number[];
    if (kind === 'stone') {
      const row = Math.floor(y / 8), offset = row % 2 * 8;
      const seam = y % 8 === 0 || (x + offset) % 16 === 0;
      const shade = seam ? 61 : (y % 8 === 1 ? 157 : 119 + hash(Math.floor((x + offset) / 16), row));
      rgb = [shade + noise, shade + noise - 5, shade + noise - 13];
    } else if (kind === 'wood') {
      const shade = x % 8 === 0 ? 68 : 129 + hash(x, Math.floor(y / 5));
      rgb = [shade + noise, shade * 0.75 + noise, shade * 0.46 + noise];
    } else if(kind==='lava'||kind==='lava-emissive'){
      const wave=Math.sin(x*.45+Math.cos(y*.7)*1.9)+Math.cos(y*.41+Math.sin(x*.47)*2.0);
      const heat=Math.max(0,Math.min(1,.52+wave*.22+noise*.027));
      const emission=Math.max(0,(heat-.24)/.76);
      rgb=kind==='lava'?[90+165*heat,14+137*heat*heat,8+35*heat*heat]:
        [255*emission,125*emission*emission,37*emission*emission];
    } else {
      const edge = x % 16 < 2 || y % 16 < 2;
      const shade = edge ? 65 : 170 + noise;
      rgb = kind === 'boost' ? [shade * 0.55, shade, shade * 0.73] : [shade, shade * 0.94, shade * 0.84];
    }
    const i = (y * size + x) * 4;
    bytes.set([...rgb.map(v => Math.max(0, Math.min(255, Math.round(v)))), 255], i);
  }
  const local = localImages.get(kind);
  const texture = local
    ? new THREE.DataTexture(new Uint8Array(local.data), local.width, local.height)
    : new THREE.DataTexture(bytes, size, size);
  if (local) texture.flipY = true;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapNearestFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
