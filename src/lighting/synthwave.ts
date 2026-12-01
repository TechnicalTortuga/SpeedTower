import { ATMOSPHERE, atmosphereGLSL } from './atmosphere';
import * as THREE from 'three';
import { BLOCK_SIZE } from '../shared/constants';
import { SYNTHWAVE_BEAT } from './neon_pulse';

/** All coordinates are world units; the theme never touches generated voxels or collision. */
export const SYNTHWAVE_MATRIX_HEIGHTS = [77, 101, 132] as const;
export function synthwaveProgress(height: number): { night: number; matrix: number } {
  return {
    night: THREE.MathUtils.smoothstep(height, 16, 58),
    matrix: THREE.MathUtils.smoothstep(height, 25, 65),
  };
}

// Shader colours are specified in sRGB for art direction before output conversion.
const colorFunctions = /* glsl */ `
  vec3 linearize(vec3 c) {
    return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
  }
  float grid(vec2 uv, float width) {
    vec2 d=abs(fract(uv+.5)-.5);
    vec2 aa=max(fwidth(uv),vec2(.001));
    vec2 lines=1.0-smoothstep(vec2(width),vec2(width)+aa,d);
    return max(lines.x,lines.y)*(1.0-smoothstep(.25,.9,max(aa.x,aa.y)));
  }
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
`;

/** Cylindrical cell map; an integral column count makes the join seamless. */
export function createSynthwaveCoreMaterial(radius: number, height: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms:{ ...ATMOSPHERE, uBeat:SYNTHWAVE_BEAT, uCells:{value:new THREE.Vector2(Math.max(1,Math.round(2*Math.PI*radius/BLOCK_SIZE)), Math.max(1,Math.round(height/BLOCK_SIZE)))} },
    depthWrite:true, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1,
    vertexShader: `varying vec2 vTile; varying vec3 vWorld; uniform vec2 uCells;
      void main(){vTile=uv*uCells; vWorld=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: /* glsl */ `varying vec2 vTile; varying vec3 vWorld; uniform float uBeat; ${colorFunctions} ${atmosphereGLSL}
      void main(){
        float tile=hash(floor(vTile));
        float border=grid(vTile,.019);
        float glow=grid(vTile,.075+uBeat*.016)*(.21+uBeat*.075);
        float major=grid(vTile/5.0,.009)*.30;
        vec3 base=mix(vec3(.035,.065,.135),vec3(.06,.14,.21),tile*.68);
        vec3 cyan=mix(vec3(.10,.76,.86),vec3(.19,.88,.97),uBeat*.8);
        vec3 col=mix(base,cyan,clamp(border*(.75+uBeat*.09)+glow+major,0.,1.));
        gl_FragColor=vec4(fogged(linearize(col),vWorld,cameraPosition),1.0);
        #include <colorspace_fragment>
      }`,
  });
}

function skyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,depthTest:false,
    uniforms:{uNight:{value:0},uSunDirection:{value:new THREE.Vector3(0,.1,-1).normalize()}},
    vertexShader:`varying vec3 vDirection;
      void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: /* glsl */ `varying vec3 vDirection;
      uniform float uNight; uniform vec3 uSunDirection;
      ${colorFunctions}
      void main(){
        vec3 d=normalize(vDirection);
        float h=smoothstep(-.07,.65,d.y);
        vec3 horizon=mix(vec3(.66,.13,.42),vec3(.16,.055,.29),uNight);
        vec3 zenith=mix(vec3(.14,.04,.31),vec3(.025,.038,.14),uNight);
        vec3 col=mix(horizon,zenith,h);
        col=mix(col,mix(vec3(.10,.025,.25),vec3(.014,.02,.08),uNight),(1.0-smoothstep(-.38,-.04,d.y)));

        // A deliberately composed, horizontally striped sunset visible along the play camera's orbit.
        vec3 right=normalize(cross(vec3(0.,1.,0.),uSunDirection));
        vec3 up=normalize(cross(uSunDirection,right));
        vec2 sun=vec2(dot(d,right),dot(d,up));
        float dist=length(sun);
        float front=step(0.0,dot(d,uSunDirection));
        float halo=exp(-dist*dist*21.0)*front*(1.0-uNight);
        col+=vec3(.28,.055,.10)*halo;
        float disk=(1.0-smoothstep(.215,.223,dist))*front;
        float bands=fract((sun.y+.24)*36.0);
        float cut=smoothstep(.025,.18,-sun.y);
        disk*=1.0-step(1.0-cut*.62,bands);
        vec3 sunColor=mix(vec3(1.,.075,.47),vec3(1.,.8,.23),smoothstep(-.22,.21,sun.y));
        col=mix(col,sunColor,disk*(1.0-uNight));
        vec2 uv=vec2(atan(d.z,d.x)*112.0,d.y*140.0);
        float star=step(.985,hash(floor(uv)))*(1.0-smoothstep(.03,.26,length(fract(uv)-.5)));
        col+=vec3(.52,.65,.91)*star*uNight*smoothstep(-.04,.25,d.y);
        gl_FragColor=vec4(linearize(clamp(col,0.,1.)),1.0);
        #include <colorspace_fragment>
      }`,
  });
}

function groundMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms:{uNight:{value:0},uBeat:SYNTHWAVE_BEAT}, depthWrite:true,
    vertexShader:`varying vec3 vWorld;
      void main(){vec4 world=modelMatrix*vec4(position,1.0);vWorld=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader: /* glsl */ `varying vec3 vWorld; uniform float uNight; uniform float uBeat; ${colorFunctions}
      void main(){
        vec2 cells=vWorld.xz/650.0;
        float thin=grid(cells,.022);
        float major=grid(cells/5.,.014);
        float glow=grid(cells,.065+uBeat*.012)*(.19+uBeat*.055);
        float distanceToEye=length(vWorld-cameraPosition);
        float haze=smoothstep(7500.,40000.,distanceToEye);
        vec3 base=mix(vec3(.055,.022,.12),vec3(.022,.019,.075),uNight);
        vec3 lineDay=mix(vec3(.99,.13,.64),vec3(1.,.23,.79),uBeat*.8);
        vec3 lineNight=mix(vec3(.22,.19,.54),vec3(.28,.27,.69),uBeat*.8);
        vec3 lines=mix(lineDay,lineNight,uNight);
        vec3 col=mix(base,lines,clamp(thin*.79+major*.38+glow,0.,1.)*(1.-haze*.7));
        float rayY=normalize(vWorld-cameraPosition).y;
        // Match the dome at the distant edge instead of revealing the finite ground plane.
        vec3 horizon=mix(vec3(.66,.13,.42),vec3(.16,.055,.29),uNight);
        horizon=mix(horizon,mix(vec3(.10,.025,.25),vec3(.014,.02,.08),uNight),
          1.0-smoothstep(-.38,-.04,rayY));
        col=mix(col,horizon,haze);
        gl_FragColor=vec4(linearize(col),1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Real geometry, not a screen overlay: distant grid planes and vertical ties in 3D space. */
function matrixGeometry(): THREE.BufferGeometry {
  const data:number[]=[];
  const span=28000, step=2000;
  const point=(x:number,y:number,z:number)=>data.push(x,y,z);
  for (const height of SYNTHWAVE_MATRIX_HEIGHTS) {
    const y=height*BLOCK_SIZE;
    for(let x=-span;x<=span;x+=step) {
      point(x,y,-span);point(x,y,span);
      point(-span,y,x);point(span,y,x);
    }
  }
  // Sparse ties connect the three levels without turning the sky into a dense wall of lines.
  for(let x=-span;x<=span;x+=step*4)for(let z=-span;z<=span;z+=step*4){
    if(Math.hypot(x,z)<step*2)continue;
    point(x,SYNTHWAVE_MATRIX_HEIGHTS[0]*BLOCK_SIZE,z);
    point(x,SYNTHWAVE_MATRIX_HEIGHTS[2]*BLOCK_SIZE,z);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(data,3));
  return g;
}

export class SynthwaveEnvironment {
  readonly group=new THREE.Group();
  private readonly skyGeometry=new THREE.SphereGeometry(1,32,24);
  private readonly skyShader=skyMaterial();
  private readonly sky=new THREE.Mesh(this.skyGeometry,this.skyShader);
  private readonly groundGeometry=new THREE.PlaneGeometry(100000,100000);
  private readonly groundShader=groundMaterial();
  private readonly ground=new THREE.Mesh(this.groundGeometry,this.groundShader);
  private readonly matrixGeometry=matrixGeometry();
  private readonly matrixMaterial=new THREE.LineBasicMaterial({
    color:0x42d8f6,transparent:true,opacity:0,depthWrite:false,depthTest:true,
  });
  private readonly matrix=new THREE.LineSegments(this.matrixGeometry,this.matrixMaterial);
  private readonly matrixCopies=new Map<number,THREE.LineSegments>();
  private altitude=0;
  private readonly sunVector=new THREE.Vector3();
  private readonly up=new THREE.Vector3(0,1,0);
  constructor(scene:THREE.Scene) {
    this.group.name='Synthwave scenery';
    this.group.visible=false;
    this.sky.frustumCulled=false;this.sky.renderOrder=-1000;
    this.ground.rotation.x=-Math.PI/2;this.ground.position.y=-20;
    this.matrix.visible=false;this.matrix.frustumCulled=false;
    this.group.add(this.sky,this.ground,this.matrix);scene.add(this.group);
  }
  setActive(active:boolean, altitude=0):void {
    this.group.visible=active;
    if(!active)this.clearMatrixCopies();
    this.altitude=Math.max(0,altitude);
  }
  update(camera:THREE.PerspectiveCamera, altitude:number, stageOffset:number,endless=false):void {
    this.altitude+=(Math.max(0,altitude)-this.altitude)*.07;
    const {night,matrix}=synthwaveProgress(this.altitude);
    this.sky.position.copy(camera.position);this.sky.scale.setScalar(camera.far*.85);
    this.skyShader.uniforms.uNight!.value=night;
    // Offset the disc just beyond the tower's silhouette, retaining the classic sunset composition.
    camera.getWorldDirection(this.sunVector);
    this.sunVector.y=0;this.sunVector.normalize();
    const halfHorizontal=Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))*camera.aspect);
    this.sunVector.applyAxisAngle(this.up,-halfHorizontal*.65);this.sunVector.y=.16;this.sunVector.normalize();
    (this.skyShader.uniforms.uSunDirection!.value as THREE.Vector3).copy(this.sunVector);
    this.ground.position.y=-20-Math.max(0,stageOffset)*BLOCK_SIZE;
    this.groundShader.uniforms.uNight!.value=night;
    this.matrix.position.y=-Math.max(0,stageOffset)*BLOCK_SIZE;
    const cycle=Math.max(0,Math.floor((altitude-60)/72));
    const wanted=endless?new Set([Math.max(0,cycle-1),cycle,cycle+1]):new Set([0]);
    this.matrix.visible=matrix>.012&&wanted.has(0);
    this.matrixMaterial.opacity=matrix*(.58+SYNTHWAVE_BEAT.value*.08);
    for(const [i,copy] of this.matrixCopies)if(!wanted.has(i)){copy.removeFromParent();this.matrixCopies.delete(i);}
    if(endless&&matrix>.012)for(const i of wanted)if(i>0&&!this.matrixCopies.has(i)){
      const copy=new THREE.LineSegments(this.matrixGeometry,this.matrixMaterial);
      copy.frustumCulled=false;copy.position.y=i*72*BLOCK_SIZE;this.group.add(copy);this.matrixCopies.set(i,copy);
    }
    for(const copy of this.matrixCopies.values())copy.visible=matrix>.012;
  }
  private clearMatrixCopies():void {for(const copy of this.matrixCopies.values())copy.removeFromParent();this.matrixCopies.clear();}
  dispose():void {
    this.clearMatrixCopies();this.group.removeFromParent();this.group.clear();
    for(const resource of [this.skyGeometry,this.skyShader,this.groundGeometry,this.groundShader,this.matrixGeometry,this.matrixMaterial])resource.dispose();
  }
}
