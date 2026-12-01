import * as THREE from 'three';
import { PLAYER_HEIGHT } from '../player/tuning';
import { BLOCK_SIZE } from '../shared/constants';
import { towerFacing, towerPosition } from './level_view';
import { SpriteAnimator, SPRITE_COUNT, type SpriteMotion } from './sprite_animation';
export { spriteFrame } from './sprite_animation';

export interface PlayerPose extends SpriteMotion{
  x:number;y:number;facing:-1|1;shield:boolean;speedBoost:boolean;jumpBoost:boolean;
}
/** The fallback texture is used only by headless unit tests without browser image loading. */
function testAtlas():THREE.DataTexture {
  const data=new Uint8Array(SPRITE_COUNT*4);
  for(let i=0;i<SPRITE_COUNT;i++)data.set([115,184,190,255],i*4);
  const tex=new THREE.DataTexture(data,SPRITE_COUNT,1);
  tex.repeat.set(1/SPRITE_COUNT,1);tex.needsUpdate=true;return tex;
}
/** Feet-anchored planar sprite aligned to the same cylindrical transform as blocks/objects. */
export class PlayerView{
  readonly group=new THREE.Group();
  readonly animator=new SpriteAnimator();
  private readonly atlas:THREE.Texture;
  private readonly geometry=new THREE.PlaneGeometry(PLAYER_HEIGHT*BLOCK_SIZE/0.86,PLAYER_HEIGHT*BLOCK_SIZE/0.86);
  private readonly material:THREE.MeshBasicMaterial;
  private readonly avatar:THREE.Mesh;
  private readonly shieldGeometry=new THREE.SphereGeometry(1.05*BLOCK_SIZE,20,14);
  private readonly shieldMaterial=new THREE.MeshBasicMaterial({color:0x6fd8ff,transparent:true,opacity:.28,depthWrite:false});
  private readonly shield=new THREE.Mesh(this.shieldGeometry,this.shieldMaterial);
  constructor(private readonly isGhost=false,atlas?:THREE.Texture){
    this.group.name=isGhost?'Ghost':'Player';
    this.atlas=atlas?atlas.clone():testAtlas();
    if(atlas)this.atlas.needsUpdate=true;
    this.material=new THREE.MeshBasicMaterial({map:this.atlas,transparent:true,alphaTest:.15,opacity:isGhost?.35:1,depthWrite:!isGhost,side:THREE.DoubleSide});
    this.avatar=new THREE.Mesh(this.geometry,this.material);
    this.avatar.position.y=PLAYER_HEIGHT*BLOCK_SIZE/.86/2;
    this.shield.position.y=PLAYER_HEIGHT*BLOCK_SIZE/2;
    this.group.add(this.avatar,this.shield);
  }
  reset():void{this.animator.reset();}
  update(pose:PlayerPose,columns:number,seconds=0):void{
    towerPosition(pose.x,pose.y,columns,this.isGhost?.2:.36,this.group.position);
    this.group.rotation.y=towerFacing(pose.x,columns);
    const frame=this.animator.update(pose,seconds);
    this.avatar.scale.x=this.animator.state==='wall'&&pose.wallSide?pose.wallSide:-pose.facing;
    this.atlas.offset.x=frame/SPRITE_COUNT;
    this.shield.visible=pose.shield;
    this.material.color.setHex(this.isGhost?0xc9d9ff:pose.speedBoost?0xffc084:pose.jumpBoost?0xefcaff:0xffffff);
  }
  dispose():void{this.group.removeFromParent();this.atlas.dispose();this.geometry.dispose();this.material.dispose();this.shieldGeometry.dispose();this.shieldMaterial.dispose();}
}
