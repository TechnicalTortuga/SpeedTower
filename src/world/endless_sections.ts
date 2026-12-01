import { BlockType, isSolidBlock } from './block_types';
import { movesToExit } from './reachability';
import { PRNG } from './prng';
import { VoxelStage } from './stage';
import { PLAYER_HEIGHT, PLAYER_WIDTH } from '../player/tuning';
import type { EndlessTheme } from '../run/modes';

export interface SwingHazard { x:number; y:number; length:number; amplitude:number; phase:number; speed:number; radius:number }
export interface EndlessSectionData { stage:VoxelStage; exitX:number; hazards:SwingHazard[] }
const TAU=Math.PI*2;

/** Anchor on a solid ledge with a clear swinging corridor; never occupy a voxel. */
function placeSwings(stage:VoxelStage,seed:number):SwingHazard[] {
  const random=new PRNG(seed^0x1a7a);
  const result:SwingHazard[]=[];
  for(let band=4;band<stage.height-6;band+=12){
    const y0=Math.min(stage.height-5,band+7);
    const start=random.nextInt(0,stage.width-1);
    for(let k=0;k<stage.width;k++){
      const x=stage.wrapX(start+k);
      for(let y=y0;y>=band;y--){
        if(!isSolidBlock(stage.getVoxel(x,y,1)))continue;
        let clear=true;
        for(let dx=-2;dx<=2;dx++)for(let dy=1;dy<=4;dy++){
          if(stage.getVoxel(x+dx,y-dy,1)!==BlockType.AIR)clear=false;
        }
        if(!clear)continue;
        result.push({x:x+.5,y,length:2.5,amplitude:.64,phase:random.nextInt(0,628)/100,speed:1.9+random.nextInt(0,55)/100,radius:.50});
        break;
      }
      if(result.length && result.at(-1)!.y>=band && result.at(-1)!.y<=y0)break;
    }
  }
  return result;
}

/** Original validated route is retained. The old exit becomes a climbable connector, not a portal.
 * Each later base is one-way; a continuous ladder joins it to the previous summit.
 */
export function endlessSection(source:VoxelStage,seed:number,entryX:number|null,theme:EndlessTheme):EndlessSectionData {
  const start=source.entities.find(e=>e.type===BlockType.PORTAL_START);
  const exit=source.entities.find(e=>e.type===BlockType.PORTAL_EXIT);
  if(!start||!exit)throw new Error('Endless section requires a validated start and summit.');
  const stage=new VoxelStage(source.stageY,source.width,source.height,source.depth);
  stage.voxels.set(source.voxels);stage.entities.push(...source.entities);
  stage.setVoxel(start.x,start.y,1,BlockType.AIR);
  stage.setVoxel(exit.x,exit.y,1,BlockType.VINES);
  for(let y=exit.y;y<stage.height;y++){
    for(let dx=-1;dx<=1;dx++)stage.setVoxel(exit.x+dx,y,1,dx===0?BlockType.VINES:BlockType.AIR);
  }
  if(entryX!==null){
    for(let x=0;x<stage.width;x++)stage.setVoxel(x,0,1,BlockType.ONE_WAY_PLATFORM);
    for(let y=0;y<=2;y++)stage.setVoxel(entryX,y,1,BlockType.VINES);
  }
  // Remove markers that might have been cleared by the connector, while retaining route metadata.
  for(let i=stage.entities.length-1;i>=0;i--){
    const e=stage.entities[i]!;
    if(e.type===BlockType.CHEST && stage.getVoxel(e.x,e.y,e.z)!==BlockType.CHEST)stage.entities.splice(i,1);
  }
  if(theme==='lava' && entryX===null){
    // Leave a generous staging area around spawn. Only retain spikes if the baseline route stays viable.
    for(const d of [10,20,30]){
      const x=stage.wrapX(start.x+d);
      if(stage.getVoxel(x,1,1)!==BlockType.AIR)continue;
      stage.setVoxel(x,1,1,BlockType.HAZARD_SPIKE);
      if(movesToExit(stage)===null)stage.setVoxel(x,1,1,BlockType.AIR);
    }
  }
  return {stage,exitX:exit.x,hazards:theme==='lava'?placeSwings(stage,seed):[]};
}

export function swingPose(swing:SwingHazard,seconds:number):{x:number;y:number} {
  const angle=Math.sin(seconds*swing.speed+swing.phase)*swing.amplitude;
  return {x:swing.x+Math.sin(angle)*swing.length,y:swing.y-Math.cos(angle)*swing.length};
}
export function swingHits(swing:SwingHazard,seconds:number,x:number,y:number,width:number):boolean {
  const pose=swingPose(swing,seconds);
  const dx=((pose.x-x+width/2)%width+width)%width-width/2;
  const cx=Math.max(0,Math.abs(dx)-PLAYER_WIDTH/2),cy=Math.max(0,y-pose.y,pose.y-(y+PLAYER_HEIGHT));
  return cx*cx+cy*cy<swing.radius*swing.radius;
}
/** Used by background decoration so its movements cannot affect gameplay. */
export function backgroundSwingPhase(index:number):number{return (index*.61803398875%1)*TAU;}
