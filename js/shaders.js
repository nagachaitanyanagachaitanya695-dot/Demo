// Every moving thing is a closed-form function of u_time, so the whole show
// can be replayed or sought to any second without simulating the frames before.

export const NB = 50; // 14 fireworks made of wishes (0-13), 30 made of light (14-43), 6 for the visitor (44-49)

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

const VS_COMMON = `${HEAD}
uniform vec2 u_res;
uniform float u_time;
uniform vec4 u_b[${NB}];   // x, y, start time, radius
uniform vec4 u_bc[${NB}];  // r, g, b, shape (0 = round, 1 = heart)
vec4 clip(vec2 p){ return vec4(p.x/u_res.x*2.-1., 1.-p.y/u_res.y*2., 0., 1.); }
const vec4 GONE = vec4(2.,2.,2.,1.);
float hash(float n){ return fract(sin(n*127.1)*43758.5453); }
`;

const NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return .55*vnoise(p)+.3*vnoise(p*2.1+7.)+.15*vnoise(p*4.3+3.); }
`;

export const FULL_VS = `${HEAD}
out vec2 v_uv;
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); v_uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;

// ---------- sky ----------
export const SKY_FS = `${HEAD}
in vec2 v_uv; out vec4 o;
uniform vec2 u_res; uniform float u_time, u_hz, u_sky, u_redGlow; uniform vec3 u_amb; uniform sampler2D u_glow;
${NOISE}
void main(){
  vec2 p=vec2(v_uv.x, 1.-v_uv.y)*u_res;
  float h=clamp(p.y/u_hz,0.,1.);
  vec3 c=mix(vec3(.004,.006,.020), vec3(.012,.016,.045), h*h);
  // stars
  vec2 g=p/26.; vec2 id=floor(g); float r=h21(id+3.7);
  vec2 sp=fract(g)-.5-(vec2(h21(id+1.3),h21(id+8.1))-.5)*.8;
  float star=step(.72,r)*exp(-dot(sp,sp)*900.)*(.25+.75*h21(id+5.))*(.7+.3*sin(u_time*1.7+r*90.));
  c+=star*vec3(.55,.6,.8)*(1.-h*.7);
  // light from the fireworks caught in the haze above the city
  float low=smoothstep(.35,1.,h), cloud=0.;
  if(low>0.&&u_redGlow>0.) cloud=fbm(vec2(p.x/u_sky*2.3+u_time*.03, p.y/u_sky*3.-u_time*.02));
  c+=u_redGlow*vec3(.195,.013,.034)*low*low*(.25+.95*smoothstep(.1,.95,cloud));
  c+=u_amb*(.022+.085*low*cloud);
  c+=texture(u_glow,v_uv).rgb;
  o=vec4(c,1.);
}`;

// ---------- burst flash, halo and smoke: soft shapes, so they are drawn at a quarter of the size ----------
export const GLOW_VS = `${VS_COMMON}
out vec2 v_q; out vec3 v_c; flat out int v_l; out float v_s;
void main(){
  int b=gl_InstanceID/3, l=gl_InstanceID%3;
  vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1)*2.-1.;
  float tau=u_time-u_b[b].z, R=u_b[b].w;
  if(tau<0.||tau>4.2||R<=0.){ gl_Position=GONE; return; }
  vec3 col=u_bc[b].rgb; float s,a; vec2 off=vec2(0.);
  bool light=b>13&&b<44;                 // shells of light: many at once, so keep them cheap
  if(light&&(l==2||tau>2.4)){ gl_Position=GONE; return; }
  if(l==0){ s=R*((b==0?.9:.42)+.25*tau); a=(b==0?3.4:light?1.:2.2)*exp(-tau*(b==0?4.:5.5))*smoothstep(0.,.05,tau); col=mix(vec3(1.,.93,.82),col,.25); }
  else if(l==1){ s=R*(light?1.35:1.9); a=(light?.22:.34)*exp(-tau*1.8)*smoothstep(0.,.12,tau); }
  else { s=R*(.45+.13*tau); a=.13*smoothstep(.7,1.6,tau)*(1.-smoothstep(2.2,4.2,tau)); off=vec2(R*.12*tau, R*(.55+.1*tau)); col=mix(col,vec3(.75,.68,.7),.65); }
  v_q=q; v_c=col*a; v_l=l; v_s=float(b)*3.1;
  gl_Position=clip(u_b[b].xy+off+q*s);
}`;
export const GLOW_FS = `${HEAD}
in vec2 v_q; in vec3 v_c; flat in int v_l; in float v_s; out vec4 o;
uniform float u_time;
${NOISE}
void main(){
  float d=length(v_q); if(d>1.) discard;
  float f=pow(1.-d,v_l==0?3.2:2.2);
  if(v_l==2) f=pow(1.-d,1.4)*smoothstep(.25,.75,fbm(v_q*2.2+v_s+u_time*.06));
  o=vec4(v_c*f,0.);
}`;

// ---------- the moon: wishes laid out in rows, typed in, then zoomed away ----------
export const MOON_VS = `${VS_COMMON}
layout(location=0) in vec4 i_rect;
layout(location=1) in vec4 i_pos;  // x, y in em; width, height in em
layout(location=2) in vec4 i_m;    // reveal start, typed index (-1 = none), rtl, seed
uniform vec4 u_moon;               // centre x, centre y, px per em, squeeze
uniform float u_typed[7];
uniform float u_gold, u_alpha, u_top;
out vec2 v_uv; out float v_x, v_y; flat out float v_p; flat out float v_rtl; out vec3 v_c;
void main(){
  vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1);
  int ti=int(i_m.y);
  float p=ti>=0 ? u_typed[ti] : clamp((u_time-i_m.x)/.34,0.,1.);
  if(p<=0.||u_alpha<=0.){ gl_Position=GONE; return; }
  vec2 c=i_pos.xy*u_moon.w;
  vec2 pos=u_moon.xy+(c+(q-.5)*i_pos.zw)*u_moon.z;
  v_uv=i_rect.xy+q*i_rect.zw; v_x=q.x; v_p=p; v_rtl=i_m.z;
  float small=1.-smoothstep(4.,22.,u_moon.z);
  vec3 col=mix(vec3(.93,.94,1.), vec3(1.,.72,.34), u_gold);
  v_c=col*(1.+small*1.5)*u_alpha*(.86+.14*sin(u_time*2.+i_m.w*40.)); v_y=pos.y-u_top;
  gl_Position=clip(pos);
}`;
export const MOON_FS = `${HEAD}
in vec2 v_uv; in float v_x, v_y; flat in float v_p; flat in float v_rtl; in vec3 v_c; out vec4 o;
uniform sampler2D u_atlas;
void main(){
  float x=v_rtl>.5 ? 1.-v_x : v_x;
  float m=texture(u_atlas,v_uv).r*step(x,v_p)*smoothstep(4.,58.,v_y); // dissolve before reaching the title
  o=vec4(v_c*m,0.);
}`;

// ---------- wishes thrown outward by a burst ----------
export const WORD_VS = `${VS_COMMON}
layout(location=0) in vec4 i_rect;
layout(location=1) in vec4 i_a;    // burst, angle, distance 0..1, seed
layout(location=2) in vec2 i_dim;  // width, height in em
out vec2 v_uv; out vec3 v_c; flat out float v_st; flat out vec4 v_r;
vec2 heart(float a){ float s=sin(a); return vec2(16.*s*s*s, -(13.*cos(a)-5.*cos(2.*a)-2.*cos(3.*a)-cos(4.*a)))/17.; }
void main(){
  int bi=int(i_a.x+.5); vec4 b=u_b[bi], bc=u_bc[bi];
  float tau=u_time-b.z, R=b.w, seed=i_a.w;
  float life=bi==0?3.3:2.9;
  if(tau<0.||tau>life||R<=0.){ gl_Position=GONE; return; }
  const float K=3.3;
  float e=1.-exp(-K*tau), sp=K*exp(-K*tau);
  float grav=R*.13;
  vec2 pos,fwd; float speed, em=R*.036;
  if(bc.w<.5){
    vec2 d=vec2(cos(i_a.y),sin(i_a.y));
    pos=d*R*i_a.z*e; speed=R*i_a.z*sp;
    fwd=normalize(d*(speed+R*.55)+vec2(0.,grav*tau*1.1));
  } else {
    vec2 h=heart(i_a.y), t=heart(i_a.y+.03)-heart(i_a.y-.03);
    pos=h*R*i_a.z*e; speed=0.; fwd=normalize(t+1e-5); em=R*.036;
  }
  pos.y+=.5*grav*tau*tau;
  em=min(em, R*.30/i_dim.x)*mix(.45,1.,e);
  if(fwd.x<0.) fwd=-fwd;               // keep every wish readable left to right
  vec2 side=vec2(-fwd.y,fwd.x);
  vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1);
  float stretch=speed*.055;
  vec2 dim=i_dim*em+vec2(stretch,0.);
  float fs=life*(.40+.28*seed);
  float a=1.-smoothstep(fs,fs+.85,tau);
  a*=mix(1.,.45+.55*sin(u_time*26.+seed*200.),smoothstep(fs-.2,fs+.3,tau));
  float hot=exp(-tau*4.5);
  vec3 col=mix(bc.rgb,vec3(1.,.93,.80),hot);
  v_c=col*(1.45+1.7*hot)*max(a,0.)*smoothstep(0.,.07,tau)*(.55+.45*i_a.z);
  v_uv=i_rect.xy+q*i_rect.zw; v_r=i_rect; v_st=stretch/max(dim.x,1.);
  gl_Position=clip(b.xy+pos+fwd*(q.x-.5)*dim.x+side*(q.y-.5)*dim.y);
}`;
export const WORD_FS = `${HEAD}
in vec2 v_uv; in vec3 v_c; flat in float v_st; flat in vec4 v_r; out vec4 o;
uniform sampler2D u_atlas;
void main(){
  if(v_st<.03){ o=vec4(v_c*texture(u_atlas,v_uv).r,0.); return; }
  // smear along the direction of travel while the wish is moving fast
  float w=v_st*v_r.z*.30, m=0.;
  for(int i=-2;i<=2;i++){ float x=clamp(v_uv.x+float(i)*.5*w, v_r.x, v_r.x+v_r.z); m+=texture(u_atlas,vec2(x,v_uv.y),v_st*1.6).r; }
  o=vec4(v_c*m*.2,0.);
}`;

// ---------- comets, rockets, sparks: anything that is a line of light ----------
export const STREAK_VS = `${VS_COMMON}
layout(location=0) in vec4 i_a;   // kind, burst (or lane), angle, power
layout(location=1) in vec4 i_b;   // start, life, period, seed
layout(location=2) in vec4 i_c;   // r, g, b, width px
uniform float u_hz, u_unit, u_spread;
out vec2 v_q; out vec3 v_c;
vec4 path(float tau, float cyc){ // xy + brightness, visible
  int k=int(i_a.x+.5); float s=i_b.w;
  if(k==0){ // comet fired from behind the skyline
    float r1=hash(s*3.1+cyc*1.7), r2=hash(s*7.7+cyc*2.3);
    float x=u_res.x*.5+(i_a.y+(r1-.5)*.10)*u_res.x*.56;
    float an=i_a.z+(r2-.5)*.16;
    vec2 v=vec2(sin(an),-cos(an))*u_unit*(i_a.w*(.8+.4*r1));
    float D=1.5; vec2 p=vec2(x,u_hz)+v*(1.-exp(-D*tau))/D; p.y+=.5*u_unit*.30*tau*tau;
    return vec4(p,1.,1.);
  }
  vec4 b=u_b[int(i_a.y+.5)];
  if(k==1){ // spark thrown by a burst
    float D=2.4; vec2 v=vec2(cos(i_a.z),sin(i_a.z))*b.w*i_a.w*D;
    vec2 p=b.xy+v*(1.-exp(-D*tau))/D; p.y+=.5*b.w*.34*tau*tau;
    return vec4(p,1.,step(1.,b.w));
  }
  if(k==2){ // rocket climbing to where a burst will open
    float u=clamp(tau/i_b.y,0.,1.); u=1.-(1.-u)*(1.-u);
    vec2 g=vec2(b.x+i_a.z*u_unit, u_hz);
    vec2 p=mix(g,b.xy,u); p.x+=sin(u*9.+s*20.)*u_unit*.004;
    return vec4(p,1.,step(1.,b.w));
  }
  if(k==4){ // star of a light shell; heavier stars drag less and droop like a willow
    float D=3.3-3.2*i_c.x; vec2 v=vec2(cos(i_a.z),sin(i_a.z))*b.w*i_a.w*D;
    vec2 p=b.xy+v*(1.-exp(-D*tau))/D; p.y+=.5*b.w*i_c.x*tau*tau;
    return vec4(p,1.,step(1.,b.w));
  }
  // k==3: small shells low over the rooftops once 2027 is lit
  float r1=hash(i_a.y*3.3+cyc*5.1), r2=hash(i_a.y*9.1+cyc*3.7), r3=hash(i_a.y*1.7+cyc*8.3);
  vec2 c=vec2(u_res.x*.5+(r1-.5)*u_spread*1.8, u_hz-u_unit*(.27+.12*r2));
  float D=3.; vec2 v=vec2(cos(i_a.z),sin(i_a.z))*u_unit*(.075+.060*r3)*i_a.w*D;
  vec2 p=c+v*(1.-exp(-D*tau))/D; p.y+=.5*u_unit*.05*tau*tau;
  return vec4(p,1.,1.);
}
void main(){
  int k=int(i_a.x+.5);
  float t0=i_b.x; if(k==1||k==4) t0+=u_b[int(i_a.y+.5)].z; if(k==2) t0+=u_b[int(i_a.y+.5)].z-i_b.y;
  float tau=u_time-t0, cyc=0.;
  if(tau<0.){ gl_Position=GONE; return; }
  if(i_b.z>0.&&k!=4){ cyc=floor(tau/i_b.z); tau-=cyc*i_b.z; }
  if(tau>i_b.y){ gl_Position=GONE; return; }
  float tail=k==0?.34:(k==2?.13:.10), lag=0., n4=1., j4=0.;
  if(k==4){ n4=mod(i_b.z,10.); j4=floor(i_b.z/10.); tail=i_c.y/n4; lag=tail*j4; } // long trails are drawn in bends
  vec4 A=path(max(tau-lag,0.),cyc), B=path(max(tau-lag-tail,0.),cyc);
  if(A.w<.5){ gl_Position=GONE; return; }
  vec2 d=A.xy-B.xy; float L=length(d); d=L>.01?d/L:vec2(0.,-1.);
  vec2 n=vec2(-d.y,d.x);
  vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1);
  float w=abs(i_c.w);
  vec2 p=mix(B.xy-d*w*step(n4-1.5,j4),A.xy+d*w*step(j4,.5),q.x)+n*(q.y-.5)*w*2.;
  float u=tau/i_b.y, f=(1.-u*u); if(k==0) f*=1.9;
  if(k==1||k==3) f*=.55+.45*sin(u_time*31.+i_b.w*300.);
  if(k==2) f=.55*smoothstep(0.,.15,u);
  vec3 c=i_c.rgb; if(k==3){ float h=hash(i_a.y*2.9+cyc*6.1); c=h<.4?vec3(1.,.95,.86):(h<.75?vec3(1.,.80,.42):vec3(1.,.42,.44)); c*=1.5+3.*exp(-tau*6.); }
  float along=q.x;
  if(k==4){
    vec3 bc=u_bc[int(i_a.y+.5)].rgb; if(i_c.w<0.) bc=vec3(1.,.90,.74);   // the ring of a saturn shell
    float hot=exp(-tau*4.5);
    c=mix(bc,vec3(1.,.93,.80),hot*.8)*(1.7+1.3*hot)*smoothstep(0.,.06,tau)*(i_c.w<0.?smoothstep(.12,.5,tau):1.);
    float flick=step(.52,hash(floor(u_time*16.+i_b.w*7.)+i_b.w*91.)), late=smoothstep(.30,.62,u)*i_c.z;
    c=mix(c,vec3(1.,.90,.70)*3.2*flick,late);                            // crackle: the stars break into glitter
    along=1.-(j4+1.-q.x)/n4;
  }
  v_q=vec2(along,q.y*2.-1.); v_c=c*max(f,0.);
  gl_Position=clip(p);
}`;
export const STREAK_FS = `${HEAD}
in vec2 v_q; in vec3 v_c; out vec4 o;
void main(){ // thin at the tail, rounded at the head
  float w=mix(.22,1.,v_q.x)*sqrt(clamp((1.-v_q.x)*9.,0.,1.))+.02, y=v_q.y/w;
  o=vec4(v_c*exp(-y*y*4.)*v_q.x*2.,0.); }`;

// ---------- 2027 ----------
export const DIGITS_VS = `${HEAD}
uniform vec2 u_res; uniform vec4 u_rect; out vec2 v_p;
void main(){ vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1);
  vec2 p=vec2(q.x*u_res.x, u_rect.y+(q.y*1.3-.15)*u_rect.w); v_p=p;
  gl_Position=vec4(p.x/u_res.x*2.-1.,1.-p.y/u_res.y*2.,0.,1.); }`;
export const DIGITS_FS = `${HEAD}
in vec2 v_p; out vec4 o;
uniform sampler2D u_tex; uniform vec4 u_rect; uniform float u_time, u_form; // u_form 0..1
vec2 tap(float x,float y){ vec2 uv=(vec2(x,y)-u_rect.xy)/u_rect.zw; if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) return vec2(0.); return textureLod(u_tex,uv,0.).rg; }
void main(){
  if(u_form<=0.) discard;
  float k=1.-u_form, cx=u_rect.x+u_rect.z*.5;
  float x=cx+(v_p.x-cx)/mix(1.,.35,k*k);
  vec2 m=vec2(0.);
  if(k<.004){ vec2 uv=(v_p-u_rect.xy)/u_rect.zw, in2=step(abs(uv-.5),vec2(.5)); m=texture(u_tex,uv).rg*in2.x*in2.y; }
  else { float w=u_rect.z*.34*k*k; for(int i=0;i<24;i++){ float f=(float(i)+.5)/24.-.5; m+=tap(x+f*w,v_p.y);} m/=24.; }
  float v=clamp((v_p.y-u_rect.y)/u_rect.w,0.,1.);
  vec3 gold=mix(vec3(1.,.78,.44),vec3(1.,.58,.22),v);
  float gx=(v_p.x-u_rect.x)/u_rect.z+v*.18-(fract(u_time*.16)*2.2-.5), glint=exp(-gx*gx*90.);
  float I=mix(.98,2.8,k)*smoothstep(0.,.25,u_form);
  vec3 c=gold*(m.r*(1.2+glint*.9)+m.g*(.25+.14*glint))*I;
  o=vec4(c,clamp(m.g*.85*u_form,0.,1.));
}`;

// ---------- skyline ----------
export const CITY_VS = `${HEAD}
uniform vec2 u_res; uniform vec4 u_rect; out vec2 v_uv;
void main(){ vec2 q=vec2(gl_VertexID&1, gl_VertexID>>1); v_uv=q; vec2 p=u_rect.xy+q*u_rect.zw;
  gl_Position=vec4(p.x/u_res.x*2.-1.,1.-p.y/u_res.y*2.,0.,1.); }`;
export const CITY_FS = `${HEAD}
in vec2 v_uv; out vec4 o; uniform sampler2D u_tex; uniform vec3 u_amb; uniform float u_time,u_lit; uniform vec4 u_rect;
${NOISE}
void main(){
  vec4 c=texture(u_tex,v_uv);
  vec2 cell=floor(v_uv*u_rect.zw/vec2(7.,6.)); float r=h21(cell);
  float tw=1.-.55*step(.93,r)*step(.0,sin(u_time*(.6+r*2.)+r*70.));
  vec3 col=c.rgb*tw*(.78+u_lit*.35)+c.rgb*u_amb*.55;
  col+=c.a*u_amb*(.028+.05*v_uv.y);
  o=vec4(col,c.a);
}`;

// ---------- bloom ----------
export const DOWN_FS = `${HEAD}
in vec2 v_uv; out vec4 o; uniform sampler2D u_tex; uniform vec2 u_px;
vec3 s(float x,float y){ return min(texture(u_tex,v_uv+vec2(x,y)*u_px).rgb,vec3(12.)); }
void main(){
  vec3 c=s(0.,0.)*.125;
  c+=(s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))*.125;
  c+=(s(-2.,0.)+s(2.,0.)+s(0.,-2.)+s(0.,2.))*.0625;
  c+=(s(-2.,-2.)+s(2.,-2.)+s(-2.,2.)+s(2.,2.))*.03125;
  o=vec4(c,1.);
}`;
export const UP_FS = `${HEAD}
in vec2 v_uv; out vec4 o; uniform sampler2D u_tex; uniform vec2 u_px; uniform float u_gain;
vec3 s(float x,float y){ return texture(u_tex,v_uv+vec2(x,y)*u_px).rgb; }
void main(){
  vec3 c=s(0.,0.)*4.+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.);
  o=vec4(c/16.*u_gain,1.);
}`;

// ---------- final image: sky above the waterline, its reflection below ----------
export const OUT_FS = `${HEAD}
in vec2 v_uv; out vec4 o;
uniform sampler2D u_scene,u_bloom; uniform vec2 u_res; uniform float u_time,u_hz,u_fade,u_unit;
uniform vec3 u_cam; uniform vec4 u_ring; // shake x, y, zoom; ring centre x, y, radius, push
${NOISE}
vec3 at(sampler2D t,vec2 p){ return texture(t,vec2(p.x/u_res.x,1.-p.y/u_res.y)).rgb; }
void main(){
  vec2 p=vec2(v_uv.x,1.-v_uv.y)*u_res; vec3 c;
  vec2 pin=vec2(u_res.x*.5,u_hz); p=pin+(p-pin)/u_cam.z+u_cam.xy;
  float dy=p.y-u_hz;
  if(dy<0.){
    if(u_ring.w>.05){ vec2 d=p-u_ring.xy; float l=max(length(d),1.), g=(l-u_ring.z)/(u_unit*.055); p-=d/l*u_ring.w*exp(-g*g); p.y=min(p.y,u_hz-1.); }
    c=at(u_scene,p)+at(u_bloom,p)*.62; }
  else {
    float n=dy/u_unit;                         // distance towards the viewer
    float rip=vnoise(vec2(p.x*.014/(1.+n*2.),dy*.24/(1.+n*2.)-u_time*1.1))-.5;
    float slow=vnoise(vec2(p.x*.006,dy*.05-u_time*.35))-.5;
    vec2 q=vec2(p.x+(rip*5.+slow*5.)*(.25+n*1.4), u_hz-dy*1.12-rip*dy*.16);
    float spread=2.+dy*.62, j=h21(p+fract(u_time)*61.)-.5; vec3 s=vec3(0.); float ws=0.;
    for(int i=0;i<8;i++){ float f=(float(i)+.5+j)/8.-.5; float w=1.-abs(f)*1.3; s+=min(at(u_scene,vec2(q.x+f*rip*14.,min(q.y+f*spread,u_hz-1.))),vec3(1.8))*w; ws+=w; }
    s/=ws;
    vec3 b=at(u_bloom,vec2(q.x,max(q.y,2.)));
    c=(s*.62+b*.50)*(.62+.62*vnoise(vec2(p.x*.012+slow*2.,dy*.34/(1.+n*2.)-u_time*.7)));
    c*=mix(.80,.42,smoothstep(0.,.75,n))*vec3(.92,.93,1.02);
    c+=vec3(.010,.012,.022)*(1.-smoothstep(0.,1.,n));
    c+=at(u_bloom,vec2(p.x,u_hz-3.))*.35*exp(-dy*.35);
  }
  c*=u_fade;
  c=1.-exp(-c*1.35);
  c=mix(c,vec3(dot(c,vec3(.3,.59,.11))),-.10);
  vec2 v=v_uv-.5; c*=1.-dot(v,v)*.35;
  c+=(h21(p+fract(u_time*7.)*17.)-.5)/200.;
  o=vec4(c,1.);
}`;
