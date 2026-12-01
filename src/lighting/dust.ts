import * as THREE from 'three';
import dustVertex from './shaders/dust.vert.glsl?raw';
import dustFragment from './shaders/dust.frag.glsl?raw';

export const DUST_FRAMES=[
  [
    '........','........','..++....','.++##...','.####+..',
    '..###...','...+....','........',
  ],
  [
    '........','..+##...','.++###..','+######.','.####++.',
    '..###+..','...+....','........',
  ],
  [
    '........','..+..+..','.++##...','+###.++.', '.##++#..',
    '..+..+..','....+...','........',
  ],
  [
    '........','..+.....','....+...','.+....+.', '..+.....',
    '.....+..','...+....','........',
  ],
] as const;

/** Original 8x8 pixel-art dust frames, no external texture or particle allocation. */
export function createDustAtlas():THREE.DataTexture {
  const cell=8,width=cell*DUST_FRAMES.length,height=cell;
  const bytes=new Uint8Array(width*height*4);
  for(const [frame,rows] of DUST_FRAMES.entries()) {
    for(let y=0;y<cell;y++) for(let x=0;x<cell;x++){
      const pixel=rows[y]![x], value=pixel==='#'?255:175;
      bytes.set([value,value,value,pixel==='.'?0:255],
        ((cell-1-y)*width+frame*cell+x)*4);
    }
  }
  const texture=new THREE.DataTexture(bytes,width,height);
  texture.magFilter=texture.minFilter=THREE.NearestFilter;
  texture.generateMipmaps=false;texture.needsUpdate=true;
  return texture;
}

export function createDustMaterial(atlas:THREE.Texture):THREE.ShaderMaterial{
  return new THREE.ShaderMaterial({
    vertexShader:dustVertex,fragmentShader:dustFragment,vertexColors:true,
    uniforms:{uDustAtlas:{value:atlas},uViewportHeight:{value:720}},
    transparent:true,depthWrite:false,depthTest:true,blending:THREE.NormalBlending,
  });
}
