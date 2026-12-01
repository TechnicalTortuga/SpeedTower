import * as THREE from 'three';
import type { EndlessTheme } from '../run/modes';

/** Shared world-space lighting and atmospheric parameters for the owned shaders. */
export const ATMOSPHERE = {
  uAmbientColor:{value:new THREE.Color(0xc9d1db)},
  uAmbientStrength:{value:.33},
  uKeyColor:{value:new THREE.Color(0xffe2b9)},
  uKeyStrength:{value:1.62},
  uFillColor:{value:new THREE.Color(0x8eafe0)},
  uFillStrength:{value:.27},
  uFogColor:{value:new THREE.Color(0x9a9d99)},
  uFogDensity:{value:.000033},
  uLavaHeight:{value:-800},
  uLavaLight:{value:0},
  uCoreRadius:{value:1400},
  uLightDirection:{value:new THREE.Vector3(.60,1,.7).normalize()},
};

export function fogAmount(distance:number,density:number):number{
  return 1-Math.exp(-Math.pow(Math.max(0,distance)*Math.max(0,density),2));
}
export function lavaBounce(height:number,lavaHeight:number):number{
  return Math.exp(-Math.max(0,height-lavaHeight)/2450);
}

export const atmosphereGLSL=/* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uLavaHeight;
  uniform float uLavaLight;
  float fogFactor(vec3 p, vec3 eye) {
    float d=distance(p,eye)*uFogDensity;
    return 1.0-exp(-d*d);
  }
  float lavaInfluence(vec3 p) {
    return uLavaLight*exp(-max(0.,p.y-uLavaHeight)/2450.);
  }
  vec3 fogged(vec3 color,vec3 p,vec3 eye) {
    return mix(color,uFogColor,clamp(fogFactor(p,eye),0.,.89));
  }
`;

/** Owns lighting settings for the existing gameplay scene; shared with the shadow-enabled renderer. */
export class AtmosphereRig {
  private readonly key:THREE.DirectionalLight;
  private readonly hemisphere:THREE.HemisphereLight;
  private readonly fill=new THREE.DirectionalLight(0x93b5d6,.65);
  private readonly target=new THREE.Vector3();
  private readonly direction=new THREE.Vector3();
  private readonly fillDirection=new THREE.Vector3(-.75,.25,.60).normalize();
  private readonly warmFog=new THREE.Color(0x6e3a2b);
  private readonly fog=new THREE.FogExp2(0x9a9d99,.000033);
  private theme:EndlessTheme='classic';
  constructor(private readonly scene:THREE.Scene,coreRadius:number){
    const key=scene.children.find(o=>o instanceof THREE.DirectionalLight);
    const hemisphere=scene.children.find(o=>o instanceof THREE.HemisphereLight);
    if(!key||!hemisphere)throw new Error('Gameplay scene is missing its existing lighting rig');
    this.key=key as THREE.DirectionalLight;this.hemisphere=hemisphere as THREE.HemisphereLight;
    // One key shadow camera follows height only; the actual light direction stays in world space.
    this.key.castShadow=true;
    const shadow=this.key.shadow;
    shadow.mapSize.set(1024,1024);
    shadow.camera.left=-3800;shadow.camera.right=3800;shadow.camera.top=3800;shadow.camera.bottom=-3800;
    shadow.camera.near=100;shadow.camera.far=11500;shadow.camera.updateProjectionMatrix();
    shadow.normalBias=6;shadow.bias=-.00024;shadow.radius=2;
    scene.add(this.key.target,this.fill,this.fill.target);scene.fog=this.fog;
    ATMOSPHERE.uCoreRadius.value=coreRadius;
    this.setTheme('classic');
  }
  setTheme(theme:EndlessTheme):void {
    this.theme=theme;
    const lava=theme==='lava',neon=theme==='synthwave';
    this.hemisphere.color.setHex(lava?0x8b9cb7:0xd0e0f0);
    this.hemisphere.groundColor.setHex(lava?0x823a22:0x676052);
    this.hemisphere.intensity=lava?.38:neon?.7:.77;
    this.key.color.setHex(lava?0xbac8e2:0xffe2b9);
    this.key.intensity=lava?1.65:neon?1.5:2.8;
    this.fill.color.setHex(lava?0xe48751:0x8eafe0);
    this.fill.intensity=lava?.28:neon?.5:.66;
    this.fog.color.setHex(lava?0x49313a:neon?0x170d30:0x9a9d99);
    this.fog.density=lava?.000075:neon?.000022:.000033;
    ATMOSPHERE.uFogColor.value.copy(this.fog.color);
    ATMOSPHERE.uFogDensity.value=this.fog.density;
    ATMOSPHERE.uAmbientColor.value.setHex(lava?0xa9b0c8:0xc9d1db);
    ATMOSPHERE.uAmbientStrength.value=lava?.21:.33;
    ATMOSPHERE.uKeyColor.value.copy(this.key.color);
    ATMOSPHERE.uKeyStrength.value=lava?1.42:1.72;
    ATMOSPHERE.uFillColor.value.copy(this.fill.color);
    ATMOSPHERE.uFillStrength.value=lava?.18:.27;
    ATMOSPHERE.uLavaLight.value=lava?1:0;
  }
  update(camera:THREE.PerspectiveCamera,lavaWorldY:number,elapsed:number):void {
    const lava=this.theme==='lava';
    // The player orbits a physically fixed azimuth. Only the shadow frustum follows vertical climb.
    this.direction.set(.87,lava?.85:1.24,-.48).normalize();
    ATMOSPHERE.uLightDirection.value.copy(this.direction);
    this.target.set(0,camera.position.y,0);
    this.key.target.position.copy(this.target);
    this.key.position.copy(this.target).addScaledVector(this.direction,5750);
    this.fill.target.position.copy(this.target);
    this.fill.position.copy(this.target).addScaledVector(this.fillDirection,5500);
    if(lava){
      const warmth=lavaBounce(camera.position.y,lavaWorldY);
      this.fog.color.setHex(0x423747).lerp(this.warmFog,warmth*.8);
      ATMOSPHERE.uFogColor.value.copy(this.fog.color);
      ATMOSPHERE.uLavaLight.value=.9+.10*Math.sin(elapsed*1.4);
    }
    ATMOSPHERE.uLavaHeight.value=lavaWorldY;
  }
  dispose():void{
    this.key.shadow.dispose();
    this.scene.remove(this.key.target,this.fill,this.fill.target);
    this.scene.fog=null;
  }
}
