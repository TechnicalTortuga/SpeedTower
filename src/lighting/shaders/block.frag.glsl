varying vec3 vNormal;
varying vec3 vColor;
varying vec3 vWorldPosition;

void main() {
  vec3 normal = normalize(vNormal);
  vec3 light = normalize(uLightDirection);
  float diffuse = max(dot(normal, light), 0.0);
  float ambient = 0.35;

  vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);
  float rim = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0) * 0.08;
  float shimmer = 0.02 * sin(uTime * 2.0 + vWorldPosition.y);

  vec3 shaded = vColor * (ambient + diffuse * 0.75 + rim + shimmer);
  gl_FragColor = vec4(shaded, 1.0);
}
