export const vertex = `#version 300 es
precision highp float;
uniform mat3 transform;
uniform vec4 tile;
uniform vec2 uvScale;
out vec2 uv;
void main(){
  vec2 p=vec2(gl_VertexID & 1,gl_VertexID >> 1);
  uv=p*uvScale;
  gl_Position=vec4((transform*vec3(tile.xy+p*tile.zw,1.)).xy,0.,1.);
}`
export const screen = `#version 300 es
precision highp float;
uniform sampler2D image;
in vec2 uv;
out vec4 result;
void main(){
  vec4 color=texture(image,uv);
  result=color;
}`
export const compose = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform sampler2D backdrop;
uniform float opacity;
uniform int mode;
in vec2 uv;
out vec4 result;
float lum(vec3 c){return dot(c,vec3(.3,.59,.11));}
float sat(vec3 c){return max(max(c.r,c.g),c.b)-min(min(c.r,c.g),c.b);}
vec3 setLum(vec3 c,float value){
  c+=value-lum(c);
  float lo=min(min(c.r,c.g),c.b),hi=max(max(c.r,c.g),c.b);
  if(lo<0.)c=value+(c-value)*value/max(value-lo,.00001);
  if(hi>1.)c=value+(c-value)*(1.-value)/max(hi-value,.00001);
  return c;
}
vec3 setSat(vec3 c,float value){
  float s=sat(c);
  return s==0.?vec3(0.):(c-min(min(c.r,c.g),c.b))*value/s;
}
float component(float b,float s){
  if(mode==1)return b*s;
  if(mode==2)return b+s-b*s;
  if(mode==3)return b<=.5?2.*b*s:1.-2.*(1.-b)*(1.-s);
  if(mode==4)return min(b,s);
  if(mode==5)return max(b,s);
  if(mode==6)return b<=0.?0.:(s>=1.?1.:min(1.,b/(1.-s)));
  if(mode==7)return b>=1.?1.:(s<=0.?0.:1.-min(1.,(1.-b)/s));
  if(mode==9)return s<=.5?2.*b*s:1.-2.*(1.-b)*(1.-s);
  if(mode==10){
    float d=b<=.25?((16.*b-12.)*b+4.)*b:sqrt(b);
    return s<=.5?b-(1.-2.*s)*b*(1.-b):b+(2.*s-1.)*(d-b);
  }
  if(mode==11)return abs(b-s);
  if(mode==12)return b+s-2.*b*s;
  return s;
}
void main(){
  vec4 source=texture(image,uv), base=texture(backdrop,uv);
  float sa=source.a*opacity,ba=base.a;
  if(mode==8){result=min(vec4(1.),base+vec4(source.rgb*sa,sa));return;}
  vec3 b=ba>0.?base.rgb/ba:vec3(0.),s=source.rgb;
  vec3 blend=vec3(component(b.r,s.r),component(b.g,s.g),component(b.b,s.b));
  if(mode==13)blend=setLum(setSat(s,sat(b)),lum(b));
  if(mode==14)blend=setLum(setSat(b,sat(s)),lum(b));
  if(mode==15)blend=setLum(s,lum(b));
  if(mode==16)blend=setLum(b,lum(s));
  result=vec4(base.rgb*(1.-sa)+s*sa*(1.-ba)+blend*ba*sa,sa+ba*(1.-sa));
}`
