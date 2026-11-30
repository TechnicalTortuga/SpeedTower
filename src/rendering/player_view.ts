import * as THREE from 'three';
import { PLAYER_HEIGHT, PLAYER_WIDTH } from '../player/tuning';
import { BLOCK_SIZE } from '../shared/constants';
import { towerFacing, towerPosition } from './level_view';

export interface PlayerPose {
  x: number; y: number; facing: -1 | 1;
  shield: boolean; speedBoost: boolean; jumpBoost: boolean;
  grounded?: boolean; climbing?: boolean; vx?: number; vy?: number; wallSide?: number;
}
export const SPRITE_FRAMES = ['idle','run','rise','fall','climb','wall'] as const;
export type SpriteFrame = typeof SPRITE_FRAMES[number];
export function spriteFrame(p: PlayerPose): SpriteFrame {
  if (p.climbing) return 'climb';
  if (p.grounded) return Math.abs(p.vx ?? 0) > .2 ? 'run' : 'idle';
  if (p.grounded === undefined) return 'idle';
  if (p.wallSide && (p.vy ?? 0) <= 0) return 'wall';
  return (p.vy ?? 0) > 0 ? 'rise' : 'fall';
}
/** Temporary geometric pixel marker. Replace texture with Alex's horizontal atlas. */
function placeholderAtlas(): THREE.DataTexture {
  const cell = 24, width = cell * SPRITE_FRAMES.length, height = 32;
  const data = new Uint8Array(width * height * 4);
  const rect = (f:number,x:number,y:number,w:number,h:number,color:number[])=>{
    for(let iy=y;iy<y+h;iy++) for(let ix=x;ix<x+w;ix++) data.set([...color,255],((iy*width)+f*cell+ix)*4);
  };
  for(let f=0;f<SPRITE_FRAMES.length;f++){
    const outline=[22,30,42], body=[116,180,196], face=[240,220,166];
    rect(f,6,10,12,18,outline); rect(f,8,12,8,14,body);
    rect(f,8,23,9,6,outline); rect(f,12,25,4,2,face);
    rect(f,6,0,5,f===1?12:10,outline); rect(f,13,f===1?3:0,5,10,outline);
    rect(f,7,1,4,3,body); rect(f,14,f===1?4:1,4,3,body);
    if(f===4||f===5) rect(f,17,17,4,5,face);
    if(f===2) rect(f,6,9,4,4,face);
  }
  const tex=new THREE.DataTexture(data,width,height);
  tex.colorSpace=THREE.SRGBColorSpace; tex.magFilter=tex.minFilter=THREE.NearestFilter;
  tex.generateMipmaps=false; tex.repeat.set(1/SPRITE_FRAMES.length,1); tex.needsUpdate=true;
  return tex;
}
export class PlayerView {
  readonly group = new THREE.Group();
  private readonly atlas = placeholderAtlas();
  private readonly geometry = new THREE.PlaneGeometry(PLAYER_WIDTH * BLOCK_SIZE * 1.65, PLAYER_HEIGHT * BLOCK_SIZE);
  private readonly material: THREE.MeshBasicMaterial;
  private readonly avatar: THREE.Mesh;
  private readonly shieldGeometry = new THREE.SphereGeometry(1.05 * BLOCK_SIZE,20,14);
  private readonly shieldMaterial = new THREE.MeshBasicMaterial({color:0x6fd8ff,transparent:true,opacity:.28,depthWrite:false});
  private readonly shield = new THREE.Mesh(this.shieldGeometry,this.shieldMaterial);
  constructor(private readonly isGhost=false) {
    this.group.name=isGhost?'Ghost':'Player';
    this.material=new THREE.MeshBasicMaterial({map:this.atlas, transparent:true, alphaTest:.15, opacity:isGhost?.35:1, depthWrite:!isGhost, side:THREE.DoubleSide});
    this.avatar=new THREE.Mesh(this.geometry,this.material);
    this.avatar.position.y=PLAYER_HEIGHT*BLOCK_SIZE/2;
    this.shield.position.y=this.avatar.position.y;
    this.group.add(this.avatar,this.shield);
  }
  update(pose:PlayerPose,columns:number):void {
    towerPosition(pose.x,pose.y,columns,this.isGhost?.2:.36,this.group.position);
    this.group.rotation.y=towerFacing(pose.x,columns);
    this.avatar.scale.x=-pose.facing;
    this.atlas.offset.x=SPRITE_FRAMES.indexOf(spriteFrame(pose))/SPRITE_FRAMES.length;
    this.shield.visible=pose.shield;
    this.material.color.setHex(this.isGhost?0xc9d9ff:pose.speedBoost?0xffc084:pose.jumpBoost?0xefcaff:0xffffff);
  }
  dispose():void { this.group.removeFromParent(); this.atlas.dispose(); this.geometry.dispose(); this.material.dispose(); this.shieldGeometry.dispose(); this.shieldMaterial.dispose(); }
}
