varying vec3 vNormal;
varying vec3 vColor;
varying vec3 vWorldPosition;
uniform sampler2D uStone;
uniform sampler2D uWood;
uniform sampler2D uMetal;
vec3 tri(sampler2D tex, vec3 p, vec3 n) {
  vec3 w = pow(abs(n), vec3(6.0)); w /= max(.001, w.x+w.y+w.z);
  return texture2D(tex,p.yz).rgb*w.x + texture2D(tex,p.xz).rgb*w.y + texture2D(tex,p.xy).rgb*w.z;
}
void main() {
  vec3 normal = normalize(vNormal);
  vec3 light = normalize(uLightDirection);
  float diffuse = max(dot(normal, light), 0.0);
  float ambient = 0.58;
  vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);
  float rim = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0) * 0.08;
  vec3 p = vWorldPosition / 400.0;
  vec3 material = tri(uStone,p,normal);
  // Existing mesher colours distinguish ladder wood and coloured gameplay geometry.
  if(vColor.r > vColor.g && vColor.g > vColor.b * 1.5)
    material=tri(uWood,p,normal);
  else if(max(vColor.r,max(vColor.g,vColor.b))-min(vColor.r,min(vColor.g,vColor.b)) > .2)
    material=tri(uMetal,p,normal);
  vec3 shaded = mix(vec3(.13), material, .85) * vColor * (ambient + diffuse * 0.85 + rim);
  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
