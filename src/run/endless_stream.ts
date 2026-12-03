import type * as THREE from 'three';
import { EndlessWorld } from '../player/endless_world';
import { LevelView, type LevelAssets } from '../rendering/level_view';
import { TowerSwings } from '../rendering/swing_obstacles';
import { BLOCK_SIZE } from '../shared/constants';
import { endlessSection, swingHits, type SwingHazard } from '../world/endless_sections';
import type { Level, LevelLoader } from './level_loader';
import type { EndlessTheme } from './modes';
import { nextSeed } from './seeds';

interface Section {index:number;level:Level;view:LevelView;exitX:number;hazards:SwingHazard[];swings:TowerSwings|null}

/** Stream a single tower in immutable vertically adjacent sections. Never replace the player,
 * teleport at a seam, or reset inventory/time. Retain two sections below and ahead. */
export class EndlessStream {
  readonly world:EndlessWorld;
  readonly first:Section;
  private readonly sections=new Map<number,Section>();
  private pending=false;
  private preparing:Section|null=null;
  private disposed=false;
  private highSection=0;
  constructor(first:Level,private readonly theme:EndlessTheme,private readonly loader:LevelLoader,
              private readonly assets:LevelAssets,private readonly scene:THREE.Scene,
              private readonly onError:(error:unknown)=>void){
    this.first=this.create(first,0,null);
    this.first.view.finish();
    this.world=new EndlessWorld(this.first.level.stage,this.first.level.seed);
    this.install(this.first);
    this.requestNext();
  }
  get height():number{return this.first.level.stage.height;}
  get indices():number[]{return [...this.sections.keys()];}
  get lowest():number{return Math.min(...this.sections.keys())*this.height;}
  get ceiling():number{return (Math.max(...this.sections.keys())+1)*this.height;}
  get preparingView():LevelView|null{return this.preparing?.view??null;}
  private create(raw:Level,index:number,entry:number|null):Section {
    const data=endlessSection(raw.stage,raw.seed,entry,this.theme);
    const level={...raw,stage:data.stage};
    const view=new LevelView(data.stage,this.assets);
    view.group.position.y=index*data.stage.height*BLOCK_SIZE;
    const swings=data.hazards.length?new TowerSwings(data.hazards,data.stage.width):null;
    if(swings)view.group.add(swings.group);
    return {index,level,view,exitX:data.exitX,hazards:data.hazards,swings};
  }
  private install(section:Section):void{
    this.sections.set(section.index,section);
    this.world.add(section.index,section.level.stage,section.level.seed);
    this.scene.add(section.view.group);
  }
  private requestNext():void {
    if(this.pending||this.preparing||this.disposed)return;
    const index=Math.max(...this.sections.keys()),last=this.sections.get(index)!;
    if(index>=this.highSection+2)return;
    this.pending=true;
    this.loader.load(nextSeed(last.level.seed)).then(raw=>{
      if(this.disposed)return;
      this.pending=false;
      try{this.preparing=this.create(raw,index+1,last.exitX);}catch(error){this.onError(error);}
    },error=>{if(!this.disposed){this.pending=false;this.onError(error);}});
  }
  update(peak:number):void {
    if(this.disposed)return;
    this.highSection=Math.max(this.highSection,Math.floor(peak/this.height));
    if(this.preparing){
      if(!this.preparing.view.ready)this.preparing.view.buildStep();
      if(this.preparing.view.ready){this.install(this.preparing);this.preparing=null;}
    }
    const keep=Math.max(0,this.highSection-2);
    for(const [index,section] of this.sections)if(index<keep){
      section.swings?.dispose();section.view.dispose();this.sections.delete(index);
    }
    this.world.evictBefore(keep);
    this.requestNext();
  }
  mustWait(y:number):boolean{return y>=this.ceiling-4;}
  hit(x:number,y:number,seconds:number):boolean{
    const index=Math.floor(y/this.height);
    for(const i of [index-1,index,index+1]){
      const section=this.sections.get(i);
      if(section?.hazards.some(h=>swingHits(h,seconds,x,y-i*this.height,section.level.stage.width)))return true;
    }
    return false;
  }
  viewAt(y:number):LevelView{return this.sections.get(Math.floor(y/this.height))?.view??this.first.view;}
  draw(camera:THREE.Vector3,seconds:number,y:number):void {
    const closest=Math.floor(y/this.height);
    for(const [index,section] of this.sections){
      const offset=index*this.height*section.level.stage.width;
      section.view.sync(key=>this.world.isRemoved(key+offset),key=>this.world.crumbleProgress(key+offset));
      section.swings?.update(seconds);
      if(index!==closest)section.view.deactivateTorchLights();
    }
    this.sections.get(closest)?.view.updateTorchLights(camera,seconds);
  }
  dispose():void{
    this.disposed=true;
    this.preparing?.swings?.dispose();this.preparing?.view.dispose();this.preparing=null;
    for(const section of this.sections.values()){section.swings?.dispose();section.view.dispose();}
    this.sections.clear();
  }
}
