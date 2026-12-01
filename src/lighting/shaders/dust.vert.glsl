uniform float uViewportHeight;
attribute float aDustSize;
attribute float aDustProgress;
varying vec3 vTint;
varying float vProgress;
void main(){
  vTint=color;
  vProgress=aDustProgress;
  vec4 viewPosition=modelViewMatrix*vec4(position,1.0);
  gl_Position=projectionMatrix*viewPosition;
  float projected=aDustSize*uViewportHeight*projectionMatrix[1][1]
    / max(1.0,-2.0*viewPosition.z);
  // Quantize the point size so the small atlas reads as chunky pixels.
  gl_PointSize=clamp(floor(projected/4.0+0.5)*4.0,4.0,24.0);
}
