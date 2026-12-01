#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vNormal;
varying vec3 vColor;
varying vec3 vWorldPosition;
void main() {
  vNormal = normalize(mat3(modelMatrix) * normal);
  vColor = color;
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPosition.xyz;
  vec3 transformedNormal=normalize(normalMatrix*normal);
  vec4 mvPosition=viewMatrix*worldPosition;
  #include <shadowmap_vertex>
  gl_Position = projectionMatrix * mvPosition;
}
