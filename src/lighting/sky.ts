import * as THREE from 'three';
import type { TitleCycleSample } from './day_night';
/** Height-based gradient sky dome; procedural placeholder for future cubemap art. */
export class HeightSky {
  private readonly geometry = new THREE.SphereGeometry(1, 32, 24);
  private readonly material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uAltitude: { value: 0 },uCycle:{value:0},
      uLow:{value:new THREE.Vector3()},uHigh:{value:new THREE.Vector3()},uNight:{value:0},
      uSun:{value:new THREE.Vector3()},uMoon:{value:new THREE.Vector3()},uDisk:{value:new THREE.Vector3()} },
    vertexShader: 'varying vec3 vDirection; void main(){vDirection=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `uniform float uAltitude;uniform float uCycle;uniform vec3 uLow;uniform vec3 uHigh;
      uniform float uNight;uniform vec3 uSun;uniform vec3 uMoon;uniform vec3 uDisk;varying vec3 vDirection;
    void main(){
      vec3 d=normalize(vDirection);
      float h=smoothstep(-0.35,0.8,d.y);
      float dusk=smoothstep(12.0,90.0,uAltitude);
      float night=smoothstep(85.0,190.0,uAltitude);
      vec3 low=mix(vec3(.68,.55,.35),vec3(.40,.23,.34),dusk);
      vec3 high=mix(vec3(.16,.35,.43),vec3(.20,.16,.38),dusk);
      low=mix(low,vec3(.11,.15,.25),night); high=mix(high,vec3(.025,.045,.12),night);
      if(uCycle>.5){low=uLow;high=uHigh;night=uNight;}
      vec3 col=mix(low,high,h);
      if(uCycle>.5){
        float horizon=smoothstep(-.002,.004,d.y);
        float facing=max(0.,dot(d,normalize(uSun)));
        float sunVisible=smoothstep(-.14,.045,uSun.y);
        float halo=pow(facing,52.)*.46*sunVisible;
        float disc=smoothstep(.9985,.99895,facing)*horizon;
        col+=uDisk*halo;
        col=mix(col,mix(vec3(1.,.96,.80),vec3(1.,.64,.31),1.-smoothstep(.0,.22,uSun.y)),disc);
        vec3 moonDir=normalize(uMoon);
        float moonFacing=max(0.,dot(d,moonDir));
        float moonDisc=smoothstep(.99965,.99978,moonFacing)*horizon;
        float moonVisible=smoothstep(-.06,.04,uMoon.y);
        vec3 moonRight=normalize(cross(vec3(0.,1.,0.),moonDir));
        vec3 moonUp=cross(moonDir,moonRight);
        vec2 m=vec2(dot(d,moonRight),dot(d,moonUp))/.024;
        float maria=max((1.-smoothstep(.20,.38,length(m-vec2(-.27,.26))))*.33,
                       (1.-smoothstep(.10,.25,length(m-vec2(.36,-.15))))*.22);
        col+=vec3(.12,.21,.40)*pow(moonFacing,220.)*.10*moonVisible;
        col=mix(col,vec3(.70,.82,.93)*(1.-maria),moonDisc);
      }
      vec2 uv=vec2(atan(d.z,d.x)*120.0,d.y*180.0);
      float star=step(.9945,fract(sin(dot(floor(uv),vec2(27.12,91.7)))*43758.5453));
      col+=star*night*smoothstep(.0,.4,d.y)*.45;
      float grain=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453);
      vec3 palette=clamp(floor(col*48.0+grain)/48.0,0.0,1.0);
      vec3 linearColor=mix(palette/12.92,pow((palette+0.055)/1.055,vec3(2.4)),step(vec3(.04045),palette));
      gl_FragColor=vec4(linearColor,1.0);
      #include <colorspace_fragment>
    }`,
  });
  private readonly dome = new THREE.Mesh(this.geometry, this.material);
  private altitude = 0;
  constructor(scene: THREE.Scene) { this.dome.frustumCulled = false; this.dome.renderOrder = -1000; scene.add(this.dome); }
  setVisible(visible: boolean): void { this.dome.visible=visible; }
  setTitleCycle(cycle:TitleCycleSample):void{
    const u=this.material.uniforms;u.uCycle!.value=1;
    (u.uLow!.value as THREE.Vector3).copy(cycle.low);(u.uHigh!.value as THREE.Vector3).copy(cycle.high);
    u.uNight!.value=cycle.night;(u.uSun!.value as THREE.Vector3).copy(cycle.sunDirection);
    (u.uMoon!.value as THREE.Vector3).copy(cycle.moonDirection);
    (u.uDisk!.value as THREE.Vector3).copy(cycle.sunDisk);
  }
  update(camera: THREE.PerspectiveCamera, altitude: number): void {
    this.dome.position.copy(camera.position);
    this.dome.scale.setScalar(camera.far * 0.85);
    this.altitude += (Math.max(0, altitude) - this.altitude) * .055;
    this.material.uniforms.uAltitude!.value = this.altitude;
  }
  dispose(): void { this.dome.removeFromParent(); this.geometry.dispose(); this.material.dispose(); }
}
