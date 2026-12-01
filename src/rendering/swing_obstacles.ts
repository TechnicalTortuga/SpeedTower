import * as THREE from 'three';
import { BLOCK_SIZE } from '../shared/constants';
import { swingPose, type SwingHazard } from '../world/endless_sections';
import { towerPosition } from './level_view';

const UP=new THREE.Vector3(0,1,0);
/** Shared geometry for both real tower hazards and distant decorative pendulums. */
export class SwingAssets {
  private ballGeometry=new THREE.IcosahedronGeometry(.37*BLOCK_SIZE,1);
  private spikeGeometry=new THREE.ConeGeometry(.105*BLOCK_SIZE,.30*BLOCK_SIZE,5);
  private rodGeometry=new THREE.CylinderGeometry(.028*BLOCK_SIZE,.028*BLOCK_SIZE,1,5);
  private iron=new THREE.MeshStandardMaterial({color:0x2a2224,roughness:.67,metalness:.45});
  private tips=new THREE.MeshStandardMaterial({color:0xa9a3a0,roughness:.48,metalness:.3});
  private chain=new THREE.MeshStandardMaterial({color:0x5a4944,roughness:.9});
  createBall():THREE.Group {
    const ball=new THREE.Group();ball.add(new THREE.Mesh(this.ballGeometry,this.iron));
    const directions=[new THREE.Vector3(0,1,0),new THREE.Vector3(0,-1,0)];
    for(let i=0;i<8;i++){const a=i*Math.PI/4;directions.push(new THREE.Vector3(Math.cos(a),i%2?.36:-.36,Math.sin(a)).normalize());}
    for(const direction of directions){
      const spike=new THREE.Mesh(this.spikeGeometry,this.tips);
      spike.position.copy(direction).multiplyScalar(.43*BLOCK_SIZE);
      spike.quaternion.setFromUnitVectors(UP,direction);ball.add(spike);
    }
    return ball;
  }
  createRod():THREE.Mesh {return new THREE.Mesh(this.rodGeometry,this.chain);}
  placeRod(rod:THREE.Mesh,a:THREE.Vector3,b:THREE.Vector3):void {
    const d=new THREE.Vector3().subVectors(b,a);
    rod.position.copy(a).addScaledVector(d,.5);rod.scale.y=d.length();
    if(d.lengthSq()>0)rod.quaternion.setFromUnitVectors(UP,d.normalize());
  }
  dispose():void{for(const r of [this.ballGeometry,this.spikeGeometry,this.rodGeometry,this.iron,this.tips,this.chain])r.dispose();}
}

export class TowerSwings {
  readonly group=new THREE.Group();
  private readonly assets=new SwingAssets();
  private readonly entries:{hazard:SwingHazard;ball:THREE.Group;rod:THREE.Mesh;anchor:THREE.Vector3}[]=[];
  constructor(hazards:readonly SwingHazard[],private readonly columns:number){
    for(const hazard of hazards){
      const ball=this.assets.createBall(),rod=this.assets.createRod();
      const anchor=towerPosition(hazard.x,hazard.y,columns,0.02);
      this.group.add(ball,rod);this.entries.push({hazard,ball,rod,anchor});
    }
  }
  update(seconds:number):void{
    for(const e of this.entries){
      const pose=swingPose(e.hazard,seconds);
      towerPosition(pose.x,pose.y,this.columns,.02,e.ball.position);
      this.assets.placeRod(e.rod,e.anchor,e.ball.position);
    }
  }
  dispose():void{this.group.removeFromParent();this.group.clear();this.assets.dispose();}
}
