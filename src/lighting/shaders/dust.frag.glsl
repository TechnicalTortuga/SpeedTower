uniform sampler2D uDustAtlas;
varying vec3 vTint;
varying float vProgress;
void main(){
  if(vProgress>=1.0)discard;
  float frame=min(3.0,floor(vProgress*4.0));
  // Each point is one 8x8 hand-shaped sprite, sampled at texel centers.
  vec2 pixel=(floor(clamp(gl_PointCoord,0.0,0.9999)*8.0)+0.5)/8.0;
  vec4 puff=texture2D(uDustAtlas,vec2((frame+pixel.x)/4.0,1.0-pixel.y));
  if(puff.a<0.5)discard;
  float fade=ceil((1.0-vProgress)*4.0)/4.0;
  gl_FragColor=vec4(vTint*puff.rgb,0.88*fade);
  #include <colorspace_fragment>
}
