import * as THREE from 'three';
import { BLOCK_SIZE } from '../shared/constants';
import { pixelTile } from './pixel_materials';
import { ATMOSPHERE, atmosphereGLSL } from './atmosphere';
import { SwingAssets } from '../rendering/swing_obstacles';

const RADIUS=9400, TAU=Math.PI*2, BUBBLES=38;
export const LAVA_RIPPLE_LIMIT=10;
const hash=(n:number):number=>{const x=Math.sin(n*12.9898+78.233)*43758.5453;return x-Math.floor(x);};
const clamp=(x:number):number=>Math.max(0,Math.min(1,x));
const smooth=(x:number):number=>{const t=clamp(x);return t*t*(3-2*t);};
export interface LavaBubble {x:number;z:number;size:number;phase:number;popAge:number;strength:number;direction:number;}
/** Pure, deterministic bubbling clock. The visual burst and its ripple use the same phase. */
export function lavaBubble(seed:number,index:number,seconds:number):LavaBubble{
  const direction=hash(index*211+seed)*TAU,r=2100+hash(index*79+90)*(RADIUS-2400);
  const cycle=3.4+hash(index+4)*3.6;
  const phase=((seconds/cycle+hash(index*71+8))%1+1)%1;
  const maxSize=145+hash(index*13)*135;
  const size=phase<.58?maxSize*smooth(phase/.58):0;
  return {x:Math.cos(direction)*r,z:Math.sin(direction)*r,size,phase,
    popAge:phase<.58?-1:(phase-.58)*cycle,strength:maxSize/250,direction};
}
export function lavaSwellAt(x:number,z:number,seconds:number):number {
  return 15*Math.sin(x*.0009+z*.00034+seconds*.47)+12*Math.cos(z*.0008-x*.00028-seconds*.39);
}
const rippleGLSL=/* glsl */ `
  uniform vec4 uRipples[${LAVA_RIPPLE_LIMIT}];
  float slowSwell(vec2 p,float t){
    return 15.*sin(p.x*.0009+p.y*.00034+t*.47)+12.*cos(p.y*.0008-p.x*.00028-t*.39);
  }
  float thickRipple(vec2 p,vec4 event){
    float age=event.z;if(age<0. || age>1.85)return 0.;
    float radius=95.+age*430.;
    float d=distance(p,event.xy)-radius;
    float crest=exp(-pow(d/135.,2.));
    float trough=exp(-pow((d+155.)/150.,2.))*.32;
    return (crest-trough)*event.w*(1.-smoothstep(.05,1.85,age));
  }
  float rippleSum(vec2 p){
    float wave=0.;
    for(int i=0;i<${LAVA_RIPPLE_LIMIT};i++)wave+=thickRipple(p,uRipples[i]);
    return clamp(wave,-.8,1.3);
  }
`;

/** Two sliding, distorted color/emissive texture pairs. Both maps share UVs so hot regions align.
 * World-space coordinates keep the flow coherent as the pool rises. */
export function createLavaMaterial():THREE.ShaderMaterial {
  const tile=pixelTile('lava'),emissive=pixelTile('lava-emissive');
  const material=new THREE.ShaderMaterial({
    uniforms:{uLava:{value:tile},uLavaEmissive:{value:emissive},uTime:{value:0},uRipples:{value:Array.from({length:LAVA_RIPPLE_LIMIT},()=>new THREE.Vector4(0,0,-1,0))},...ATMOSPHERE},
    vertexShader:`varying vec3 vWorld;varying float vWave;uniform float uTime;
      ${rippleGLSL}
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        vWave=rippleSum(world.xz);
        float edge=1.-smoothstep(8850.,9400.,length(world.xz));
        world.y+=clamp(slowSwell(world.xz,uTime)+vWave*44.,-48.,70.)*edge;
        vWorld=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`uniform sampler2D uLava;uniform sampler2D uLavaEmissive;uniform float uTime;varying vec3 vWorld;varying float vWave;
      ${atmosphereGLSL}
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      void main(){
        vec2 p=vWorld.xz/1500.;
        vec2 flow=vec2(sin(p.y*2.1+uTime*.40),cos(p.x*1.7-uTime*.34))*.105;
        if(length(vWorld.xz)>9400.)discard;
        flow+=vec2(vWave*.045,-vWave*.031);
        vec2 uvA=p+flow+vec2(uTime*.033,-uTime*.019);
        vec2 uvB=p*.71-flow*.55+vec2(-uTime*.023,uTime*.016);
        float blend=.18+.07*sin(p.x*2.4+p.y*1.6+uTime*.6);
        vec3 base=mix(texture2D(uLava,uvA).rgb,texture2D(uLava,uvB).rgb,blend);
        vec3 emission=mix(texture2D(uLavaEmissive,uvA).rgb,texture2D(uLavaEmissive,uvB).rgb,blend);
        float heatDrift=.95+.15*sin(uTime*1.2+p.x*1.8+p.y*1.45);
        // Keep the original color pattern visible; only the matching hot channels emit.
        vec3 col=base*.82+emission*heatDrift*(1.25+max(0.,vWave)*.22);
        col=col/(vec3(1.)+col*.23);
        float grit=hash(floor(vWorld.xz/15.));col*=.97+.06*grit;
        col=mix(col,uFogColor,fogFactor(vWorld,cameraPosition)*.53);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  material.addEventListener('dispose',()=>{tile.dispose();emissive.dispose();});return material;
}

function createBasinWallMaterial(map:THREE.Texture):THREE.ShaderMaterial{
  return new THREE.ShaderMaterial({
    side:THREE.BackSide,
    uniforms:{uMap:{value:map},uRepeat:{value:map.repeat},...ATMOSPHERE},
    vertexShader:`varying vec2 vTile;varying vec3 vWorld;uniform vec2 uRepeat;
      void main(){vTile=uv*uRepeat;vec4 world=modelMatrix*vec4(position,1.);vWorld=world.xyz;
      gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader:`varying vec2 vTile;varying vec3 vWorld;uniform sampler2D uMap;
      ${atmosphereGLSL}
      void main(){
        vec3 stone=texture2D(uMap,vTile).rgb;
        float heat=exp(-abs(vWorld.y-uLavaHeight)/3000.);
        float bands=.86+.14*sin(atan(vWorld.z,vWorld.x)*12.+.9);
        vec3 tint=mix(vec3(.19,.15,.19),vec3(1.05,.27,.067),heat*.9);
        vec3 col=stone*tint*bands+vec3(.012,.006,.013);
        gl_FragColor=vec4(fogged(col,vWorld,cameraPosition),1.);
        #include <colorspace_fragment>
      }`,
  });
}
function createHazeMaterial(opacity:number):THREE.ShaderMaterial{
  return new THREE.ShaderMaterial({
    side:THREE.DoubleSide,transparent:true,depthWrite:false,
    uniforms:{uTime:{value:0},uOpacity:{value:opacity},...ATMOSPHERE},
    vertexShader:`varying vec3 vWorld;void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`varying vec3 vWorld;uniform float uTime;uniform float uOpacity;${atmosphereGLSL}
      void main(){
        vec2 p=vWorld.xz;
        float outer=1.-smoothstep(8200.,9400.,length(p));
        float inner=smoothstep(1700.,2250.,length(p));
        float swirls=.5+.5*sin(p.x*.0009+p.y*.00071+uTime*.29+sin(p.y*.0016-uTime*.31)*1.4);
        float depth=smoothstep(1300.,5500.,distance(vWorld,cameraPosition));
        float alpha=outer*inner*(.45+.55*swirls)*depth*uOpacity;
        gl_FragColor=vec4(mix(uFogColor,vec3(.32,.10,.033),.38),alpha);
        #include <colorspace_fragment>
      }`,
  });
}

interface WallSection {group:THREE.Group; pendulums:{pivot:THREE.Vector3; tangent:THREE.Vector3; ball:THREE.Group; rod:THREE.Mesh; phase:number; length:number}[]}

/** Pure scenery behind gameplay plus a lava surface driven by the run's authoritative height. */
export class LavaEnvironment {
  readonly group=new THREE.Group();
  private readonly lavaGeometry=new THREE.PlaneGeometry(RADIUS*2,RADIUS*2,144,144);
  private readonly lavaMaterial=createLavaMaterial();
  private readonly pool=new THREE.Mesh(this.lavaGeometry,this.lavaMaterial);
  private readonly wallMap=pixelTile('stone');
  private readonly wallMaterial:THREE.ShaderMaterial;
  private readonly wallGeometry:THREE.CylinderGeometry;
  private readonly bandGeometry:THREE.TorusGeometry;
  private readonly bandMaterial=new THREE.MeshBasicMaterial({color:0x3b2020});
  private readonly walls=new Map<number,WallSection>();
  private readonly swingAssets=new SwingAssets();
  private readonly bubblesGeometry=new THREE.IcosahedronGeometry(1,2);
  private readonly bubbleMaterial=new THREE.MeshStandardMaterial({
    map:this.lavaMaterial.uniforms.uLava!.value,emissiveMap:this.lavaMaterial.uniforms.uLavaEmissive!.value,
    color:0xffd5a2,emissive:0xffa04e,emissiveIntensity:1.35,roughness:.82,
  });
  private readonly dropletMaterial=new THREE.MeshBasicMaterial({color:0xffc354});
  private readonly bubbles=new THREE.InstancedMesh(this.bubblesGeometry,this.bubbleMaterial,BUBBLES);
  private readonly droplets=new THREE.InstancedMesh(this.bubblesGeometry,this.dropletMaterial,BUBBLES*2);
  private readonly dummy=new THREE.Object3D();
  private readonly glow=new THREE.PointLight(0xff5b19,0,5600,2);
  private readonly rimGlow=new THREE.PointLight(0xff9635,0,4600,2);
  private readonly hazeGeometry=new THREE.PlaneGeometry(RADIUS*2,RADIUS*2);
  private readonly hazeMaterials=[createHazeMaterial(.12),createHazeMaterial(.085),createHazeMaterial(.055)];
  private readonly haze=this.hazeMaterials.map((m,i)=>{
    const mesh=new THREE.Mesh(this.hazeGeometry,m);mesh.rotation.x=-Math.PI/2;mesh.renderOrder=3+i;return mesh;
  });
  private seed=0;
  constructor(scene:THREE.Scene,private readonly sectionHeight:number){
    this.group.name='Inferno Basin';this.group.visible=false;scene.add(this.group);
    this.pool.rotation.x=-Math.PI/2;this.group.add(this.pool);
    this.wallMap.repeat.set(48,Math.round(sectionHeight/600));
    this.wallMaterial=createBasinWallMaterial(this.wallMap);
    this.wallGeometry=new THREE.CylinderGeometry(RADIUS,RADIUS,sectionHeight,64,1,true);
    this.bandGeometry=new THREE.TorusGeometry(RADIUS-35,75,4,96);
    this.bubbles.frustumCulled=false;this.droplets.frustumCulled=false;
    this.group.add(this.bubbles,this.droplets,this.glow,this.rimGlow,...this.haze);
  }
  setActive(active:boolean,seed=0):void{
    this.group.visible=active;
    if(seed!==this.seed){this.clearWalls();this.seed=seed;}
    if(!active){this.glow.intensity=0;this.rimGlow.intensity=0;this.clearWalls();}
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
    // Representative warm light sources emulate indirect emission near the pool.
    // Fixed world-space pools of warm light; only their elevation tracks the rising lava.
    this.glow.position.set(1920,y+125,970);
    this.rimGlow.position.set(-1650,y+100,-1420);
    this.glow.intensity=1250000+95000*Math.sin(seconds*1.4);
    this.rimGlow.intensity=920000+60000*Math.sin(seconds*1.1+1.4);
    for(let i=0;i<this.haze.length;i++){
      const m=this.haze[i]!;m.position.y=y+160+i*230;
      this.hazeMaterials[i]!.uniforms.uTime!.value=seconds;
    }
    const rippleEvents:LavaBubble[]=[];
    for(let i=0;i<BUBBLES;i++){
      const bubble=lavaBubble(this.seed,i,seconds),{x,z,size,phase,popAge,direction}=bubble;
      const surfaceY=y+lavaSwellAt(x,z,seconds);
      this.dummy.position.set(x,surfaceY+size*.30,z);this.dummy.scale.set(size,size*.76,size);this.dummy.updateMatrix();
      this.bubbles.setMatrixAt(i,this.dummy.matrix);
      if(popAge>=0&&popAge<1.85)rippleEvents.push(bubble);
      for(let j=0;j<2;j++){
        const t=Math.max(0,(phase-.58)/.42),q=direction+j*Math.PI+hash(i*11)*2;
        const radius=phase>=.58&&t<.75?(26+hash(i*7+j)*14)*(1-t):0;
        const arc=Math.sin(Math.PI*t)*310;
        this.dummy.position.set(x+Math.cos(q)*t*350,surfaceY+24+arc,z+Math.sin(q)*t*350);
        this.dummy.scale.setScalar(radius);this.dummy.updateMatrix();this.droplets.setMatrixAt(i*2+j,this.dummy.matrix);
      }
    }
    rippleEvents.sort((a,b)=>Math.hypot(a.x-camera.position.x,a.z-camera.position.z)-
      Math.hypot(b.x-camera.position.x,b.z-camera.position.z));
    const ripples=this.lavaMaterial.uniforms.uRipples!.value as THREE.Vector4[];
    for(let i=0;i<LAVA_RIPPLE_LIMIT;i++){
      const b=rippleEvents[i];if(b)ripples[i]!.set(b.x,b.z,b.popAge,b.strength);
      else ripples[i]!.set(0,0,-1,0);
    }
    this.bubbles.instanceMatrix.needsUpdate=true;this.droplets.instanceMatrix.needsUpdate=true;
  }
  private clearWalls():void {for(const wall of this.walls.values()){wall.group.removeFromParent();wall.group.clear();}this.walls.clear();}
  dispose():void{
    this.clearWalls();this.group.removeFromParent();this.group.clear();this.swingAssets.dispose();
    for(const r of [this.lavaGeometry,this.lavaMaterial,this.wallGeometry,this.wallMaterial,this.wallMap,this.bandGeometry,this.bandMaterial,this.bubblesGeometry,this.bubbleMaterial,this.dropletMaterial,this.hazeGeometry,...this.hazeMaterials])r.dispose();
    this.bubbles.dispose();this.droplets.dispose();
  }
}
