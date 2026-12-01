import * as THREE from 'three';
import { Landscape } from '../lighting/landscape';
import { HeightSky } from '../lighting/sky';
import { pixelTile } from '../lighting/pixel_materials';
import { BLOCK_SIZE } from '../shared/constants';
import { sampleTitleCycle } from '../lighting/day_night';

/** A deliberately composed independent title stage. It never loads or updates a gameplay session. */
export class TitleScene {
  readonly scene=new THREE.Scene();
  readonly camera=new THREE.PerspectiveCamera(46,1,10,105000);
  private readonly sky: HeightSky;
  private readonly landscape: Landscape;
  private readonly tower=new THREE.Group();
  private readonly geometry: THREE.BufferGeometry[]=[];
  private readonly stone=pixelTile('stone');
  private readonly materials: THREE.Material[]=[];
  private readonly hemi=new THREE.HemisphereLight(0x9ac3bb,0x302c23,1.0);
  private readonly sun=new THREE.DirectionalLight(0xffdfad,2.1);
  private readonly moon=new THREE.DirectionalLight(0x9cbcff,0);
  private readonly fog=new THREE.FogExp2(0x9a9d99,.000018);
  private readonly beaconLight=new THREE.PointLight(0xa0e4ff,0,7000,2);
  constructor(coreRadius: number, coreHeight: number) {
    this.scene.name='Title landscape';
    this.scene.background=new THREE.Color(0x202e31);
    this.scene.add(this.hemi,this.sun,this.sun.target,this.moon,this.moon.target,this.beaconLight);
    this.moon.castShadow=false;
    this.scene.fog=this.fog;
    this.sun.castShadow=true;
    const shadow=this.sun.shadow;
    shadow.mapSize.set(2048,2048);
    shadow.camera.left=-24000;shadow.camera.right=24000;shadow.camera.bottom=-24000;shadow.camera.top=24000;
    shadow.camera.near=100;shadow.camera.far=95000;shadow.camera.updateProjectionMatrix();
    shadow.normalBias=20;shadow.bias=-.00018;shadow.radius=2;
    this.sun.target.position.set(0,coreHeight*.34,0);
    this.moon.target.position.copy(this.sun.target.position);
    this.landscape=new Landscape(this.scene,coreRadius,true);
    this.sky=new HeightSky(this.scene);
    this.stone.repeat.set(15,7);
    const wall=new THREE.MeshStandardMaterial({map:this.stone,color:0xe0d0b7,roughness:1});
    const trim=new THREE.MeshStandardMaterial({map:this.stone,color:0x9f937a,roughness:1});
    const inset=new THREE.MeshBasicMaterial({color:0x202b2b});
    const beacon=new THREE.MeshBasicMaterial({color:0xb0efcb});
    this.materials.push(wall,trim,inset,beacon);
    this.scene.add(this.tower);
    const cylinder=(top:number,bottom:number,h:number,y:number,material:THREE.Material,segments=32)=>{
      const geometry=new THREE.CylinderGeometry(top,bottom,h,segments);
      this.geometry.push(geometry);const mesh=new THREE.Mesh(geometry,material);
      mesh.position.y=y;this.tower.add(mesh);return mesh;
    };
    cylinder(coreRadius*1.28,coreRadius*1.38,315,135,trim);
    cylinder(coreRadius*1.12,coreRadius*1.3,350,455,wall);
    const tiers=6, h=(coreHeight-700)/tiers;
    for(let i=0;i<tiers;i++){
      const r=coreRadius*(1.05-i*.042),base=640+i*h;
      cylinder(r*.97,r,h,base+h/2,wall);
      cylinder(r*1.095,r*1.02,230,base+h-50,trim);
      cylinder(r*1.05,r*1.085,120,base+40,trim);
      // Slit windows and a few projecting ledges evoke the playable tower without creating gameplay geometry.
      const windowGeo=new THREE.BoxGeometry(.36*BLOCK_SIZE,2.6*BLOCK_SIZE,.12*BLOCK_SIZE);
      this.geometry.push(windowGeo);
      for(let j=0;j<10;j++){
        const angle=j*Math.PI*2/10+i*.24;
        const mesh=new THREE.Mesh(windowGeo,inset);
        const wr=r*.985+12;
        mesh.position.set(Math.sin(angle)*wr,base+h*.48,Math.cos(angle)*wr);
        mesh.rotation.y=angle;this.tower.add(mesh);
      }
      const ledge=new THREE.BoxGeometry(2.5*BLOCK_SIZE,.34*BLOCK_SIZE,.97*BLOCK_SIZE);
      this.geometry.push(ledge);
      for(let j=0;j<4;j++){
        const angle=j*Math.PI/2+i*.61;
        const mesh=new THREE.Mesh(ledge,trim);
        mesh.position.set(Math.sin(angle)*(r+65),base+h*(j%2?.24:.67),Math.cos(angle)*(r+65));
        mesh.rotation.y=angle;this.tower.add(mesh);
      }
    }
    const top=640+tiers*h, radius=coreRadius*.85;
    cylinder(radius*1.13,radius,250,top+130,trim);
    const merlon=new THREE.BoxGeometry(.72*BLOCK_SIZE,1.55*BLOCK_SIZE,.86*BLOCK_SIZE);this.geometry.push(merlon);
    for(let i=0;i<20;i++){
      const a=i*Math.PI/10;
      const mesh=new THREE.Mesh(merlon,wall);mesh.position.set(Math.sin(a)*radius,top+390,Math.cos(a)*radius);
      mesh.rotation.y=a;this.tower.add(mesh);
    }
    cylinder(.14*radius,.19*radius,450,top+320,beacon,12);
    this.beaconLight.position.set(0,top+410,0);
    this.tower.traverse(o=>{
      if(o instanceof THREE.Mesh){o.castShadow=o.material!==inset&&o.material!==beacon;o.receiveShadow=true;}
    });
  }
  update(elapsed:number):void {
    const narrow=this.camera.aspect<1.1;
    const distance=narrow?21600:20800;
    const drift=Math.sin(elapsed*.16)*.035;
    this.camera.position.set((narrow?3500:5300)+Math.sin(drift)*distance,3700,distance);
    this.camera.lookAt(narrow?-1400:-4700,6800,0);
    const cycle=sampleTitleCycle(elapsed);
    this.sun.color.copy(cycle.key);this.sun.intensity=cycle.sunStrength;
    this.sun.position.copy(this.sun.target.position).addScaledVector(cycle.sunDirection,43000);
    // Fade the shadow itself, including the landscape shader, as the sun sets.
    this.sun.shadow.intensity=cycle.sunShadowStrength;
    this.moon.color.copy(cycle.moonColor);this.moon.intensity=cycle.moonStrength;
    this.moon.position.copy(this.moon.target.position).addScaledVector(cycle.moonDirection,43000);
    this.hemi.color.copy(cycle.ambient);this.hemi.intensity=THREE.MathUtils.lerp(1.07,.29,cycle.night);
    this.hemi.groundColor.copy(cycle.ground).multiplyScalar(.34);
    this.fog.color.copy(cycle.haze);this.fog.density=THREE.MathUtils.lerp(.000014,.000025,cycle.night);
    this.beaconLight.intensity=cycle.night*6100000;
    this.landscape.update(20,0,elapsed,true,cycle);
    this.sky.setTitleCycle(cycle);this.sky.update(this.camera,8);
  }
  dispose():void {
    this.sun.shadow.dispose();this.landscape.dispose();this.sky.dispose();this.stone.dispose();
    for(const g of this.geometry)g.dispose();
    for(const m of this.materials)m.dispose();
    this.tower.removeFromParent();this.tower.clear();
  }
}
