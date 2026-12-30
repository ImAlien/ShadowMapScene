// q is the biased receiver in one orthographic shadow map (UV, depth).
// slope is d(depth)/d(UV). Distances along the light stay in metres until
// projection, so the estimated physical penumbra is shared across cascades.
export const pcssPlusGLSL = /* glsl */ `
// A disk of radius r has variance r²/4 on each axis. Match this variance
// with a deterministic separable kernel for small penumbrae. At r=2 the
// weights are [1,4,6,4,1]/16. Interpolation adds one endpoint per axis.
float plusContact(sampler2D map, vec3 q, vec2 slope, float radius){
  float variance=.25*radius*radius;
  float inner=min(.25,.5*variance);
  float outer=max(0.,(variance-2.*inner)*.125);
  float center=1.-2.*(outer+inner);
  float k[7]=float[7](0.,outer,inner,center,inner,outer,0.);
  vec2 st=q.xy*resolution-.5;
  ivec2 origin=ivec2(floor(st))-ivec2(2);
  vec2 f=fract(st);
  ivec2 limit=ivec2(int(resolution)-1);
  vec2 dz=slope/resolution;
  float sum=0.;
  for(int j=0;j<6;j++){
    float wy=mix(k[j+1],k[j],f.y);
    float row=0.;
    for(int i=0;i<6;i++){
      ivec2 uv=clamp(origin+ivec2(i,j),ivec2(0),limit);
      float receiver=q.z+dot(vec2(uv)-st,dz);
      float visible=step(receiver,texelFetch(map,uv,0).r);
      row+=mix(k[i+1],k[i],f.x)*visible;
    }
    sum+=wy*row;
  }
  return sum;
}

// Compare first, interpolate afterwards. Each comparison uses the depth
// of the receiver plane at the corresponding texel centre.
float plusBilinear(sampler2D map, vec2 uv, float z, vec2 dz){
  vec2 st=clamp(uv*resolution-.5,vec2(0.),vec2(resolution-1.));
  ivec2 ij=min(ivec2(st),ivec2(int(resolution)-2));
  vec2 f=st-vec2(ij);
  vec4 d=vec4(texelFetch(map,ij,0).r,
              texelFetch(map,ij+ivec2(1,0),0).r,
              texelFetch(map,ij+ivec2(0,1),0).r,
              texelFetch(map,ij+ivec2(1,1),0).r);
  vec4 receiver=z-dot(f,dz)+vec4(0.,dz,dz.x+dz.y);
  vec4 v=step(receiver,d);
  return mix(mix(v.x,v.y,f.x),mix(v.z,v.w,f.x),f.y);
}

float pcssPlus(sampler2D map, vec3 q, vec2 slope, float mapSpan, float mapRange,
               float minRadiusTexels){
  float texelsPerMetre=lightRadius*resolution/mapSpan;
  float search=max(minRadiusTexels,5.5*texelsPerMetre);
  vec2 st=q.xy*resolution-.5;
  vec2 dz=slope/resolution;
  vec2 direction=spin(noise(gl_FragCoord.xy)*6.283185)*vec2(1.,0.);
  float total=0.,weight=0.;
  const int probes=28;
  for(int i=0;i<probes;i++){
    float t=float(i)/float(probes);
    vec2 samplePos=st+direction*(search*t*t);
    ivec2 uv=ivec2(clamp(floor(samplePos+.5),vec2(0.),vec2(resolution-1.)));
    float depth=texelFetch(map,uv,0).r;
    vec2 delta=vec2(uv)-st;
    float gap=q.z-depth;
    // Reject the receiver itself using its exact local plane. Then test
    // the blocker against the cone at its actual depth, with a one-texel
    // transition at the rim to avoid sudden jumps as the light moves.
    if(gap>0. && gap+dot(delta,dz)>1e-6){
      float distanceM=gap*mapRange;
      float cone=max(minRadiusTexels,distanceM*texelsPerMetre);
      float w=smoothstep(-.5,.5,cone-length(delta));
      total+=w*distanceM;
      weight+=w;
    }
    direction=golden*direction;
  }
  float blocker=min(5.5,total/max(1.,weight));
  float physicalRadius=blocker*texelsPerMetre;
  float radius=max(minRadiusTexels,physicalRadius);
  float contact=0.,disk=0.;
  if(radius<2.4) contact=plusContact(map,q,slope,radius);

  // In wide penumbrae compare towards the source on a cone. Limit the
  // depth advance to a quarter of the gap to avoid losing close blockers.
  // A user-specified minimum footprint alone must not increase the bias.
  if(radius>2.){
    float coneDepth=blocker/mapRange;
    float coneWeight=smoothstep(2.,4.,physicalRadius);
    const int taps=40;
    for(int i=0;i<taps;i++){
      float r=sqrt((float(i)+.5)/float(taps));
      vec2 offset=direction*(r*radius);
      float plane=dot(dz,offset);
      float cone=-min(.25,r)*coneDepth;
      float z=q.z+mix(plane,min(plane,cone),coneWeight);
      disk+=plusBilinear(map,q.xy+offset/resolution,z,dz);
      direction=golden*direction;
    }
    disk/=float(taps);
  }
  return mix(contact,disk,smoothstep(2.,2.4,radius));
}
`
