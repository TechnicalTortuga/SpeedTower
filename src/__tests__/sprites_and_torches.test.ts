import * as THREE from 'three';
import { describe,expect,it,vi } from 'vitest';
import { SpriteAnimator, spriteFrame, CLIPS } from '../rendering/sprite_animation';
import { placeTorches } from '../world/torches';
import { VoxelStage } from '../world/stage';
import { BlockType, isSolidBlock, isInteractiveBlock } from '../world/block_types';
import { TorchAssets, TorchField } from '../lighting/torch_lights';
import { SHARED_TORCHES,TORCH_LIMIT,clearTorchLights } from '../lighting/shaders';

describe('sprite animations',()=>{
  it('selects movement poses without changing player state',()=>{
    expect(spriteFrame({grounded:true})).toBe('idle');
    expect(spriteFrame({grounded:true,vx:8})).toBe('run');
    expect(spriteFrame({grounded:false,vy:8})).toBe('rise');
    expect(spriteFrame({grounded:false,vy:.1})).toBe('apex');
    expect(spriteFrame({grounded:false,vy:-9})).toBe('fall');
    expect(spriteFrame({grounded:true,vx:8,slidePose:true})).toBe('slide');
    expect(spriteFrame({grounded:false,vy:-3,wallSide:1,wallSliding:true})).toBe('wall');
    expect(spriteFrame({grounded:false,vy:-3,wallSide:1,wallSliding:false})).toBe('fall');
  });
  it('loops clips at their own cadence and resets upon transition',()=>{
    const animator=new SpriteAnimator();
    expect(animator.update({grounded:true},0)).toBe(0);
    for(let i=0;i<4;i++)animator.update({grounded:true},.1);
    expect(animator.update({grounded:true},0)).toBe(2);
    expect(animator.update({grounded:true,vx:8},.1)).toBe(CLIPS.run.first);
    expect(animator.update({grounded:true,vx:8},.1)).toBe(CLIPS.run.first+1);
    expect(animator.update({grounded:false,vy:8},.1)).toBe(CLIPS.rise.first);
  });
});
describe('generated torch decoration',()=>{
  it('is deterministic, only occupies empty cells, and leaves solid voxels untouched',()=>{
    const make=()=>{const s=new VoxelStage(0,50,72,4);s.addEntity(BlockType.PORTAL_START,10,1,1);s.setVoxel(12,2,1,BlockType.SOLID);return s;};
    const a=make(),b=make(),before=a.voxels.slice();
    placeTorches(a,13327);placeTorches(b,13327);
    const torches=a.entities.filter(e=>e.type===BlockType.TORCH);
    expect(torches.length).toBeGreaterThan(5);
    expect(a.entities).toEqual(b.entities);expect(a.voxels).toEqual(before);
    expect(new Set(torches.map(e=>e.x+':'+e.y)).size).toBe(torches.length);
    for(const e of torches)expect(a.getVoxel(e.x,e.y,e.z)).toBe(BlockType.AIR);
    expect(isSolidBlock(BlockType.TORCH)).toBe(false);expect(isInteractiveBlock(BlockType.TORCH)).toBe(false);
  });
  it('pools a bounded set of point lights, shares uniforms and releases assets',()=>{
    clearTorchLights();
    const root=new THREE.Group(),assets=new TorchAssets(),field=new TorchField(root);
    for(let i=0;i<TORCH_LIMIT+3;i++){const torch=assets.create();torch.group.position.set(i*250,0,0);root.add(torch.group);field.add(torch);}
    field.update(new THREE.Vector3(0,0,0),0);
    expect(SHARED_TORCHES.uTorchStrengths.value.every(v=>v>0)).toBe(true);
    expect(SHARED_TORCHES.uTorchPositions.value.length).toBe(TORCH_LIMIT);
    const clear=vi.spyOn(root,'remove');field.dispose();expect(clear).toHaveBeenCalled();
    assets.dispose();clearTorchLights();expect(SHARED_TORCHES.uTorchStrengths.value.every(v=>v===0)).toBe(true);
  });
});
