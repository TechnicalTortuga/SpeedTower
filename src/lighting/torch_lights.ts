import * as THREE from 'three';
import { BLOCK_SIZE } from '../shared/constants';
import { SHARED_TORCHES, TORCH_LIMIT, clearTorchLights } from './shaders';

export class TorchAssets {
  private readonly bracket=new THREE.BoxGeometry(.24*BLOCK_SIZE,.12*BLOCK_SIZE,.5*BLOCK_SIZE);
  private readonly handle=new THREE.CylinderGeometry(.055*BLOCK_SIZE,.075*BLOCK_SIZE,.44*BLOCK_SIZE,6);
  private readonly flame=new THREE.ConeGeometry(.15*BLOCK_SIZE,.42*BLOCK_SIZE,6);
  private readonly iron=new THREE.MeshStandardMaterial({color:0x382e29,roughness:.8});
  private readonly wood=new THREE.MeshStandardMaterial({color:0x79502c,roughness:1});
  private readonly fire=new THREE.MeshBasicMaterial({color:0xff8d26});
  private readonly core=new THREE.MeshBasicMaterial({color:0xffe08d});
  create():{group:THREE.Group,flame:THREE.Group,point:THREE.Object3D}{
    const group=new THREE.Group();group.name='Wall torch';
    const bracket=new THREE.Mesh(this.bracket,this.iron);bracket.position.set(0,0,-.27*BLOCK_SIZE);
    const handle=new THREE.Mesh(this.handle,this.wood);handle.position.set(0,.20*BLOCK_SIZE,-.035*BLOCK_SIZE);handle.rotation.x=.23;
    const flame=new THREE.Group();flame.position.set(0,.53*BLOCK_SIZE,.02*BLOCK_SIZE);
    const outer=new THREE.Mesh(this.flame,this.fire),inner=new THREE.Mesh(this.flame,this.core);
    inner.scale.set(.55,.7,.55);inner.position.y=-.065*BLOCK_SIZE;
    flame.add(outer,inner);
    const point=new THREE.Object3D();point.position.set(0,.53*BLOCK_SIZE,.38*BLOCK_SIZE);
    group.add(bracket,handle,flame,point);return {group,flame,point};
  }
  dispose():void{for(const r of [this.bracket,this.handle,this.flame,this.iron,this.wood,this.fire,this.core])r.dispose();}
}
interface Torch {flame:THREE.Group;point:THREE.Object3D;position:THREE.Vector3;phase:number}
/** Six nearest lights shade Three.js materials and the shared tower shader. No shadow maps. */
export class TorchField {
  private readonly torches:Torch[]=[];
  private readonly lights:THREE.PointLight[]=[];
  private readonly group=new THREE.Group();
  constructor(parent:THREE.Group){
    this.group.name='Pooled point lights';this.group.visible=false;parent.add(this.group);
    for(let i=0;i<TORCH_LIMIT;i++){
      const light=new THREE.PointLight(0xffaa62,0,1000,2);this.group.add(light);this.lights.push(light);
    }
  }
  add(torch:ReturnType<TorchAssets['create']>):void{
    this.torches.push({flame:torch.flame,point:torch.point,position:new THREE.Vector3(),phase:this.torches.length*2.71});
  }
  update(camera:THREE.Vector3,elapsed:number):void{
    this.group.visible=true;
    const nearby=this.torches.map(t=>{
      t.point.getWorldPosition(t.position);
      const flicker=1+.10*Math.sin(elapsed*13+t.phase)+.07*Math.sin(elapsed*21+t.phase);
      t.flame.scale.set(.96+flicker*.04,flicker,.96+flicker*.04);
      return {t,flicker,distance:t.position.distanceToSquared(camera)};
    }).sort((a,b)=>a.distance-b.distance).slice(0,TORCH_LIMIT);
    for(let i=0;i<TORCH_LIMIT;i++){
      const light=this.lights[i]!,selected=nearby[i];
      if(!selected){light.intensity=0;SHARED_TORCHES.uTorchStrengths.value[i]=0;continue;}
      light.position.copy(this.group.worldToLocal(selected.t.position.clone()));
      light.intensity=210000*selected.flicker;
      SHARED_TORCHES.uTorchPositions.value[i]!.copy(selected.t.position);
      SHARED_TORCHES.uTorchStrengths.value[i]=1.60*selected.flicker;
    }
  }
  deactivate():void{this.group.visible=false;for(const light of this.lights)light.intensity=0;}
  dispose():void{this.group.removeFromParent();this.group.clear();}
}
export {clearTorchLights};
