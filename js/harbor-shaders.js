const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;
const NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
`;

// ---------- clouds and drifting smoke, lit from inside by whatever is bursting. Drawn at a quarter of the size. ----------
export const CLOUD_FS = `${HEAD}
in vec2 v_uv; out vec4 o;
uniform vec2 u_res; uniform float u_time,u_hz,u_unit,u_party;
uniform vec4 u_l[6]; uniform vec3 u_lc[6];   // x, y, reach, strength
${NOISE}
const mat2 M=mat2(.80,.60,-.60,.80);
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=M*p*2.03+11.3; a*=.5; } return s; }
float body(vec2 p){ // how thick the cloud is here
  vec2 q=vec2(p.x*1.05,p.y*2.1)+vec2(u_time*.022,0.);
  float w=vnoise(q*1.3+4.), d=fbm(q+vec2(w*.9,w*.5-u_time*.012));
  return d;
}
void main(){
  vec2 p=vec2(v_uv.x,1.-v_uv.y)*u_res, c=(p-vec2(u_res.x*.5,u_hz))/u_unit;
  float up=clamp(-c.y,0.,3.);
  if(p.y>u_hz+4.){ o=vec4(0.); return; }
  float cover=mix(.60,.44,smoothstep(1.5,.15,up))-.05*u_party;
  float d=body(c), thick=smoothstep(cover,cover+.30,d);
  thick*=smoothstep(2.4,.9,up)*.75+.25;
  // from below, the warm city; from above, a little moonlight on the upper edges
  float over=body(c+vec2(.05,-.09)), rim=clamp((d-over)*3.2,0.,1.);
  vec3 lit=vec3(.230,.112,.056)*exp(-up*3.0)*(.45+.55*u_party)+vec3(.0125,.0200,.0420)+vec3(.040,.062,.115)*rim;
  vec3 air=vec3(0.);
  for(int i=0;i<6;i++){
    if(u_l[i].w<=.002) continue;
    vec2 v=(u_l[i].xy-p)/u_unit; float r=length(v), reach=u_l[i].z/u_unit;
    float fall=u_l[i].w/(1.+pow(r/(reach*.9),2.)*2.6);
    float shade=exp(-max(body(c+v/max(r,.001)*min(r,.13))-cover,0.)*4.2);  // thinner towards the light, brighter here
    lit+=u_lc[i]*fall*shade*.74; air+=u_lc[i]*fall*.016;
  }
  o=vec4(lit*thick+air, thick*.86);
}`;

export const SKY_FS = `${HEAD}
in vec2 v_uv; out vec4 o;
uniform vec2 u_res; uniform float u_time,u_hz,u_unit; uniform sampler2D u_glow,u_cloud;
${NOISE}
void main(){
  vec2 p=vec2(v_uv.x,1.-v_uv.y)*u_res; float h=clamp(p.y/u_hz,0.,1.);
  vec3 c=mix(vec3(.0040,.0075,.0250),vec3(.0120,.0380,.0820),pow(h,1.5));
  c+=vec3(.050,.034,.030)*pow(h,7.);
  for(int k=0;k<2;k++){ // two depths of stars
    float s=k==0?19.:34.; vec2 g=p/s; vec2 id=floor(g); float r=h21(id+3.7+float(k)*9.);
    vec2 sp=fract(g)-.5-(vec2(h21(id+1.3),h21(id+8.1))-.5)*.8; float q=h21(id+5.);
    c+=step(.76,r)*exp(-dot(sp,sp)*s*s*(k==0?2.6:1.1))*(.16+.9*q*q)*(.72+.28*sin(u_time*(1.+q*2.)+r*90.))*mix(vec3(.62,.75,1.),vec3(1.,.86,.68),step(.7,q))*(1.-h*.75);
  }
  vec4 cl=texture(u_cloud,v_uv);
  c=c*(1.-cl.a)+cl.rgb+texture(u_glow,v_uv).rgb;
  o=vec4(c,1.);
}`;

// ---------- the city: modelled and path-traced in Blender once, relit here by every firework ----------
// One picture holds three: its own lights; its answer to light from the left, middle and right; coverage and distance.
export const TOWN_VS = `${HEAD}
uniform vec2 u_res; uniform vec4 u_rect; out vec2 v_q; // centre x, waterline, px per plate height, zoom
void main(){ vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1); float H=u_rect.z*u_rect.w;
  vec2 p=vec2(q.x*u_res.x,u_rect.y-H*(1.-q.y)); v_q=vec2((p.x-u_rect.x)/H,q.y);
  gl_Position=vec4(p.x/u_res.x*2.-1.,1.-p.y/u_res.y*2.,0.,1.); }`;
export const TOWN_FS = `${HEAD}
in vec2 v_q; out vec4 o;
uniform sampler2D u_tex; uniform vec3 u_amb,u_from[3]; uniform float u_time,u_party,u_span,u_pan; uniform vec2 u_size;
${NOISE}
vec3 plate(vec2 q,float k){ float e=2.5/u_size.y; return texture(u_tex,vec2(.5+q.x/u_span,(k+clamp(q.y,e*3.,1.-e*3.))/3.)).rgb; }
vec3 lin(vec3 c){ return c*c*(.25+.75*c); }
void main(){
  vec2 q=v_q; if(abs(q.x)>u_span*.5){ o=vec4(0.); return; }
  float far=plate(q,2.).g; q.x+=u_pan*(.55-far);           // near towers slide past far ones
  vec3 k=plate(q,2.); float a=k.r; far=k.g;
  vec3 own=lin(plate(q,0.))*1.9, back=lin(plate(q,1.))*.62;
  vec2 cell=floor(q*vec2(150.,110.)); float r=h21(cell);
  own*=1.-.6*step(.955,r)*step(0.,sin(u_time*(.5+r*1.7)+r*70.));
  vec3 c=own*(.86+.30*u_party); vec3 l=u_from[0]*back.r+u_from[1]*back.g+u_from[2]*back.b; c+=l/(1.+.85*max(l.r,max(l.g,l.b)));   // pale walls keep their windows
  vec3 haze=vec3(.010,.018,.036)+vec3(.020,.011,.006)*u_party+u_amb*.030;
  float mist=clamp(far*far*1.05+.30*exp(-(1.-q.y)*7.)*(.35+far),0.,.82);   // air thickens with distance and near the water
  c=mix(c,haze*a,mist);
  o=vec4(c,a);
}`;

// ---------- final picture: above, the sky; below, moving water that mirrors it ----------
export const OUT_FS = `${HEAD}
in vec2 v_uv; out vec4 o;
uniform sampler2D u_scene,u_bloom; uniform vec2 u_res; uniform float u_time,u_hz,u_fade,u_unit;
uniform vec3 u_cam; uniform vec4 u_ring;
${NOISE}
vec3 at(sampler2D t,vec2 p){ return texture(t,vec2(p.x/u_res.x,1.-p.y/u_res.y)).rgb; }
float swell(vec2 w){ return vnoise(w+vec2(u_time*.22,u_time*.75))*.42+vnoise(w*mat2(.92,.39,-.39,.92)*2.3+vec2(-u_time*.5,u_time*1.25))*.33+vnoise(w*mat2(.88,-.47,.47,.88)*5.1+vec2(u_time*.7,u_time*2.1))*.25; }
void main(){
  vec2 p=vec2(v_uv.x,1.-v_uv.y)*u_res; vec3 c;
  vec2 pin=vec2(u_res.x*.5,u_hz); p=pin+(p-pin)/u_cam.z+u_cam.xy;
  float dy=p.y-u_hz;
  if(dy<0.){
    if(u_ring.w>.05){ vec2 d=p-u_ring.xy; float l=max(length(d),1.), g=(l-u_ring.z)/(u_unit*.055); p-=d/l*u_ring.w*exp(-g*g); p.y=min(p.y,u_hz-1.); }
    c=at(u_scene,p)+at(u_bloom,p)*.60; }
  else {
    float n=dy/u_unit, z=1./(n+.035);                       // z: how far away this bit of water is
    vec2 w=vec2((p.x-pin.x)/u_unit*(z*1.5+7.), z*2.4-n*30.);
    float e=.16, h=swell(w), sx=swell(w+vec2(e,0.))-h, sz=swell(w+vec2(0.,e))-h;
    float calm=smoothstep(.0,.05,n);
    float loose=1./(1.+n*3.2);                              // close waves are small ones, not one big lens
    vec2 q=vec2(p.x+sx*u_unit*(.05+n*.42*loose)*calm, u_hz-dy*1.06-(sz*1.1+(h-.5)*.35)*u_unit*(.030+n*.62*loose)*calm);
    float len=(.010+n*.34)*u_unit, j=h21(p+fract(u_time)*61.); vec3 s=vec3(0.); float ws=0.;
    for(int i=0;i<9;i++){ float f=(float(i)+j)/9.; float g=1.-f*.75; vec2 k=vec2(q.x+sx*f*len*.6,clamp(q.y-f*len,1.,u_hz-1.5)); s+=min(at(u_scene,k),vec3(2.2))*g; ws+=g; }
    s/=ws; vec3 b=at(u_bloom,vec2(q.x,clamp(q.y,2.,u_hz-2.)));
    float grazing=mix(.92,.40,smoothstep(0.,.7,n)), facing=clamp(.70+sz*3.2+(h-.5)*.9,.12,1.5);
    c=(s*.80+b*.52)*grazing*facing*vec3(.90,.97,1.05);
    c+=b*pow(clamp(h*1.42,0.,1.),14.)*1.6*calm;               // sparks of light on the crests
    c+=vec3(.0035,.0105,.0190)*(1.2-n)*(.6+h);
    c+=at(u_bloom,vec2(p.x,u_hz-3.))*.30*exp(-dy*.30);
  }
  c*=u_fade;
  c=1.-exp(-c*1.5); c=c*c*(.30-.30*c)+c*(.70+.30*c);
  c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.10);
  vec2 v=v_uv-.5; c*=1.-dot(v,v)*.42;
  c+=(h21(p+fract(u_time*7.)*17.)-.5)/190.;
  o=vec4(c,1.);
}`;
