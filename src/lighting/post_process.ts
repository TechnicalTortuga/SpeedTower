import { Vector2 } from 'three';
/** A subtle final-screen PSX treatment: ordered dither, palette quantization and vignette.
 * HTML HUD/menu stays sharp because it is composited outside the WebGL canvas.
 */
export const PsxPostShader={
  uniforms:{tDiffuse:{value:null},uResolution:{value:new Vector2(1280,720)}},
  vertexShader:`varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
  fragmentShader:`
    uniform sampler2D tDiffuse;uniform vec2 uResolution;varying vec2 vUv;
    float bayer(vec2 p){vec2 q=mod(floor(p),2.0);return (q.x+2.0*q.y<1.0?0.0:q.x+2.0*q.y<2.0?2.0:q.x+2.0*q.y<3.0?3.0:1.0)/4.0-.375;}
    void main(){
      vec3 c = texture2D(tDiffuse,vUv).rgb;
      float d = bayer(vUv*uResolution);
      vec3 quant = clamp(c+d/42.0,0.0,1.0);
      quant = floor(quant*42.0+.5)/42.0;
      vec2 p = vUv*2.0-1.0;
      float edge = smoothstep(.35,1.65,dot(p,p));
      float vignette = 1.0-.11*edge;
      gl_FragColor = vec4(mix(c,quant,.48)*vignette,1.0);
    }`
};
