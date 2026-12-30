import { pcssPlusGLSL } from './pcss-plus.js'

// The courtyard's merged positions and vertex normals are in world space,
// just as in the camera shader below. Only the light pass insets vertices.
export const casterVertex = /* glsl */ `
uniform vec3 sun;
uniform float casterInset;
void main(){
  vec3 p=position;
  if(casterInset>0.){
    // Degenerate triangles at leaf tips can have zero-length normals.
    vec3 n=normal*inversesqrt(max(dot(normal,normal),1e-12));
    float cosine=dot(n,sun);
    float sine=sqrt(max(0.,1.-cosine*cosine));
    p-=n*(casterInset*sine);
  }
  gl_Position=projectionMatrix*(viewMatrix*vec4(p,1.));
}
`

// The shadow map has a linear depth because our sun camera is orthographic.
// Parameters expressed in metres use the same scale at every map resolution.
export const vertex = /* glsl */ `
attribute vec4 paint;
attribute vec2 ambient;
varying vec3 P, N, tint;
varying vec2 ao;
varying vec3 lightCoord;
flat out int surface;
uniform mat4 lightVP;
void main(){
  P=position;
  N=normal;
  tint=paint.rgb;
  surface=int(paint.a*255.+.5);
  ao=ambient;
  lightCoord=(lightVP*vec4(position,1.)).xyz*.5+.5;
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}
`

export const fullscreen = /* glsl */ `
varying vec2 coord;
void main(){
  coord=uv;
  gl_Position=vec4(position.xy,0.,1.);
}
`

// Separable blur on E[z] and E[z²]. Do not blur the depth before squaring it.
export const gaussian = /* glsl */ `
varying vec2 coord;
uniform sampler2D source;
uniform vec2 stepUV;
uniform float radius;
uniform bool firstPass;
void main(){
  vec2 total=vec2(0.);
  float weight=0.;
  for(int i=-12;i<=12;i++){
    float x=float(i);
    if(abs(x)>radius) continue;
    float w=exp(-3.*x*x/(radius*radius));
    vec2 m=texture2D(source,coord+stepUV*x).rg;
    total+=w*(firstPass ? vec2(m.r,m.r*m.r) : m);
    weight+=w;
  }
  gl_FragColor=vec4(total/weight,0.,1.);
}
`

const shadows = /* glsl */ `
uniform sampler2D depths, moments;
uniform sampler2D nearDepths, midDepths;
uniform mat4 nearVP, midVP;
uniform vec2 mapSpans, splitEnds, blendStarts;
uniform float minRadius;
uniform float resolution, span, rangeZ, bias, receiverBias, pcfRadius, lightRadius, bleed;
uniform bool contactAA;
uniform mat4 lightVP;
uniform int algorithm, reference;
uniform float split;
varying vec3 lightCoord;

float noise(vec2 p){
  return fract(52.982 * fract(dot(p,vec2(.06711056,.00583715))));
}
mat2 spin(float angle){
  float c=cos(angle),s=sin(angle);
  return mat2(c,s,-s,c);
}
// Bilinear interpolation of comparison results, instead of raw depths.
float compareDepth(sampler2D map,vec2 uv,float z,vec2 slope){
  vec2 st=uv*resolution-.5;
  vec2 f=fract(st);
  ivec2 ij=clamp(ivec2(floor(st)),ivec2(0),ivec2(int(resolution)-2));
  vec4 d=vec4(texelFetch(map,ij,0).r,
              texelFetch(map,ij+ivec2(1,0),0).r,
              texelFetch(map,ij+ivec2(0,1),0).r,
              texelFetch(map,ij+ivec2(1,1),0).r);
  // Each of the four bilinear taps has its own texel centre.
  vec2 gradient=slope/resolution;
  vec4 receiver=z-dot(f,gradient)+vec4(0.,gradient,gradient.x+gradient.y);
  vec4 result=step(receiver,d);
  return mix(mix(result.x,result.y,f.x),mix(result.z,result.w,f.x),f.y);
}
// A separable [1,2,1] tent applied to the bilinear visibility field.
// Pair adjacent texels to evaluate the full footprint with four comparisons.
float contactTent(sampler2D map,vec3 q,vec2 slope){
  vec2 f=fract(q.xy*resolution-.5);
  vec2 w=3.-2.*f;
  vec2 lo=((f-1.)/w-f)/resolution;
  vec2 hi=(1.+f/(4.-w)-f)/resolution;
  vec2 a=vec2(hi.x,lo.y), b=vec2(lo.x,hi.y);
  float ll=compareDepth(map,q.xy+lo,q.z+dot(lo,slope),slope);
  float hl=compareDepth(map,q.xy+a,q.z+dot(a,slope),slope);
  float lh=compareDepth(map,q.xy+b,q.z+dot(b,slope),slope);
  float hh=compareDepth(map,q.xy+hi,q.z+dot(hi,slope),slope);
  return mix(mix(hh,lh,w.x*.25),mix(hl,ll,w.x*.25),w.y*.25);
}
// Golden-angle spiral. Correct each tap for the local receiver plane so
// broad filters don't turn a flat, tilted surface into its own occluder.
const mat2 golden=mat2(-.73736888,.67549029,-.67549029,-.73736888);
float filterDisk(sampler2D map,vec3 q,vec2 slope,float radius,vec2 direction){
  float sum=0.;
  const int samples=40;
  for(int i=0;i<samples;i++){
    vec2 delta=direction*(sqrt((float(i)+.5)/float(samples))*radius);
    sum+=compareDepth(map,q.xy+delta,q.z+dot(delta,slope),slope);
    direction=golden*direction;
  }
  return sum/float(samples);
}

${pcssPlusGLSL}

// Both single-map and cascaded modes call the same kernel for a given PCSS
// variant. Search and penumbra radii are projected using the current map width.
float pcss(sampler2D map,vec3 q,vec2 slope,float mapSpan,bool improved){
  if(improved) return pcssPlus(map,q,slope,mapSpan,rangeZ,minRadius);
  float texelBias=.53*dot(abs(slope),vec2(1.))/resolution;
  vec2 direction=spin(noise(gl_FragCoord.xy)*6.283185)*vec2(1.,0.);
  float search=lightRadius*5.5/mapSpan;
  float blockers=0.,separation=0.;
  const int tests=28;
  for(int i=0;i<tests;i++){
    float t=float(i)/float(tests);
    vec2 delta=direction*(search*t*t);
    float z=textureLod(map,q.xy+delta,0.).r;
    float gap=q.z+dot(delta,slope)-z;
    if(gap>texelBias){
      blockers+=1.;
      separation+=max(0.,q.z-z);
    }
    direction=golden*direction;
  }
  float radius=min(search,separation/max(1.,blockers)*rangeZ*lightRadius/mapSpan);
  float texels=radius*resolution;
  if(!contactAA && texels<.45) return compareDepth(map,q.xy,q.z,slope);
  // Blend at the crossover so a moving light cannot switch kernels abruptly.
  if(contactAA && texels<=1.25) return contactTent(map,q,slope);
  float disk=filterDisk(map,q,slope,radius,direction);
  if(contactAA && texels<1.65)
    return mix(contactTent(map,q,slope),disk,smoothstep(1.25,1.65,texels));
  return disk;
}

// The depth range and the light-space axes are common to all three levels.
// Only the projected XY coordinates, filter footprint and plane gradients vary.
float coverage(vec2 uv,float width,float minimum){
  float margin=(.5-max(abs(uv.x-.5),abs(uv.y-.5)))*width;
  float texel=width/resolution;
  float guard=max(lightRadius*5.5,minimum*texel)+2.*texel;
  return smoothstep(guard,guard+.08,margin);
}
vec3 cascadeWeights=vec3(0.);
float cascadedVisibility(vec3 n,vec3 q,vec2 slope,bool improved){
  float viewDepth=-(viewMatrix*vec4(P,1.)).z;
  vec2 fade=1.-smoothstep(blendStarts,splitEnds,vec2(viewDepth));
  vec4 receiver=vec4(P+n*receiverBias,1.);
  vec2 nearUV=(nearVP*receiver).xy*.5+.5;
  vec2 midUV=(midVP*receiver).xy*.5+.5;
  // Account for pixels outside the centered view (e.g. behind the inspector).
  // Blend the resulting visibilities, never raw depths from different grids.
  float minimum=improved ? minRadius : 0.;
  float fine=fade.x*coverage(nearUV,mapSpans.x,minimum);
  float medium=(1.-fine)*fade.y*coverage(midUV,mapSpans.y,minimum);
  cascadeWeights=vec3(fine,medium,max(0.,1.-fine-medium));
  float visibilitySum=0.;
  if(fine>0.)
    visibilitySum+=fine*pcss(nearDepths,vec3(nearUV,q.z),
                            slope*(mapSpans.x/span),mapSpans.x,improved);
  if(medium>0.)
    visibilitySum+=medium*pcss(midDepths,vec3(midUV,q.z),
                              slope*(mapSpans.y/span),mapSpans.y,improved);
  if(cascadeWeights.z>0.)
    visibilitySum+=cascadeWeights.z*pcss(depths,q,slope,span,improved);
  return visibilitySum;
}

float visibility(vec3 n){
  int mode=gl_FragCoord.x<split ? reference : algorithm;
  if(mode==0) return 1.;
  // Move the receiver in world space along its geometric normal. The
  // orthographic transform maps this displacement to UV and depth together.
  vec3 projectedNormal=mat3(lightVP)*n;
  vec3 q=lightCoord+projectedNormal*(.5*receiverBias);
  if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.)))) return 1.;
  vec3 ln=projectedNormal*vec3(span,span,rangeZ);
  float safeZ=ln.z<0.?min(-.22,ln.z):max(.22,ln.z);
  vec2 slope=-ln.xy/safeZ*span/rangeZ;
  q.z-=bias/rangeZ;
  bool improved=mode==5||mode==6;
  if(mode==5||mode==7) return cascadedVisibility(n,q,slope,improved);
  if(mode==3||mode==6) return pcss(depths,q,slope,span,improved);
  float texelBias=.53*dot(abs(slope),vec2(1.))/resolution;
  if(mode==1||mode==4)q.z-=texelBias;
  if(mode==1) return step(q.z,texture2D(depths,q.xy).r);
  if(mode==4){
    vec2 m=texture2D(moments,q.xy).rg;
    float variance=max(m.y-m.x*m.x,.00000006);
    float d=max(0.,q.z-m.x);
    float probability=variance/(variance+d*d);
    return clamp((probability-bleed)/(1.-bleed),0.,1.);
  }
  vec2 direction=spin(noise(gl_FragCoord.xy)*6.283185)*vec2(1.,0.);
  return filterDisk(depths,q,slope,pcfRadius/resolution,direction);
}
`

export const fragment = /* glsl */ `
varying vec3 P, N, tint;
varying vec2 ao;
flat in int surface;
uniform vec3 sun;
uniform sampler2D paving, pavingNormal, wall, wallNormal;
uniform int viewMode;
${shadows}

vec3 normalMapped(vec3 normal,vec3 sampleN,float strength,vec2 uv){
  vec3 t=normalize(dFdx(P)*dFdy(uv.y)-dFdy(P)*dFdx(uv.y));
  vec3 b=normalize(-dFdx(P)*dFdy(uv.x)+dFdy(P)*dFdx(uv.x));
  vec3 g=(sampleN*2.-1.)*strength;
  float handed=sign(dFdx(uv.x)*dFdy(uv.y)-dFdy(uv.x)*dFdx(uv.y));
  return normalize(normal+handed*(g.x*t+g.y*b));
}
void main(){
  vec3 n=normalize(N);
  if(!gl_FrontFacing) n=-n;
  // Bias and receiver-plane correction must follow the actual triangle.
  // Smooth shading normals alone lead to stippling on bevels and curved pots.
  vec3 geometricNormal=normalize(cross(dFdx(P),dFdy(P)));
  float shadow=visibility(geometricNormal);
  if(viewMode==1){
    gl_FragColor=vec4(vec3(shadow),1.);
    return;
  }
  vec3 color=tint;
  vec3 view=normalize(cameraPosition-P);
  float strength=.052,gloss=24.;
  if(surface==1){
    vec2 uv=P.xz/3.65+vec2(.25,.24);
    color*=texture2D(paving,uv).rgb/vec3(.64,.58,.51);
    n=normalMapped(n,texture2D(pavingNormal,uv).xyz,.78,uv);
  }else{
    vec3 a=abs(n);
    vec2 uv=(a.y>max(a.x,a.z)?P.xz:(a.x>a.z?P.zy:P.xy))/1.96;
    vec3 detail=texture2D(wall,uv).rgb/vec3(.875,.796,.675);
    color*=mix(vec3(1.),detail,surface==0?1.18:.34);
    if(surface==0){
      n=normalMapped(n,texture2D(wallNormal,uv).xyz,.42,uv);
    }else if(surface==2){
      gloss=43.;
      strength=.14;
    }else if(surface==3){
      gloss=72.;
      strength=.65;
    }else if(surface==5){
      strength=.11;
    }
  }
  vec3 albedo=pow(max(color,vec3(.001)),vec3(2.2));
  float lambert=max(0.,dot(n,sun));
  float shine=pow(max(0.,dot(n,normalize(view+sun))),gloss)*strength;
  float openness=smoothstep(-.18,.76,sun.y);
  vec3 light=mix(vec3(1.75,.79,.32),vec3(1.43,1.22,.98),openness);
  float localOcclusion=pow(ao.r,2.04);
  vec3 sky=vec3(.165,.226,.36)*ao.g;
  vec3 bounce=vec3(.242,.176,.119)*(.72-.37*n.y);
  vec3 indirect=localOcclusion*(sky+bounce)*(.72+.28*openness);
  vec3 direct=light*shadow*(lambert*albedo+shine*min(1.,lambert*5.));
  vec3 rgb=indirect*albedo+direct;
  // A soft shoulder preserves highlights on white marble and light stone.
  vec3 hot=max(rgb-.58,vec3(0.));
  rgb=min(vec3(.58),rgb)+.47*hot/(.47+hot);
  float haze=smoothstep(8.,28.,length(P-cameraPosition));
  rgb=mix(rgb,vec3(.64,.75,.85),haze*.29);
  vec3 displayColor=pow(max(rgb,vec3(0.)),vec3(.454545));
  if(viewMode==3){
    vec3 tintColor=mat3(vec3(.24,.90,.73),vec3(1.,.66,.22),vec3(.47,.60,1.))*cascadeWeights;
    displayColor=mix(displayColor,tintColor,.52);
  }
  gl_FragColor=vec4(displayColor,1.);
}
`

export const skyFragment = /* glsl */ `
varying vec2 coord;
uniform mat4 invProjection,world;
uniform sampler2D coast;
uniform vec3 sun;
void main(){
  vec4 p=invProjection*vec4(2.*coord-1.,1.,1.);
  vec3 d=normalize(mat3(world)*p.xyz);
  float u=atan(d.x,-d.z)*.63661977+.66;
  float v=asin(d.y)*1.56+.445;
  // The high cornice view sees past the bottom of the coastal panorama.
  // Compress the water gradually instead of stretching its last row.
  float sampleV=v<.15 ? .15*exp((v-.15)/.15) : v;
  vec3 col=texture2D(coast,vec2(u,sampleV)).rgb;
  col=mix(col,vec3(.36,.62,.86),smoothstep(.91,1.18,v));
  col=mix(col,vec3(.075,.33,.43),1.-smoothstep(-.20,.055,v));
  float glow=max(0.,dot(d,sun));
  col+=vec3(1.,.83,.62)*(.14*pow(glow,12.)+.73*pow(glow,80.));
  gl_FragColor=vec4(col*.95+.04,1.);
}
`
