uniform vec3 uEffectColor;
uniform float uStrength;
uniform float uMode;
varying vec2 vUv;
varying vec3 vEffectPosition;
void main(){
  float phase=uTime*0.85 + dot(vEffectPosition.xz,vec2(.0017,.0013));
  float alpha=0.0;
  if(uMode<0.5){
    float radius=length(vUv*2.0-1.0);
    float wave=fract(radius*2.0-phase);
    float ring=smoothstep(.68,.86,wave)*(1.0-smoothstep(.89,.99,wave));
    float edge=smoothstep(.35,.55,radius)*(1.0-smoothstep(.89,1.0,radius));
    alpha=(ring*.75+0.14)*edge;
  } else {
    float heightFade=(1.0-smoothstep(.04,1.0,vUv.y));
    float stripes=pow(max(0.0,sin(vUv.x*37.7 + vUv.y*7.0+phase*2.4)),4.0);
    float flow=fract(vUv.y*2.0-phase);
    float wisps=smoothstep(.48,.74,flow)*(1.0-smoothstep(.84,.99,flow));
    alpha=(.09+stripes*wisps*.54)*heightFade;
  }
  if(alpha<.005)discard;
  gl_FragColor=vec4(uEffectColor,alpha*uStrength);
  #include <colorspace_fragment>
}
