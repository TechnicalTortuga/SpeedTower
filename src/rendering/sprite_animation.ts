import * as THREE from 'three';
import atlasUrl from '../assets/sprites/mc_atlas.png?url';

export type SpriteFrame='idle'|'run'|'rise'|'apex'|'fall'|'climb'|'slide'|'wall';
export interface SpriteMotion {
  grounded?:boolean; climbing?:boolean; vx?:number; vy?:number;
  wallSide?:number; wallSliding?:boolean; slidePose?:boolean;
}
export const SPRITE_COUNT=16;
export const CLIPS={
  idle:{first:0,count:6,fps:5},run:{first:6,count:5,fps:12},
  rise:{first:11,count:1,fps:1},apex:{first:12,count:1,fps:1},fall:{first:13,count:1,fps:1},
  climb:{first:6,count:5,fps:7},slide:{first:14,count:1,fps:1},wall:{first:15,count:1,fps:1},
} as const;
export function spriteFrame(p:SpriteMotion):SpriteFrame {
  if (p.climbing) return 'climb';
  if (p.grounded === undefined) return 'idle';
  if (p.grounded) {
    if (p.slidePose) return 'slide';
    return Math.abs(p.vx ?? 0) > .2 ? 'run' : 'idle';
  }
  if (p.wallSliding) return 'wall';
  const vy = p.vy ?? 0;
  return vy > 1.2 ? 'rise' : vy < -1.2 ? 'fall' : 'apex';
}
/** State changes reset the clip clock. The animation never changes collision or movement. */
export class SpriteAnimator {
  state:SpriteFrame='idle';
  private time=0;
  reset():void {this.state='idle';this.time=0;}
  update(pose:SpriteMotion,seconds:number):number {
    const next=spriteFrame(pose);
    if(next!==this.state){this.state=next;this.time=0;}
    else this.time+=Math.min(.1,Math.max(0,seconds));
    const clip=CLIPS[next];
    const rate=next==='run'?Math.max(.65,Math.min(1.8,Math.abs(pose.vx??8)/8)):1;
    return clip.first+(Math.floor(this.time*clip.fps*rate)%clip.count);
  }
}
export async function loadPlayerAtlas():Promise<THREE.Texture>{
  const texture=await new THREE.TextureLoader().loadAsync(atlasUrl);
  texture.colorSpace=THREE.SRGBColorSpace;texture.magFilter=texture.minFilter=THREE.NearestFilter;
  texture.generateMipmaps=false;texture.repeat.set(1/SPRITE_COUNT,1);
  return texture;
}
