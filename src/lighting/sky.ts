import * as THREE from 'three';
/** Height-based gradient sky dome; procedural placeholder for future cubemap art. */
export class HeightSky {
  private readonly geometry = new THREE.SphereGeometry(1, 32, 24);
  private readonly material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uAltitude: { value: 0 } },
    vertexShader: 'varying vec3 vDirection; void main(){vDirection=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `uniform float uAltitude; varying vec3 vDirection;
    void main(){
      vec3 d=normalize(vDirection);
      float h=smoothstep(-0.35,0.8,d.y);
      float dusk=smoothstep(12.0,90.0,uAltitude);
      float night=smoothstep(85.0,190.0,uAltitude);
      vec3 low=mix(vec3(.68,.55,.35),vec3(.40,.23,.34),dusk);
      vec3 high=mix(vec3(.16,.35,.43),vec3(.20,.16,.38),dusk);
      low=mix(low,vec3(.11,.15,.25),night); high=mix(high,vec3(.025,.045,.12),night);
      vec3 col=mix(low,high,h);
      vec2 uv=vec2(atan(d.z,d.x)*120.0,d.y*180.0);
      float star=step(.9975,fract(sin(dot(floor(uv),vec2(27.12,91.7)))*43758.5453));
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
  update(camera: THREE.PerspectiveCamera, altitude: number): void {
    this.dome.position.copy(camera.position);
    this.dome.scale.setScalar(camera.far * 0.85);
    this.altitude += (Math.max(0, altitude) - this.altitude) * .055;
    this.material.uniforms.uAltitude!.value = this.altitude;
  }
  dispose(): void { this.dome.removeFromParent(); this.geometry.dispose(); this.material.dispose(); }
}
