varying vec2 vUv;
varying vec3 vEffectPosition;
void main(){
  vUv=uv;
  vec4 world=modelMatrix*vec4(position,1.0);
  vEffectPosition=world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}
