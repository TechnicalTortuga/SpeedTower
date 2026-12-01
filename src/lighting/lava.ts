import * as THREE from 'three';
import { BLOCK_SIZE } from '../shared/constants';
import { pixelTile } from './pixel_materials';
import { SwingAssets } from '../rendering/swing_obstacles';

const RADIUS=9400, TAU=Math.PI*2, BUBBLES=52;
const hash=(n:number):number=>{const x=Math.sin(n*12.9898+78.233)*43758.5453;return x-Math.floor(x);};

/** Two sliding, distorted color/emissive texture pairs. Both maps share UVs so hot regions align.
 * World-space coordinates keep the flow coherent as the pool rises. */
export function createLavaMaterial():THREE.ShaderMaterial {
  const tile=pixelTile('lava'),emissive=pixelTile('lava-emissive');
  const material=new THREE.ShaderMaterial({
    uniforms:{uLava:{value:tile},uLavaEmissive:{value:emissive},uTime:{value:0}},
    vertexShader:`varying vec3 vWorld; void main(){vec4 world=modelMatrix*vec4(position,1.);vWorld=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader:`uniform sampler2D uLava;uniform sampler2D uLavaEmissive;uniform float uTime;varying vec3 vWorld;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      void main(){
        vec2 p=vWorld.xz/1500.;
        vec2 flow=vec2(sin(p.y*2.1+uTime*.40),cos(p.x*1.7-uTime*.34))*.105;
        vec2 uvA=p+flow+vec2(uTime*.033,-uTime*.019);
        vec2 uvB=p*.71-flow*.55+vec2(-uTime*.023,uTime*.016);
        float blend=.18+.07*sin(p.x*2.4+p.y*1.6+uTime*.6);
        vec3 base=mix(texture2D(uLava,uvA).rgb,texture2D(uLava,uvB).rgb,blend);
        vec3 emission=mix(texture2D(uLavaEmissive,uvA).rgb,texture2D(uLavaEmissive,uvB).rgb,blend);
        float heatDrift=.95+.15*sin(uTime*1.2+p.x*1.8+p.y*1.45);
        // Keep the original color pattern visible; only the matching hot channels emit.
        vec3 col=base*.83+emission*heatDrift*1.22;
        col=col/(vec3(1.)+col*.23);
        float grit=hash(floor(vWorld.xz/15.));col*=.97+.06*grit;
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  material.addEventListener('dispose',()=>{tile.dispose();emissive.dispose();});return material;
}

interface WallSection {group:THREE.Group; pendulums:{pivot:THREE.Vector3; tangent:THREE.Vector3; ball:THREE.Group; rod:THREE.Mesh; phase:number; length:number}[]}

/** Pure scenery behind gameplay plus a lava surface driven by the run's authoritative height. */
export class LavaEnvironment {
  readonly group=new THREE.Group();
  private readonly lavaGeometry=new THREE.CircleGeometry(RADIUS,80);
  private readonly lavaMaterial=createLavaMaterial();
  private readonly pool=new THREE.Mesh(this.lavaGeometry,this.lavaMaterial);
  private readonly wallMap=pixelTile('stone');
  private readonly wallMaterial:THREE.MeshBasicMaterial;
  private readonly wallGeometry:THREE.CylinderGeometry;
  private readonly bandGeometry:THREE.TorusGeometry;
  private readonly bandMaterial=new THREE.MeshBasicMaterial({color:0x3b2020});
  private readonly walls=new Map<number,WallSection>();
  private readonly swingAssets=new SwingAssets();
  private readonly bubblesGeometry=new THREE.IcosahedronGeometry(1,1);
  private readonly bubbleMaterial=new THREE.MeshStandardMaterial({color:0xff851e,emissive:0xd74408,emissiveIntensity:.7,roughness:.6});
  private readonly dropletMaterial=new THREE.MeshBasicMaterial({color:0xffc354});
  private readonly bubbles=new THREE.InstancedMesh(this.bubblesGeometry,this.bubbleMaterial,BUBBLES);
  private readonly droplets=new THREE.InstancedMesh(this.bubblesGeometry,this.dropletMaterial,BUBBLES*2);
  private readonly dummy=new THREE.Object3D();
  private readonly glow=new THREE.PointLight(0xff4b0a,0,5000,2);
  private seed=0;
  constructor(scene:THREE.Scene,private readonly sectionHeight:number){
    this.group.name='Inferno Basin';this.group.visible=false;scene.add(this.group);
    this.pool.rotation.x=-Math.PI/2;this.group.add(this.pool);
    this.wallMap.repeat.set(48,Math.round(sectionHeight/600));
    this.wallMaterial=new THREE.MeshBasicMaterial({color:0x713c32,map:this.wallMap,side:THREE.BackSide});
    this.wallGeometry=new THREE.CylinderGeometry(RADIUS,RADIUS,sectionHeight,64,1,true);
    this.bandGeometry=new THREE.TorusGeometry(RADIUS-35,75,4,96);
    this.bubbles.frustumCulled=false;this.droplets.frustumCulled=false;
    this.group.add(this.bubbles,this.droplets,this.glow);
  }
  setActive(active:boolean,seed=0):void{
    this.group.visible=active;
    if(seed!==this.seed){this.clearWalls();this.seed=seed;}
    if(!active){this.glow.intensity=0;this.clearWalls();}
  }
  private createWall(index:number):WallSection{
    const group=new THREE.Group();group.position.y=index*this.sectionHeight;
    const wall=new THREE.Mesh(this.wallGeometry,this.wallMaterial);wall.position.y=this.sectionHeight/2;group.add(wall);
    for(const y of [0,this.sectionHeight*.45,this.sectionHeight*.9]){
      const band=new THREE.Mesh(this.bandGeometry,this.bandMaterial);band.rotation.x=Math.PI/2;band.position.y=y;group.add(band);
    }
    const pendulums:WallSection['pendulums']=[];
    // Fixed poles attached to the basin wall; the chain and ball swing in world space.
    for(let j=0;j<9;j++){
      const id=this.seed+index*313+j*17,a=(j+hash(id)*.35)*TAU/9;
      const radial=new THREE.Vector3(Math.cos(a),0,Math.sin(a));
      const tangent=new THREE.Vector3(-radial.z,0,radial.x);
      const y=j%3===0?(7+hash(id+6)*5)*BLOCK_SIZE:(.16+hash(id+6)*.72)*this.sectionHeight;
      const wallPoint=radial.clone().multiplyScalar(RADIUS-55);wallPoint.y=y;
      const pivot=radial.clone().multiplyScalar(RADIUS-1600);pivot.y=y;
      const pole=this.swingAssets.createRod();this.swingAssets.placeRod(pole,wallPoint,pivot);pole.scale.x=7;pole.scale.z=7;
      const rod=this.swingAssets.createRod(),ball=this.swingAssets.createBall();ball.scale.setScalar(3.4);
      group.add(pole,rod,ball);
      pendulums.push({pivot,tangent,rod,ball,phase:hash(id+9)*TAU,length:950+hash(id+21)*450});
    }
    this.group.add(group);return {group,pendulums};
  }
  update(camera:THREE.PerspectiveCamera,lavaBlocks:number,seconds:number,indices:readonly number[]):void{
    const y=lavaBlocks*BLOCK_SIZE;
    this.pool.position.y=y;this.lavaMaterial.uniforms.uTime!.value=seconds;
    // Include a wall section beneath the original floor to enclose the initial lava pool.
    const wanted=new Set([...indices,Math.floor(lavaBlocks*BLOCK_SIZE/this.sectionHeight)]);
    for(const [i,wall] of this.walls)if(!wanted.has(i)){wall.group.removeFromParent();wall.group.clear();this.walls.delete(i);}
    for(const i of wanted)if(!this.walls.has(i))this.walls.set(i,this.createWall(i));
    for(const section of this.walls.values())for(const pendulum of section.pendulums){
      const angle=Math.sin(seconds*1.55+pendulum.phase)*.69;
      pendulum.ball.position.copy(pendulum.pivot).addScaledVector(pendulum.tangent,Math.sin(angle)*pendulum.length);
      pendulum.ball.position.y-=Math.cos(angle)*pendulum.length;
      this.swingAssets.placeRod(pendulum.rod,pendulum.pivot,pendulum.ball.position);
    }
    this.glow.position.set(camera.position.x*.47,y+Math.max(200,Math.min(1200,(camera.position.y-y)*.25)),camera.position.z*.47);
    this.glow.intensity=Math.max(0,1-Math.max(0,camera.position.y-y)/4200)*620000;
    for(let i=0;i<BUBBLES;i++){
      const a=hash(i*211+this.seed)*TAU,r=2000+hash(i*79+90)*(RADIUS-2350);
      const x=Math.cos(a)*r,z=Math.sin(a)*r,cycle=2.1+hash(i+4)*2.8;
      const phase=(seconds/cycle+hash(i*71+8))%1;
      const size=phase<.52?30+phase/.52*(65+hash(i*13)*40):0;
      this.dummy.position.set(x,y+size*.44,z);this.dummy.scale.set(size,size*.65,size);this.dummy.updateMatrix();
      this.bubbles.setMatrixAt(i,this.dummy.matrix);
      for(let j=0;j<2;j++){
        const t=Math.max(0,(phase-.52)/.48),q=a+j*Math.PI+hash(i*11)*2;
        const radius=phase>=.52&&t<.85?21*(1-t):0;
        const arc=Math.sin(Math.PI*t)*190;
        this.dummy.position.set(x+Math.cos(q)*t*230,y+18+arc,z+Math.sin(q)*t*230);
        this.dummy.scale.setScalar(radius);this.dummy.updateMatrix();this.droplets.setMatrixAt(i*2+j,this.dummy.matrix);
      }
    }
    this.bubbles.instanceMatrix.needsUpdate=true;this.droplets.instanceMatrix.needsUpdate=true;
  }
  private clearWalls():void {for(const wall of this.walls.values()){wall.group.removeFromParent();wall.group.clear();}this.walls.clear();}
  dispose():void{
    this.clearWalls();this.group.removeFromParent();this.group.clear();this.swingAssets.dispose();
    for(const r of [this.lavaGeometry,this.lavaMaterial,this.wallGeometry,this.wallMaterial,this.wallMap,this.bandGeometry,this.bandMaterial,this.bubblesGeometry,this.bubbleMaterial,this.dropletMaterial])r.dispose();
    this.bubbles.dispose();this.droplets.dispose();
  }
}
