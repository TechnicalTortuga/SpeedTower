import * as THREE from 'three';
import { BLOCK_SIZE } from '../shared/constants';
import { createShaderMaterial } from './shaders';

type PortalKind = 'start' | 'exit';
const COLORS: Record<PortalKind, number> = { start: 0x4f6bff, exit: 0x21f3ff };

/** Oval energy windows with a circulating rim and a translucent swirling interior. */
export class PortalEffect {
  private readonly face = new THREE.PlaneGeometry(2 * BLOCK_SIZE, 2 * BLOCK_SIZE);
  private readonly rim = new THREE.TorusGeometry(.75 * BLOCK_SIZE, .045 * BLOCK_SIZE, 8, 80);
  private readonly materials = {} as Record<PortalKind, THREE.ShaderMaterial>;
  private readonly rimMaterials = {} as Record<PortalKind, THREE.MeshBasicMaterial>;

  constructor() {
    for (const kind of ['start', 'exit'] as const) {
      const material = createShaderMaterial({
        vertexColors: false, transparent: true, side: THREE.DoubleSide,
        uniforms: { uPortalColor: { value: new THREE.Color(COLORS[kind]) } },
        vertexShader: `varying vec2 vUv;
          void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
        fragmentShader: `uniform vec3 uPortalColor; varying vec2 vUv;
          void main(){
            vec2 p=vUv*2.0-1.0;
            float r=length(p), a=atan(p.y,p.x);
            if(r>.98)discard;
            float swirl=sin(a*5.0-r*19.0+uTime*2.7);
            float filaments=pow(max(0.0,sin(a*17.0+r*29.0-uTime*6.0)),6.0);
            float rim=exp(-pow((r-.75)*35.0,2.0));
            float halo=exp(-pow((r-.75)*9.0,2.0));
            float interior=(1.0-smoothstep(.64,.75,r));
            float flow=(.5+.5*swirl)*(.35+.65*r);
            vec3 deep=mix(vec3(.006,.009,.025),uPortalColor*.22,flow);
            vec3 color=deep*interior+uPortalColor*(halo*.35+rim*(1.3+filaments));
            color+=vec3(.75,.88,1.0)*rim*filaments*.6;
            float alpha=interior*.68+halo*.35+rim*.65;
            alpha*=1.0-smoothstep(.88,.98,r);
            gl_FragColor=vec4(color,clamp(alpha,0.0,.96));
            #include <colorspace_fragment>
          }`,
      });
      material.depthWrite=false;
      material.forceSinglePass=true;
      this.materials[kind]=material;
      this.rimMaterials[kind]=new THREE.MeshBasicMaterial({color:COLORS[kind]});
    }
  }

  create(kind: PortalKind): THREE.Group {
    const group=new THREE.Group();
    group.name=kind==='start'?'Start portal':'Exit portal';
    group.scale.set(.68,1.3,1);
    const face=new THREE.Mesh(this.face,this.materials[kind]);
    face.renderOrder=2;
    const rim=new THREE.Mesh(this.rim,this.rimMaterials[kind]);
    rim.position.z=2;
    group.add(face,rim);
    return group;
  }

  dispose(): void {
    this.face.dispose();this.rim.dispose();
    for(const kind of ['start','exit'] as const){this.materials[kind].dispose();this.rimMaterials[kind].dispose();}
  }
}
