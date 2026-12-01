import { LevelWorld } from './collision';
import { BlockType } from '../world/block_types';
import type { VoxelStage } from '../world/stage';

/** One absolute collision coordinate system, made of bounded resident sections. */
export class EndlessWorld extends LevelWorld {
  private readonly chunks=new Map<number,{stage:VoxelStage;seed:number}>();
  constructor(stage:VoxelStage,seed:number){super(stage);this.add(0,stage,seed);}
  add(index:number,stage:VoxelStage,seed:number):void {
    if(stage.height!==this.stage.height || stage.width!==this.stage.width)throw new Error('Mismatched endless section dimensions');
    this.chunks.set(index,{stage,seed});
  }
  evictBefore(index:number):void {
    for(const key of this.chunks.keys())if(key<index)this.chunks.delete(key);
    this.forgetBelow(index*this.stage.height);
  }
  override blockAt(cx:number,cy:number):BlockType {
    if(cy<0)return BlockType.SOLID;
    if(this.isRemoved(this.key(cx,cy)))return BlockType.AIR;
    const index=Math.floor(cy/this.stage.height);
    return this.chunks.get(index)?.stage.getVoxel(cx,cy-index*this.stage.height,1)??BlockType.AIR;
  }
  lootLocation(y:number):{seed:number;y:number}{
    const index=Math.floor(y/this.stage.height);
    return {seed:this.chunks.get(index)?.seed??0,y:y-index*this.stage.height};
  }
}
