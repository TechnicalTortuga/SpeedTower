import * as THREE from 'three';
import { BLOCK_SIZE } from '../shared/constants';
import type { TitleCycleSample } from './day_night';

const TAU = Math.PI * 2;
const smooth = (min: number, max: number, value: number): number => {
  const t = THREE.MathUtils.clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (n: number): number => {
  const value = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

/** Pure scenery in world units; the footprint under the tower is always flat. */
export function plainHeight(x: number, z: number, coreRadius: number): number {
  const radius = Math.hypot(x, z);
  const away = smooth(coreRadius + BLOCK_SIZE * 1.25, 7600, radius);
  const hills = 105 + 135 * (Math.sin(x / 2300) * Math.cos(z / 3200) + 1) +
    90 * (Math.sin((x + z) / 1650) + 1);
  // A gentle mid-distance band gives the grassland a silhouette before the sharper ridges.
  const foothills=smooth(5400,9200,radius)*(1-smooth(15000,24500,radius));
  const rolling=260+420*(.5+.5*Math.sin(x/2700+z/4000))+
    200*(.5+.5*Math.cos(z/2300-x/3900));
  return -18 + away * hills + foothills * rolling;
}

function geometryFromTriangles(positions: number[], colors: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

type Point = readonly [number, number, number];

function triangle(positions: number[], colors: number[], a: Point, b: Point, c: Point, color: THREE.Color): void {
  positions.push(...a, ...b, ...c);
  for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
}

/** Staggered low-poly terrain grid: no radial spokes, and a flat tower footprint. */
export function createPlainsGeometry(coreRadius: number): THREE.BufferGeometry {
  const segments=80, size=84000, step=size/segments;
  const points: Point[][]=[];
  const positions:number[]=[], colors:number[]=[];
  const near=new THREE.Color(0x65744e),far=new THREE.Color(0x9a9c75);
  for(let j=0;j<=segments;j++) {
    const row:Point[]=[];
    for(let i=0;i<=segments;i++) {
      const id=i+j*(segments+1), edge=i===0||i===segments||j===0||j===segments;
      const x=-size/2+i*step+(edge?0:(hash(id*3)-.5)*step*.32);
      const z=-size/2+j*step+(edge?0:(hash(id*3+81)-.5)*step*.32);
      row.push([x,plainHeight(x,z,coreRadius),z]);
    }
    points.push(row);
  }
  const facet=(a:Point,b:Point,c:Point,key:number):void=>{
    const x=(a[0]+b[0]+c[0])/3,z=(a[2]+b[2]+c[2])/3;
    const color=near.clone().lerp(far,smooth(6500,35000,Math.hypot(x,z)));
    const rolling=.91+.075*Math.sin(x/3200)*Math.cos(z/2500)+.09*hash(key);
    triangle(positions,colors,a,b,c,color.multiplyScalar(rolling));
  };
  for(let j=0;j<segments;j++) for(let i=0;i<segments;i++) {
    const a=points[j]![i]!,b=points[j]![i+1]!,c=points[j+1]![i]!,d=points[j+1]![i+1]!;
    const key=i+j*segments;
    if((i+j)%2){facet(a,c,d,key*2);facet(a,d,b,key*2+1);}
    else{facet(a,c,b,key*2);facet(b,c,d,key*2+1);}
  }
  return geometryFromTriangles(positions,colors);
}

/** Staggered triangular ridge bands around the tower, so every camera heading has scenery. */
function mountainRidge(radius: number, height: number, offset: number, palette: number): THREE.BufferGeometry {
  const segments = 46;
  const positions: number[] = [], colors: number[] = [];
  const base = new THREE.Color(palette);
  const at = (r: number, i: number, h: number): Point => {
    const angle = (i % segments + offset) * TAU / segments;
    return [Math.cos(angle)*r, h, Math.sin(angle)*r];
  };
  const peak = (i: number): Point => {
    const k = (i + segments) % segments;
    const h = height * (.40 + hash(k + offset * 97) * .65 + .12 * Math.sin(k * 1.7));
    return at(radius * (.91 + .16 * hash(k+offset*7)), k + .09 * Math.sin(k), h);
  };
  for (let i = 0; i < segments; i++) {
    const a = at(radius * .68, i, 100), b = at(radius * .68, i + 1, 100);
    const p = peak(i), q = peak(i + 1);
    const c = at(radius * 1.27, i, 180), d = at(radius * 1.27, i + 1, 180);
    const lit = base.clone().multiplyScalar(.83 + .23 * hash(i + offset));
    const shade = base.clone().multiplyScalar(.61 + .25 * hash(i + offset * 31));
    triangle(positions, colors, a, p, b, lit);
    triangle(positions, colors, b, p, q, shade);
    triangle(positions, colors, p, c, q, shade);
    triangle(positions, colors, q, c, d, lit);
  }
  return geometryFromTriangles(positions, colors);
}

function landscapeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexColors: true, side: THREE.DoubleSide,lights:true,
    uniforms: { uHorizon: { value: new THREE.Color(0x98947b) },uTerrainTint:{value:new THREE.Color(0xffffff)},
      uTerrainStrength:{value:1},...THREE.UniformsUtils.clone(THREE.UniformsLib.lights) },
    vertexShader: `
      #include <common>
      #include <shadowmap_pars_vertex>
      varying vec3 vColor;varying vec3 vPosition;
      void main(){
        vColor=color;vec4 worldPosition=modelMatrix*vec4(position,1.);
        vec3 transformedNormal=normalize(normalMatrix*normal);vec4 mvPosition=viewMatrix*worldPosition;
        vPosition=worldPosition.xyz;
        #include <shadowmap_vertex>
        gl_Position=projectionMatrix*mvPosition;
      }`,
    fragmentShader: `
      #include <common>
      #include <shadowmap_pars_fragment>
      uniform bool receiveShadow;
      #include <shadowmask_pars_fragment>
      uniform vec3 uHorizon;uniform vec3 uTerrainTint;uniform float uTerrainStrength;
      varying vec3 vColor; varying vec3 vPosition;
      void main(){
        float distanceToEye=length(vPosition-cameraPosition);
        float haze=smoothstep(8500.0,43000.0,distanceToEye)*0.87;
        float sunlight=mix(.37,1.,getShadowMask());
        vec3 lit=vColor*uTerrainTint*uTerrainStrength*sunlight;
        vec3 col=mix(lit,uHorizon,haze);
        gl_FragColor=vec4(col,1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Hand-built, pixelated cloud silhouette with shaded underside; no downloaded artwork. */
function cloudTexture(variant: number): THREE.DataTexture {
  const width = 64, height = 24;
  const pixels = new Uint8Array(width*height*4);
  const lobes = [
    [-.68,-.12,.32,.36],[-.37,.10,.38,.57],[-.04,.22,.38,.62],
    [.28,.05,.40,.52],[.62,-.10,.34,.38],[.83,-.20,.22,.25],
  ] as const;
  for (let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const u=(x+.5)/width*2-1,v=(y+.5)/height*2-1;
    let field=-1;
    for(const [i,[cx,cy,rx,ry]] of lobes.entries()) {
      const fy=variant===0?1:variant===1?.68:1.06;
      const shift=variant===0?0:(hash(variant*71+i)-.5)*.36;
      const narrow=variant===2?.90+.17*hash(i+23):1;
      field=Math.max(field,1-((u-cx)/ (rx*narrow))**2-((v-cy*fy-shift)/(ry*fy))**2);
    }
    const alpha=smooth(-.19,.25,field)*smooth(-.72,-.34,v);
    const shade=Math.round((.76 + .24*smooth(-.45,.74,v))*7)/7;
    const index=(y*width+x)*4;
    pixels.set([Math.round(255*shade),Math.round(249*shade),Math.round(238*shade),Math.round(alpha*255)],index);
  }
  const tex=new THREE.DataTexture(pixels,width,height);
  tex.colorSpace=THREE.SRGBColorSpace; tex.magFilter=THREE.NearestFilter;
  tex.minFilter=THREE.LinearFilter; tex.needsUpdate=true; return tex;
}

interface CloudBank { height: number; group: THREE.Group; materials: THREE.SpriteMaterial[]; }

export const CLOUD_HEIGHTS = [30, 57, 103, 145] as const;

/** Opacity based on absolute climb height, irrespective of local portal-linked tower coordinates. */
export function cloudVisibility(altitude: number, bankHeight: number): number {
  return smooth(bankHeight-24,bankHeight-8,altitude) *
    (1-smooth(bankHeight+32,bankHeight+65,altitude));
}

/** Decorative scenery only: no collider, generator, or gameplay state. */
export class Landscape {
  readonly group = new THREE.Group();
  private readonly ground = new THREE.Group();
  private readonly clouds = new THREE.Group();
  private readonly terrainMaterial = landscapeMaterial();
  private readonly textures = [cloudTexture(0),cloudTexture(1),cloudTexture(2)];
  private readonly geometry: THREE.BufferGeometry[] = [];
  private readonly banks: CloudBank[] = [];
  private readonly dayHaze = new THREE.Color(0x9fa085);
  private readonly duskHaze = new THREE.Color(0x74667c);
  private readonly nightHaze = new THREE.Color(0x343e59);
  private readonly cloudDay = new THREE.Color(0xffefd5);
  private readonly cloudNight = new THREE.Color(0x7583ad);
  private readonly tint = new THREE.Color();
  constructor(scene: THREE.Scene, coreRadius: number, titleScenery=false) {
    this.group.name='Decorative landscape';
    this.group.add(this.ground,this.clouds); scene.add(this.group);
    const scale=titleScenery?1.78:1;
    const nearHeight=titleScenery?4600:3400;
    this.geometry.push(createPlainsGeometry(coreRadius),mountainRidge(17800*scale,nearHeight,.2,0x687a78),mountainRidge(30200*scale,titleScenery?7400:5600,.64,0x889392));
    for(const geometry of this.geometry) {
      const mesh=new THREE.Mesh(geometry,this.terrainMaterial);
      mesh.receiveShadow=true;this.ground.add(mesh);
    }
    for(const [idx,height] of CLOUD_HEIGHTS.entries()) {
      const group=new THREE.Group();
      const materials=this.textures.map(map=>new THREE.SpriteMaterial({map,transparent:true,depthWrite:false,depthTest:true,opacity:0,alphaTest:.025}));
      this.clouds.add(group); this.banks.push({height,group,materials});
      for(let i=0;i<22;i++) {
        const seed=idx*256+i;
        const a=(i+hash(seed)*.65)*TAU/22, r=8200+hash(seed+83)*14500;
        const sprite=new THREE.Sprite(materials[(i+idx)%materials.length]!);
        sprite.position.set(Math.cos(a)*r, height*BLOCK_SIZE+(hash(seed+17)-.5)*1200, Math.sin(a)*r);
        sprite.scale.set(2100+hash(seed+48)*3500,570+hash(seed+71)*830,1);
        if(titleScenery && sprite.position.z>2700)sprite.visible=false;
        group.add(sprite);
      }
    }
  }
  update(altitude: number, stageOffset: number, elapsed: number, title = false,cycle?:TitleCycleSample): void {
    this.group.position.y=-Math.max(0,stageOffset)*BLOCK_SIZE;
    const dusk=smooth(12,90,altitude),night=smooth(85,190,altitude);
    this.tint.copy(this.dayHaze).lerp(this.duskHaze,dusk).lerp(this.nightHaze,night);
    const uniforms=this.terrainMaterial.uniforms;
    (uniforms.uHorizon!.value as THREE.Color).copy(cycle?cycle.haze:this.tint);
    (uniforms.uTerrainTint!.value as THREE.Color).copy(cycle?cycle.ground:new THREE.Color(0xffffff));
    uniforms.uTerrainStrength!.value=cycle?THREE.MathUtils.lerp(1.14,.43,cycle.night):1;
    this.ground.visible=stageOffset<240;
    for (const bank of this.banks) {
      const alpha=title?(bank.height===30?.47:bank.height===57?.34:0):.78*cloudVisibility(altitude,bank.height);
      bank.group.visible=alpha>.015;
      bank.group.rotation.y=elapsed*.0035+(bank.height%17)*.08;
      for(const material of bank.materials){
        material.opacity=alpha;material.color.copy(this.cloudDay).lerp(this.cloudNight,cycle?cycle.night*.9:night*.85+dusk*.12);
      }
    }
  }
  dispose(): void {
    this.group.removeFromParent();
    for(const g of this.geometry)g.dispose();
    for(const bank of this.banks)for(const material of bank.materials)material.dispose();
    for(const texture of this.textures)texture.dispose();this.terrainMaterial.dispose();this.group.clear();
  }
}
