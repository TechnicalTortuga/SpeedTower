varying vec3 vNormal;
varying vec3 vColor;
varying vec3 vWorldPosition;
uniform sampler2D uStone;
uniform sampler2D uWood;
uniform sampler2D uMetal;
uniform float uSynthwave;
uniform float uBeat;
uniform vec3 uTorchPositions[6];
uniform float uTorchStrengths[6];
vec3 tri(sampler2D tex, vec3 p, vec3 n) {
  vec3 w = pow(abs(n), vec3(6.0)); w /= max(.001, w.x+w.y+w.z);
  return texture2D(tex,p.yz).rgb*w.x + texture2D(tex,p.xz).rgb*w.y + texture2D(tex,p.xy).rgb*w.z;
}
float cellGrid(vec2 uv,float width) {
  vec2 d=abs(fract(uv+.5)-.5);
  vec2 aa=max(fwidth(uv),vec2(.001));
  vec2 g=1.0-smoothstep(vec2(width),vec2(width)+aa,d);
  return max(g.x,g.y)*(1.-smoothstep(.25,.9,max(aa.x,aa.y)));
}
vec3 toLinear(vec3 c) {
  return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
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
  vec3 torchLight=vec3(0.0);
  for(int i=0;i<6;i++){
    vec3 delta=uTorchPositions[i]-vWorldPosition;
    float dist=length(delta);
    float falloff=max(0.0,1.0-dist/950.0);
    float facing=max(.28,dot(normal,delta/max(dist,1.0)));
    torchLight += vec3(1.0,.43,.13)
      * falloff*falloff*facing*uTorchStrengths[i];
  }
  vec3 shaded = mix(vec3(.13), material, .85) * vColor * (vec3(ambient + diffuse * 0.85 + rim)+torchLight);
  // Preserve the existing colour coding for red hazards, one-way platforms and ladder wood.
  if(uSynthwave>.5 && max(vColor.r,max(vColor.g,vColor.b))-min(vColor.r,min(vColor.g,vColor.b)) < .16) {
    vec2 radial=normalize(vWorldPosition.xz);
    float angle=atan(vWorldPosition.z,vWorldPosition.x)*50.0/6.2831853;
    float depth=length(vWorldPosition.xz)/200.0;
    // Match the cylindrical surfaces; radial end faces use depth instead of a constant angle.
    vec2 cells=abs(normal.y)>.6 ? vec2(angle,depth) :
      vec2(abs(dot(normal.xz,radial))>.65 ? angle : depth,vWorldPosition.y/200.0);
    float edge=cellGrid(cells,.028);
    float glow=cellGrid(cells,.10+uBeat*.012)*(.25+uBeat*.06);
    vec3 base=mix(vec3(.075,.16,.25),vec3(.15,.31,.40),max(0.,normal.y));
    vec3 neon=mix(vec3(.30,.95,1.),vec3(.43,1.,1.),uBeat*.8);
    vec3 cyber=mix(base,neon,clamp(edge*(.9+uBeat*.08)+glow,0.,1.));
    shaded=toLinear(cyber)*(vec3(.88+diffuse*.25)+torchLight*.30);
  }
  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
