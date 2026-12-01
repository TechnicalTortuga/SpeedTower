import { BlockType } from './block_types';
import type { VoxelStage } from './stage';

/** Decorative wall torches, added only after the route passes reachability validation.
 * No voxel is changed and the gameplay PRNG is not consumed.
 */
export function placeTorches(stage:VoxelStage,seed:number):void{
  const start=stage.entities.find(e=>e.type===BlockType.PORTAL_START);
  const eligible=(x:number,y:number):boolean=>stage.getVoxel(x,y,1)===BlockType.AIR &&
    stage.getVoxel(x,y+1,1)===BlockType.AIR &&
    !stage.entities.some(e=>e.y===y&&e.x===stage.wrapX(x));
  for(let y=2;y<stage.height-4;y+=7){
    const offset=y===2?(start?.x??0)+2:((Math.imul(seed^y,2654435761)>>>0)%stage.width);
    for(let sector=0;sector<3;sector++){
      const target=offset+Math.floor(sector*stage.width/3);
      for(let distance=0;distance<Math.ceil(stage.width/6);distance++){
        const x=target+(distance%2?-(distance+1)/2:distance/2);
        if(eligible(x,y)){stage.addEntity(BlockType.TORCH,x,y,1);break;}
      }
    }
  }
}
