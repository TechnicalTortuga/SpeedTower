import * as THREE from 'three';
import { BLOCK_SIZE } from '../shared/constants';
import type { PlayerState } from '../player/controller';
import { createDustAtlas, createDustMaterial } from '../lighting/dust';
import { towerPosition } from './level_view';

export const PARTICLE_COUNT=96;
export type MotionEffect='land'|'jump'|'wall'|'run';
type DustEffect=MotionEffect|'slide'|'wallSlide';

export function movementEffect(before:PlayerState,after:PlayerState):MotionEffect|null{
  if(!before.grounded&&after.grounded)return 'land';
  if(after.wallLock>before.wallLock&&after.vy>0)return 'wall';
  if(before.grounded&&!after.grounded&&after.vy>0)return 'jump';
  return null;
}

interface DustParticle{life:number;duration:number;velocity:THREE.Vector3}

/** All dust uses one bounded Points mesh, irrespective of the number of bursts. */
export class MotionParticles{
  private readonly positions=new Float32Array(PARTICLE_COUNT*3);
  private readonly colors=new Float32Array(PARTICLE_COUNT*3);
  private readonly sizes=new Float32Array(PARTICLE_COUNT);
  private readonly progress=new Float32Array(PARTICLE_COUNT);
  private readonly particles:DustParticle[]=Array.from({length:PARTICLE_COUNT},
    ()=>({life:0,duration:1,velocity:new THREE.Vector3()}));
  private readonly geometry=new THREE.BufferGeometry();
  private readonly atlas=createDustAtlas();
  private readonly material=createDustMaterial(this.atlas);
  private readonly points=new THREE.Points(this.geometry,this.material);
  private readonly viewport=new THREE.Vector2();
  private cursor=0;
  private trail=0;
  constructor(scene:THREE.Scene){
    this.geometry.setAttribute('position',new THREE.BufferAttribute(this.positions,3));
    this.geometry.setAttribute('color',new THREE.BufferAttribute(this.colors,3));
    this.geometry.setAttribute('aDustSize',new THREE.BufferAttribute(this.sizes,1));
    this.geometry.setAttribute('aDustProgress',new THREE.BufferAttribute(this.progress,1));
    for(const attribute of Object.values(this.geometry.attributes))if(attribute instanceof THREE.BufferAttribute)attribute.setUsage(THREE.DynamicDrawUsage);
    this.points.name='Pixel dust';
    this.points.frustumCulled=false;
    this.points.onBeforeRender=(renderer)=>{
      renderer.getDrawingBufferSize(this.viewport);
      this.material.uniforms.uViewportHeight!.value=this.viewport.y;
    };
    scene.add(this.points);this.clear();
  }
  tick(before:PlayerState,after:PlayerState,columns:number,dt:number):MotionEffect|null{
    const effect=movementEffect(before,after);
    this.trail+=dt;
    if(effect){
      this.burst(after,columns,effect);this.trail=0;
    }else if(after.wallSliding&&after.vy<0&&this.trail>.13){
      this.burst(after,columns,'wallSlide');this.trail=0;
    }else if(after.grounded&&Math.abs(after.vx)>3&&this.trail>(after.slidePose?.06:.095)){
      this.burst(after,columns,after.slidePose?'slide':'run');this.trail=0;
    }
    return effect;
  }
  private burst(p:PlayerState,columns:number,effect:DustEffect):void{
    const trail=effect==='run'||effect==='slide';
    const wall=effect==='wall'||effect==='wallSlide';
    const motion=Math.sign(p.vx)||p.facing;
    const contact=effect==='wall'?p.jumpedWallSide:p.wallSide;
    const anchor=p.x+(wall?contact*.28:trail?-motion*.24:0);
    const origin=towerPosition(anchor,p.y+(wall?.45:.09),columns,.58);
    const angle=p.x/columns*Math.PI*2;
    const tint=new THREE.Color(wall?0xe2cfa8:0xd6c5a5);
    const count=effect==='run'?2:effect==='slide'?3:effect==='wallSlide'?2:effect==='land'?9:6;
    for(let n=0;n<count;n++){
      const i=this.cursor++%PARTICLE_COUNT,particle=this.particles[i]!;
      const jitter=Math.random()-.5;
      let side=jitter*1.35;
      if(trail)side=-motion*(.4+Math.random()*.6)+jitter*.2;
      if(wall)side=-contact*(.35+Math.random()*.7);
      const up=trail?.38+Math.random()*.52:wall?.18+Math.random()*.55:.4+Math.random()*.95;
      particle.life=particle.duration=(trail?.24:.38)+Math.random()*.19;
      particle.velocity.set(-Math.sin(angle)*side*BLOCK_SIZE,up*BLOCK_SIZE,Math.cos(angle)*side*BLOCK_SIZE);
      this.positions.set([
        origin.x-Math.sin(angle)*jitter*10,origin.y+Math.random()*8,
        origin.z+Math.cos(angle)*jitter*10
      ],i*3);
      const shade=.83+Math.random()*.18;
      this.colors.set([tint.r*shade,tint.g*shade,tint.b*shade],i*3);
      this.sizes[i]=BLOCK_SIZE*(trail?.32+Math.random()*.145:.43+Math.random()*.15);
      this.progress[i]=0;
    }
  }
  /** A small, warm stone cloud at the exact collapsed cell, using the existing pool. */
  crumble(cx: number, cy: number, columns: number): void {
    const angle = (cx + .5) / columns * Math.PI * 2;
    for (let n = 0; n < 22; n++) {
      const i = this.cursor++ % PARTICLE_COUNT, particle = this.particles[i]!;
      const side = (Math.random() - .5) * 2.6;
      const outward = .15 + Math.random() * .5;
      const origin = towerPosition(cx + Math.random(), cy + Math.random(), columns, .45 + Math.random() * .3);
      particle.life = particle.duration = .45 + Math.random() * .3;
      particle.velocity.set(
        (-Math.sin(angle) * side + Math.cos(angle) * outward) * BLOCK_SIZE,
        (.1 + Math.random() * .6) * BLOCK_SIZE,
        (Math.cos(angle) * side + Math.sin(angle) * outward) * BLOCK_SIZE
      );
      this.positions.set(origin.toArray(), i * 3);
      const shade = .75 + Math.random() * .25;
      this.colors.set([.79 * shade, .54 * shade, .30 * shade], i * 3);
      this.sizes[i] = BLOCK_SIZE * (.23 + Math.random() * .2);
      this.progress[i] = 0;
    }
  }
  update(dt:number):void{
    dt=Math.min(.05,Math.max(0,dt));
    this.particles.forEach((p,i)=>{
      const j=i*3;
      p.life=Math.max(0,p.life-dt);
      this.progress[i]=1-p.life/p.duration;
      if(p.life<=0){this.positions[j+1]=-1e7;return;}
      p.velocity.y-=BLOCK_SIZE*1.65*dt;
      const drag=Math.pow(.87,dt*10);
      p.velocity.x*=drag;p.velocity.z*=drag;
      this.positions[j]!+=p.velocity.x*dt;
      this.positions[j+1]!+=p.velocity.y*dt;
      this.positions[j+2]!+=p.velocity.z*dt;
    });
    for(const attribute of Object.values(this.geometry.attributes))attribute.needsUpdate=true;
  }
  clear():void{
    for(const p of this.particles)p.life=0;
    this.trail=0;this.update(0);
  }
  dispose():void{
    this.points.removeFromParent();this.geometry.dispose();this.material.dispose();this.atlas.dispose();
  }
}
