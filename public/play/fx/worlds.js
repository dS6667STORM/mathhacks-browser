/* A living place behind each game, painted by the graphics card: a night road for driving games, a stadium for sports,
   fog between trees for horror, and so on. Its colours come from the game's own picture, so no two games look the same.
   Used behind the library (play.js) and on the loading screen. Without WebGL nothing here runs and the page does without. */

const calm = matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- what every place shares ---------- */
const HEAD = `precision highp float;uniform vec2 R;uniform float T,S,G,O;uniform vec3 A,B,C,D;
float h1(float n){return fract(sin(n*127.1+S*3.7)*43758.5453);}
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7))+S*1.3)*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return v;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float ln(vec2 p,vec2 a,vec2 b){vec2 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.));}
`, TAIL = `
void main(){vec2 p=(gl_FragCoord.xy*2.-R)/R.y;vec3 c=place(p);c*=1.-.22*dot(p*vec2(.42,.62),p*vec2(.42,.62));c+=(h2(gl_FragCoord.xy+fract(T)*91.)-.5)*.016;gl_FragColor=vec4(pow(max(c,0.),vec3(.92)),O);}`;

/* ---------- the places ---------- */
const PLACES = {
  // a wet road at night: light trails run to the horizon and mirror in the asphalt
  road: `vec3 place(vec2 p){float t=T*(1.+G*2.5),hz=.12;p.x+=.06*sin(t*.23);vec3 sky=mix(A*.34+D*.7,D*.35,smoothstep(0.,1.1,p.y-hz));sky+=A*.55*exp(-abs(p.y-hz)*7.)+C*.24*exp(-length(p-vec2(.0,hz))*3.2);
float cx=p.x*9.+S,ci=floor(cx),bh=.05+.2*h1(ci)*exp(-abs(p.x)*.32);if(p.y>hz){float b=step(p.y-hz,bh);vec2 w=vec2(fract(cx)*4.,(p.y-hz)*60.);float win=step(.35,fract(w.x))*step(.4,fract(w.y))*step(.62,h2(vec2(ci*9.+floor(w.x),floor(w.y))));sky=mix(sky,D*.28+mix(B,C,h1(ci+4.))*win*.75,b);return sky;}
float d=hz-p.y,z=1./(d+.02),x=p.x*z;vec3 c=D*.2+A*.05;float wet=ns(vec2(x*1.4,z*.7+t*3.));c+=(A*.5+C*.1)*exp(-d*3.4)*(.35+.65*wet)*.55;
for(int i=0;i<7;i++){float f=float(i),side=f<3.?-1.:1.,lane=side*(.55+mod(f,3.)*.62+.14*h1(f)),w=abs(x-lane),sp=f<3.?-1.:1.,run=fract(z*.16*sp+t*(.5+.25*h1(f+3.))+h1(f)*9.);float trail=smoothstep(.0,.9,run)*smoothstep(1.,.96,run);vec3 col=f<3.?mix(C,vec3(1),.4):mix(B,A,h1(f+1.));c+=col*trail*(.016/(w+.012))*min(1.,d*5.)*1.35;c+=col*trail*.05*exp(-w*2.6)*min(1.,d*4.);}
float dash=step(.5,fract(z*.5+t*2.4));c+=vec3(.9)*dash*smoothstep(.05,.02,abs(x))*min(1.,d*2.)*.5;float edge=abs(abs(x)-2.6);c+=C*smoothstep(.07,.0,edge)*.5*min(1.,d*3.);return c;}`,

  // floodlights over a field, haze in the beams, a crowd of little lights
  stadium: `vec3 place(vec2 p){float t=T*(1.+G);vec3 c=mix(D*.75+A*.1,D*.25,smoothstep(-.1,1.,p.y));float hz=-.06;
if(p.y>hz){float row=(p.y-hz)*26.,ri=floor(row);if(row<15.){vec2 g=vec2(p.x*(22.+ri*.35)+h1(ri)*9.,row);vec2 id=floor(g);float k=h2(id),tw=pow(.5+.5*sin(t*(1.+k*3.)+k*40.),8.);c=mix(c,D*.3+mix(A,B,k)*.17,.75*(1.-row/17.));c+=mix(C,vec3(1),k)*tw*step(.72,k)*smoothstep(.36,.0,length(fract(g)-.5))*.9*(1.-row/16.);}}
else{float z=1./(hz-p.y+.05),x=p.x*z;float s=step(.5,fract(z*.42+.1));vec3 gr=mix(A*.42+D*.3,A*.6+D*.25,s);c=gr*(.45+.75*exp(-abs(x)*.16))*(.55+.55*smoothstep(-1.,hz,p.y));c*=.86+.14*ns(vec2(x*16.,z*18.));float l=smoothstep(.05,.02,abs(abs(x)-3.3)*.8)+smoothstep(.02,.008,abs(z-3.1)*.22)*step(abs(x),3.3);float r=length(vec2(x,(z-6.)*1.1));l+=smoothstep(.1,.04,abs(r-1.5));c+=vec3(.9)*l*.38;}
for(int i=0;i<4;i++){float f=float(i);vec2 o=vec2((f-1.5)*.98,.94+.05*sin(f));vec2 q=p-o;float a=atan(q.x,-q.y)+.2*sin(t*.35+f*1.9)+(f-1.5)*.18,r=length(q);float beam=exp(-a*a*26.)*exp(-r*.72);c+=mix(C,vec3(1),.55)*beam*(.5+.25*fbm(vec2(a*6.,r*2.-t*.25)+f))*.62;c+=vec3(1)*.011/(r*r+.006)*.3;for(int j=0;j<3;j++){c+=mix(C,vec3(1),.7)*.0016/(dot(q-vec2((float(j)-1.)*.07,0.),q-vec2((float(j)-1.)*.07,0.))+.0006);}}return c;}`,

  // smoke, shafts of light, embers going up and a tracer now and then
  arena: `vec3 place(vec2 p){float t=T*(1.+G*1.6);vec2 q=p;float s=fbm(q*1.3+vec2(t*.07,-t*.05)),s2=fbm(q*2.1+s*1.6+vec2(-t*.05,t*.03));vec3 c=mix(D*.3,A*.62+D*.3,smoothstep(.25,.95,s2)*smoothstep(1.5,-.7,p.y+.25*p.x));c+=B*.38*smoothstep(.55,1.,s)*smoothstep(.9,-.9,p.y);
for(int i=0;i<4;i++){float f=float(i),x=(f-1.4)*.8+.12*sin(t*.13+f);vec2 u=rot(.42)*(p-vec2(x,1.3));float w=exp(-pow(u.x/(.05+.1*abs(u.y-.1)),2.));c+=mix(C,A,.35)*w*exp(u.y*.55)*(.16+.24*fbm(u*vec2(5.,1.2)+t*.12+f));}
for(int i=0;i<26;i++){float f=float(i),k=h1(f),y=fract(k*7.+t*(.05+.09*h1(f+9.)))*2.5-1.25;vec2 e=vec2((h1(f+3.)*2.-1.)*1.9+.14*sin(t*.9+f*2.),y);float r=length(p-e);c+=mix(B,C,k)*(.00042+.0006*h1(f+5.))/(r*r+.00016)*(.55+.45*sin(t*4.+f*5.))*smoothstep(1.25,.5,y);}
for(int i=0;i<3;i++){float f=float(i),n=t*.55+f*.37,id=floor(n),u=fract(n);vec2 a=vec2(-2.4,(h1(id+f*7.)*2.-1.)*.75),b=vec2(2.4,(h1(id*3.+f)*2.-1.)*.75);float d=ln(p,mix(a,b,max(0.,u*2.6-.5)),mix(a,b,min(1.,u*2.6)));c+=mix(C,vec3(1),.6)*.0022/(d*d+.00022)*step(u,.55)*.05;c+=C*exp(-d*26.)*step(u,.5)*.25;}
return c;}`,

  // hills behind hills in the morning haze, small islands in the air
  hills: `vec3 place(vec2 p){float t=T*(.6+G*1.8);vec2 sun=vec2(.72,.34);float sd=length(p-sun);vec3 c=mix(mix(A,vec3(1),.18)*.95,mix(B*.55,D,.35),smoothstep(-.5,1.1,p.y));c+=mix(C,vec3(1),.5)*(.42*exp(-sd*2.3)+smoothstep(.17,.155,sd)*.62);float cl=fbm(vec2(p.x*.9+t*.05,p.y*3.1)+3.);c=mix(c,mix(C,vec3(1),.72),smoothstep(.56,.86,cl)*.5*smoothstep(-.2,.7,p.y));
for(int i=0;i<3;i++){float f=float(i);vec2 o=vec2(mod((h1(f+2.)*4.4+t*(.05+.025*f)),4.8)-2.4,.3+.3*h1(f+5.)+.03*sin(t*.9+f*2.));vec2 q=(p-o)/(.19+.1*h1(f));float top=.1*ns(vec2(q.x*3.+f*9.,1.)),in_=step(abs(q.x),1.)*step(q.y,top)*step(-(1.-q.x*q.x)*(.55+.45*ns(q*vec2(4.,1.)+f*5.)),q.y);vec3 k=mix(D*.9+A*.14,mix(A,C,.35)*.8,smoothstep(-.06,.04,q.y-top+.13));c=mix(c,mix(k,c,.22),in_);}
for(int i=0;i<6;i++){float f=float(i),d=f/5.,x=p.x*(1.+d*.5)+t*(.03+.13*d*d)+f*9.3,y=-.1-d*.72+(.2-.05*d)*(ns(vec2(x*(1.1+d*1.3),f))*1.3-.3)+.035*ns(vec2(x*7.,f*3.));float e=smoothstep(.006,-.006,p.y-y);vec3 k=mix(mix(A,vec3(1),.35)*.85,D*.62+B*.05,d*.96);k+=C*.16*(1.-d)*smoothstep(-.12,0.,p.y-y);c=mix(c,k,e);}return c;}`,

  // a floor of cubes: a wave of light walks through them
  cubes: `vec3 place(vec2 p){float t=T*(.8+G*2.2);p=rot(-.12)*p*1.75+vec2(t*.05,t*.035);vec2 s=vec2(1.,1.7320508)*.42;vec2 a=mod(p,s)-s*.5,b=mod(p-s*.5,s)-s*.5;vec2 g=dot(a,a)<dot(b,b)?a:b,id=p-g;float an=atan(g.x,g.y)+3.14159265/3.,f=floor(mod(an/(6.2831853/3.),3.));float w=.5+.5*sin(dot(id,vec2(1.5,.9))*1.1-t*1.2+3.*ns(id*.8)),k=h2(floor(id*9.)+3.);float lift=pow(w,3.);
vec3 base=mix(D*.55+A*.1,mix(A,B,step(.62,k)),.18+.82*lift);vec3 c=base*(f<.5?1.06:f<1.5?.46:.25);if(f<.5)c+=C*.3*pow(lift,3.);float r=length(g),hx=max(abs(g.x),dot(abs(g),vec2(.5,.8660254)));float ed=min(.21-hx,1.);c*=.5+.5*smoothstep(.0,.02,ed);float se=abs(sin((an)*1.5));c*=.72+.28*smoothstep(.0,.09,se*r*1.4);c+=C*.12*smoothstep(.02,.0,ed)*lift;return c*1.02;}`,

  // trees in fog. Something looks back
  dread: `vec3 place(vec2 p){float t=T*(.7+G*.8);float fl=.72+.28*smoothstep(.2,.6,ns(vec2(t*2.3,1.)))*step(.06,fract(sin(floor(t*9.))*43.));vec2 m=vec2(.34,.3);float r=length(p-m);vec3 fogc=mix(A*.5+D*.35,vec3(.62),.12);vec3 c=D*.16+fogc*(.85*exp(-r*1.45)+.1)*fl;c+=mix(C,vec3(1),.5)*smoothstep(.2,.17,r)*.5*fl;
for(int i=0;i<6;i++){float f=float(i),d=f/5.,x=p.x*(3.6-2.3*d)+t*(.02+.05*d)+f*17.3,ci=floor(x),fx=fract(x)-.5;fx+=(h1(ci+f*5.)-.5)*.5+.05*sin(p.y*(3.+2.*h1(ci))+ci);float wd=(.05+.1*h1(ci*3.+f))*(1.+.35*smoothstep(.2,-1.,p.y)),tr=smoothstep(wd,wd-.022-.03*(1.-d),abs(fx));for(int j=0;j<3;j++){float b=float(j),by=-.3+.42*b+.5*h1(ci+b*3.),dr=h1(ci*7.+b)>.5?1.:-1.,bx=fx*dr;tr=max(tr,smoothstep(.022,.008,abs(p.y-by-bx*(.7+.5*h1(ci+b))))*step(0.,bx)*step(bx,.42)*.95);}vec3 k=mix(fogc*.3*fl,D*.05,.25+.75*d);c=mix(c,k,tr*(.35+.65*d));float fg=fbm(vec2(p.x*1.1-t*.09*(1.+d),p.y*2.2+f*3.)+t*.03);c=mix(c,fogc*.6*fl*(.55+.6*exp(-r)),.2*fg*(1.-d*.4)*smoothstep(.75,-.8,p.y));}
float n=floor(t*.16),u=fract(t*.16);vec2 e=vec2((h1(n+2.)*2.-1.)*1.35,-.18+.3*h1(n+8.));float op=smoothstep(.1,.16,u)*smoothstep(.62,.56,u)*step(.03,abs(u-.36));vec2 q=p-e;q.x=abs(q.x)-.036;c+=mix(B,C,.4)*op*.00012/(dot(q*vec2(1.,1.7),q*vec2(1.,1.7))+.00006)*.5;return c;}`,

  // a world from above: land as dots of light, lines between the players
  globe: `vec3 place(vec2 p){float t=T*(1.+G*3.);vec3 c=D*.24+A*.1*exp(-length(p-vec2(.75,-.2))*1.1);for(int i=0;i<2;i++){vec2 g=p*(9.+float(i)*8.)+t*.02,id=floor(g);float k=h2(id+float(i)*40.);c+=vec3(.85)*step(.93,k)*smoothstep(.12,.0,length(fract(g)-.5+(vec2(h2(id+3.),h2(id+8.))-.5)*.6))*(.35+.65*sin(t*2.+k*90.)*sin(t*2.+k*90.));}
vec2 o=vec2(.72,-.28);float r=1.04;vec2 q=(p-o)/r;float l=length(q);c+=mix(A,C,.35)*.5*exp(-max(0.,l-1.)*7.)*step(1.,l)*(.55+.45*smoothstep(-1.,1.,dot(normalize(q),vec2(-.6,.8))));if(l<1.){vec3 n=vec3(q,sqrt(1.-l*l));n.yz=rot(-.36)*n.yz;float lat=asin(n.y),lon=atan(n.x,n.z)+t*.07;float land=smoothstep(.49,.55,fbm(vec2(lon*1.25,lat*1.7)+4.));float rows=46.;float ri=floor(lat*rows/3.14159),cn=max(6.,floor(rows*2.*cos(ri*3.14159/rows)));vec2 cell=vec2(fract(lon*cn/6.2831853)-.5,fract(lat*rows/3.14159)-.5);float dt=smoothstep(.36,.2,length(cell));float lit=clamp(dot(vec3(q,sqrt(1.-l*l)),normalize(vec3(-.55,.6,.55))),0.,1.);vec3 k=D*.3+A*.16*(.3+lit);k+=mix(A,C,.3)*dt*land*(.35+1.1*lit);k+=vec3(1)*dt*land*step(.94,h2(vec2(ri,floor(lon*cn/6.2831853))))*pow(.5+.5*sin(t*3.+ri),6.);k+=mix(A,C,.4)*pow(l,7.)*.55;c=k;}
for(int i=0;i<5;i++){float f=float(i);float n=t*.28+f*.2,id=floor(n),u=fract(n);vec2 a=o+r*.84*vec2(cos(h1(id+f*3.)*6.28),sin(h1(id+f*3.)*6.28))*h1(id+f),b=o+r*.84*vec2(cos(h1(id+f*5.+2.)*6.28),sin(h1(id+f*5.+2.)*6.28))*h1(id+f+9.);vec2 m=(a+b)*.5+normalize((a+b)*.5-o+.001)*.3;float d=9.;vec2 pr=a;for(int j=1;j<=9;j++){float v=float(j)/9.;vec2 nx=mix(mix(a,m,v),mix(m,b,v),v);if(v<=u*1.7&&v>u*1.7-.75)d=min(d,ln(p,pr,nx));pr=nx;}c+=mix(B,C,.4)*.00042/(d*d+.00004)*.3;}return c;}`,

  // coins and soft lights floating up
  coins: `vec3 place(vec2 p){float t=T*(1.+G*2.);vec3 c=mix(D*.35+A*.14,A*.62+B*.1,smoothstep(1.2,-1.1,p.y));c+=C*.26*exp(-length(p-vec2(.6,-.5))*1.3);float ra=atan(p.y+1.5,p.x-.6);c+=C*.05*smoothstep(.2,.9,sin(ra*22.+t*.25))*exp(-length(p-vec2(.6,-1.5))*.6);for(int i=0;i<11;i++){float f=float(i),k=h1(f+20.),s=.1+.2*k;vec2 o=vec2((h1(f)*2.-1.)*2.,fract(h1(f+4.)+t*(.012+.02*k))*3.-1.5);float r=length(p-o);c+=mix(A,C,h1(f+7.))*smoothstep(s,s*.82,r)*(.05+.06*smoothstep(s*.6,s,r));}
for(int i=0;i<20;i++){float f=float(i),k=h1(f*3.+1.),s=.045+.13*k*k;vec2 o=vec2((h1(f+31.)*2.-1.)*1.95+.06*sin(t*.7+f),1.5-fract(h1(f+13.)+t*(.04+.07*k))*3.);float sp=cos(t*(1.3+k)+f*2.3),w=max(.1,abs(sp));vec2 q=rot(.3*sin(f*3.+t*.4))*(p-o)/s;float ed=smoothstep(1.,.96,length(vec2((q.x-.16*sign(sp)*(1.-w))/w,q.y)));q.x/=w;float r=length(q);float e=smoothstep(1.,.96,r);vec3 m=mix(mix(B,C,.6),vec3(1.,.84,.42),.45);c=mix(c,m*.42,ed*(1.-e));vec3 k2=m*(.74+.3*q.y)+vec3(1)*.55*smoothstep(.22,.0,abs(q.x*.75+q.y*.65-sp*1.8));k2*=mix(1.,.6,smoothstep(.76,.8,r)*smoothstep(.9,.86,r));float star=abs(q.x)+abs(q.y)*.72;k2=mix(k2,m*1.35,smoothstep(.4,.36,star)*.6)-m*.25*smoothstep(.04,.0,abs(star-.4));c=mix(c,k2,e);}return c;}`,

  // two colours that run into each other
  clash: `vec3 place(vec2 p){float t=T*(1.+G*2.);vec2 q=rot(.36)*p;float z=.11*(ns(vec2(q.y*3.2+t*2.1,floor(t*11.)*.37))-.5)+.13*(fbm(vec2(q.y*1.7-t*1.1,t*.3))-.5)*2.;float d=q.x-z;float s=d<0.?-1.:1.;vec2 u=q*vec2(1.5,.75)+vec2(-s*t*.55,0.);float e=fbm(u*2.1+fbm(u*3.+t*.2)*1.2);vec3 k=d<0.?A:mix(B,C,.15);vec3 c=mix(D*.18,k*.95,smoothstep(.28,.95,e)*(.25+.95*exp(-abs(d)*1.1)));c+=k*.55*exp(-abs(d)*3.4);float ad=abs(d);c+=vec3(1)*(.0034/(ad+.0042))*(.75+.25*sin(t*30.));c+=mix(C,vec3(1),.5)*.3*exp(-ad*20.);
for(int i=0;i<4;i++){float f=float(i),n=t*1.5+f*.61,id=floor(n);float y0=h1(id+f*3.)*2.6-1.3,dr=h1(id*2.+f)>.5?1.:-1.;float yy=(q.x-z)*dr*(.6+h1(id))+.12*(ns(vec2(q.x*13.+id*9.,f))-.5);float l=abs(q.y-y0-yy)+step((q.x-z)*dr,0.)*9.+smoothstep(.25,.8,(q.x-z)*dr)*.5;c+=mix(C,vec3(1),.6)*.0021/(l+.0028)*smoothstep(.5,.1,fract(n));}
for(int i=0;i<18;i++){float f=float(i),k2=h1(f),dr=k2>.5?1.:-1.,a=fract(h1(f+2.)+t*(.3+.4*h1(f+6.)));vec2 o=vec2(dr*a*1.9,(h1(f+4.)*2.-1.)*1.2+.3*a*(h1(f+8.)-.5));float r=length(q-o);c+=(dr<0.?A:B)*.0005/(r*r+.0002)*(1.-a);}return c;}`,

  // sound you can see
  waves: `vec3 place(vec2 p){float t=T*(1.+G*1.6);vec3 c=mix(D*.28,D*.5+A*.2,smoothstep(1.,-.9,p.y));float beat=pow(.5+.5*sin(t*2.1),6.);for(int i=0;i<9;i++){float f=float(i),k=f/8.;float y=.16*sin(p.x*(1.1+.25*f)+t*(.5+.1*f)+f*.8)+.11*sin(p.x*(2.3-.1*f)-t*.7+f*1.7)*(1.+beat*.6)+(k-.5)*.5;float d=abs(p.y-y);vec3 m=mix(mix(A,B,k),C,.2+.3*beat);c+=m*(.0062/(d+.005))*(.5+.3*beat);c+=m*.075*smoothstep(.42,.0,y-p.y)*step(p.y,y);}
float n=44.,x=(p.x+2.2)/4.4*n,id=floor(x),hgt=.06+.5*pow(ns(vec2(id*.5,t*1.9)),2.)*(.7+.5*beat)*exp(-pow((id/n-.5)*2.2,2.));float b=step(abs(fract(x)-.5),.32)*step(p.y+1.,hgt);c=mix(c,mix(A,C,clamp((p.y+1.)/.5,0.,1.)),b*.6);return c;}`,

  // northern lights over mountains and a lake
  aurora: `vec3 sky(vec2 p){float t=T*(.8+G*2.);vec3 c=mix(D*.7+B*.06,D*.2,smoothstep(-.1,1.,p.y));vec2 g=p*16.,id=floor(g);float k=h2(id);c+=vec3(.9)*step(.9,k)*smoothstep(.11,.0,length(fract(g)-.5+(vec2(h2(id+5.),h2(id+9.))-.5)*.7))*(.4+.6*pow(.5+.5*sin(t*1.6+k*60.),2.));for(int i=0;i<4;i++){float f=float(i),x=p.x*(.8+.2*f)+f*3.1;float y=.16+.1*f+.22*(fbm(vec2(x*.9+t*.05,t*.05+f))-.5)*2.;float d=p.y-y;float fold=fbm(vec2(x*1.7,t*.1+f));float cur=.3+.95*pow(ns(vec2((x+fold*.9)*15.,t*.22+f)),1.6)+.3*ns(vec2((x+fold)*44.,t*.5));float a=exp(-max(d,0.)*(2.1+1.6*ns(vec2(x*5.,f+t*.1))))*smoothstep(-.035,.025,d)*cur*(.55+.75*ns(vec2(x*1.4+t*.06,f*4.)));c+=mix(mix(A,C,.18),B,clamp(d*2.,0.,1.))*a*.62;}return c;}
vec3 place(vec2 p){float w=-.34;vec2 q=p;float rf=0.;if(p.y<w){q.y=2.*w-p.y;q.x+=.018*sin(p.y*70.+T*1.5)*(w-p.y)*6.+.01*ns(vec2(p.x*9.,p.y*60.+T));rf=1.;}vec3 c=sky(q);for(int i=0;i<3;i++){float f=float(i),x=q.x*(1.+.3*f)+f*5.7,y=w+.02+(.42-.13*f)*pow(fbm(vec2(x*.95,f*2.)),1.35)*1.15+.03*ns(vec2(x*9.,f));float e=smoothstep(.005,-.005,q.y-y);vec3 k=mix(D*.55+A*.12,D*.1,f*.5);k+=C*.1*smoothstep(-.05,0.,q.y-y)*(1.-f*.4);c=mix(c,k,e);}if(rf>.5){c*=.62;c+=A*.05;c+=C*.06*smoothstep(.02,.0,abs(p.y-w));}return c;}`,

  // above the clouds at the end of the day
  clouds: `vec3 place(vec2 p){float t=T*(1.+G*3.);vec2 sun=vec2(.5,.2);float sd=length((p-sun)*vec2(.8,1.));vec3 hi=mix(A*.55,D,.35),lo=mix(C,A,.28);vec3 c=mix(lo,hi,smoothstep(-.1,1.05,p.y));c+=mix(C,vec3(1),.5)*(.5*exp(-sd*1.9)+.7*smoothstep(.15,.13,length(p-sun)));float hc=fbm(vec2(p.x*.7-t*.01,p.y*4.2)+2.);c=mix(c,mix(C,vec3(1),.5),smoothstep(.5,.85,hc)*.38*smoothstep(.05,.5,p.y));
for(int i=0;i<8;i++){float f=float(i),d=f/7.,x=p.x*(1.25-.72*d)+t*(.008+.06*d*d)+f*5.3,y=.07-.16*d-.9*d*d;float big=ns(vec2(x*1.15,f*3.1)),bl=0.,am=.5,fr=2.6;for(int j=0;j<4;j++){float n=ns(vec2(x*fr,f*7.+float(j)*3.));bl+=am*abs(n*2.-1.);am*=.5;fr*=2.1;}float top=y+(.2+.16*d)*(big-.3)-(.07+.06*d)*bl;float h=top-p.y,e=smoothstep(-.012-.02*d,.02,h);float li=exp(-max(h,0.)*(5.-2.6*d));float near=exp(-abs(p.x-sun.x)*.75);vec3 k=mix(mix(lo,hi,.35+.25*d)*.8,D*.55+A*.16,d*.72);k+=mix(C,vec3(1),.42)*li*(.5-.2*d)*(.35+.85*near);k+=A*.1*fbm(vec2(x*3.,p.y*5.+f));c=mix(c,k,e*(.8+.2*d));}return c;}`,

  // jump to light speed on an old screen
  warp: `vec3 place(vec2 p){float t=T*(1.+G*3.);vec2 g=floor(p*135.)/135.;float r=length(g),a=atan(g.y,g.x)/6.2831853+.5;vec3 c=D*.16+A*.3*exp(-r*1.7)+B*.07*smoothstep(.3,2.,r);float q=max(abs(g.x)*.62,abs(g.y)),zz=fract(.42/max(q,.03)+t*.3);float ring=smoothstep(.1,.0,abs(zz-.5)-.005*0.)*smoothstep(.06,.4,q);c+=mix(A,B,.5+.5*sin(floor(.42/max(q,.03)+t*.3)*2.4))*ring*.55;float dg=abs(abs(g.x)*.62-abs(g.y));c+=mix(A,C,.4)*smoothstep(.012,.0,dg)*.35*smoothstep(.05,.6,q);
for(int i=0;i<5;i++){float f=float(i),n=26.+f*17.,id=floor(a*n),k=h1(id+f*71.);float z=fract(k*9.+t*(.1+.16*h1(id+f*31.)));float d=z*z*2.1+.03;float w=abs(fract(a*n)-.5)/n*6.2831853*r,len=.06+.42*z;float st=smoothstep(.0085+.006*z,.0,w)*smoothstep(d-len,d,r)*step(r,d);vec3 m=k<.4?mix(A,C,.35):k<.72?mix(C,vec3(1),.55):B;c+=m*st*(.25+z)*1.5*step(.45,h1(id*3.+f));}
c*=.86+.14*step(.5,fract(gl_FragCoord.y*.3333));return c;}`,

  // folds of silk, for everything else
  silk: `float fold(vec2 p){float t=T*(.5+G*1.6);vec2 u=rot(.62)*p*vec2(.62,1.15);for(int i=0;i<5;i++){float k=float(i);u+=vec2(.5,.34)*sin(u.yx*vec2(1.35+.42*k,1.1+.36*k)+vec2(t*.2+k*1.7,-t*.16+k*2.3+S));}return .5+.5*sin(u.x*2.6+u.y*1.9);}
vec3 place(vec2 p){float f=fold(p),e=.012;vec2 d=vec2(fold(p+vec2(e,0.))-f,fold(p+vec2(0.,e))-f)/e;vec3 n=normalize(vec3(-d*.34,1.));vec3 L=normalize(vec3(-.5,.75,.62));float df=max(dot(n,L),0.),sp=pow(max(dot(reflect(-L,n),vec3(0.,0.,1.)),0.),22.),fr=pow(1.-n.z,1.6);float m=smoothstep(-.9,1.2,p.x*.75+p.y*.55+.5*sin(p.x*1.1+T*.07));vec3 k=mix(mix(D*1.1,A,.62),mix(D,B,.72),m);vec3 c=k*(.16+.98*df);c*=.62+.5*f;c+=mix(C,k,.3)*sp*.55+k*fr*.6;return c;}`,
};
export const KINDS = Object.keys(PLACES);
const OF = { Driving: "road", Sports: "stadium", Shooter: "arena", Platformer: "hills", Puzzle: "cubes", Horror: "dread", Multiplayer: "globe", Strategy: "globe", "Idle & clicker": "coins", Fighting: "clash", Music: "waves", "RPG & story": "aurora", Simulation: "clouds", Arcade: "warp", "Retro consoles": "warp", Cloud: "clouds", "Virtual machine": "silk" };
export const placeOf = (g) => (g.console ? "warp" : OF[g.genre] || "silk");

/* ---------- colours ---------- */
const hsl = (h, s, l) => { const f = (n) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
const hueOf = (r, g, b) => { const x = Math.max(r, g, b), d = x - Math.min(r, g, b); return d ? 60 * (x === r ? ((g - b) / d + 6) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4) : 0; };
const ofHues = (h, h2, s = .74) => ({ A: hsl(h, s, .5), B: hsl(h2, s, .52), C: hsl((h2 + 22) % 360, .88, .78), D: hsl((h + 14) % 360, .5, .13) });
const named = (name) => { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360; return ofHues(h, (h + 48) % 360); };
const mixed = new Map();
// The two strongest colours of a game's picture. A picture that can't be read gives colours from the name instead.
export function colours(url, name) {
  const key = url || name; if (!mixed.has(key)) mixed.set(key, new Promise((ok) => {
    if (!url) return ok(named(name)); const i = new Image(); i.decoding = "async"; i.onerror = () => ok(named(name)); i.onload = () => { try {
      const n = 26, c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true }); c.width = c.height = n; x.drawImage(i, 0, 0, n, n); const d = x.getImageData(0, 0, n, n).data, bin = new Float32Array(24); let grey = 0, sat = 0;
      for (let p = 0; p < d.length; p += 4) { const r = d[p] / 255, g = d[p + 1] / 255, b = d[p + 2] / 255, hi = Math.max(r, g, b), k = hi - Math.min(r, g, b); if (k < .14 || hi < .16) { grey++; continue; } const w = k * (.35 + hi); bin[Math.floor(hueOf(r, g, b) / 15) % 24] += w; sat += k / Math.max(hi, .01); }
      const rest = n * n - grey; if (rest < n * n * .06) return ok(ofHues(222, 262, .34)); const soft = [...bin].map((v, j) => v + .5 * (bin[(j + 1) % 24] + bin[(j + 23) % 24])), a = soft.indexOf(Math.max(...soft)); let b = -1, best = 0; for (let j = 0; j < 24; j++) { const far = Math.min(Math.abs(j - a), 24 - Math.abs(j - a)); if (far > 2 && soft[j] * Math.min(1, far / 5) > best) { best = soft[j] * Math.min(1, far / 5); b = j; } }
      const h = a * 15 + 7, h2 = b >= 0 && best > soft[a] * .1 ? b * 15 + 7 : (h + 42) % 360; ok(ofHues(h, h2, Math.min(.86, .44 + .42 * sat / Math.max(1, rest))));
    } catch { ok(named(name)); } }; i.src = url; }).then((c) => (mixed.size > 400 && mixed.delete(mixed.keys().next().value), c))); return mixed.get(key);
}
export const BRAND = { A: hsl(240, .03, .44), B: hsl(240, .03, .26), C: hsl(230, .06, .82), D: hsl(240, .06, .03) }; // black and silver
export const css = (c, a = 1) => `rgb(${c.map((v) => Math.round(v * 255)).join(" ")}/${a})`;

/* ---------- drawing ---------- */
let able = null; export const canPaint = () => { if (able === null) try { const g = document.createElement("canvas").getContext("webgl"); able = !!g && !!g.getShaderPrecisionFormat(g.FRAGMENT_SHADER, g.HIGH_FLOAT)?.precision; g?.getExtension("WEBGL_lose_context")?.loseContext(); } catch { able = false; } return able; };
// One canvas that can show any place. set() melts from the one that is there into the next.
export function makeWorld(cv, { quality = 1 } = {}) {
  if (!canPaint()) return null; const gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: false, antialias: false, powerPreference: "low-power" }); if (!gl) return null;
  const build = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error("[worlds]", gl.getShaderInfoLog(s)); return s; }, made = new Map();
  const vs = build(gl.VERTEX_SHADER, "attribute vec2 v;void main(){gl_Position=vec4(v,0.,1.);}"); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const program = (kind) => { if (!made.has(kind)) { const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, build(gl.FRAGMENT_SHADER, HEAD + PLACES[kind] + TAIL)); gl.bindAttribLocation(p, 0, "v"); gl.linkProgram(p); made.set(kind, { p, u: Object.fromEntries([..."RTSGOABCD"].map((n) => [n, gl.getUniformLocation(p, n)])) }); } return made.get(kind); };
  let size = quality, now = null, old = null, began = 0, raf = 0, on = false, push = 0, aim = 0, clock = 0, last = 0, slow = 0, frames = 0, dead = false; const T0 = Math.random() * 60;
  const fit = () => { const k = Math.min(1, 1180 / Math.max(1, cv.clientWidth)) * size, w = Math.max(2, Math.round(cv.clientWidth * k)), h = Math.max(2, Math.round(cv.clientHeight * k)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } gl.viewport(0, 0, w, h); };
  const paint = (w, alpha) => { const { p, u } = program(w.kind); gl.useProgram(p); gl.uniform2f(u.R, cv.width, cv.height); gl.uniform1f(u.T, T0 + clock); gl.uniform1f(u.S, w.seed); gl.uniform1f(u.G, push); gl.uniform1f(u.O, alpha); for (const k of "ABCD") gl.uniform3fv(u[k], w.c[k]); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const draw = (t = performance.now()) => { if (!now || dead || gl.isContextLost()) return; fit(); const k = Math.min(1, (t - began) / 900), e = k * k * (3 - 2 * k); if (old && k < 1) { paint(old, 1); paint(now, e); } else { old = null; paint(now, 1); } };
  const loop = (t) => { raf = 0; if (!on || dead || document.hidden) return; raf = requestAnimationFrame(loop); if (t - last < (push > .2 || t - began < 1000 ? 14 : 31)) return; const dt = Math.min(.1, (t - last) / 1000 || .016); last = t; // thirty pictures a second are plenty while it only drifts
    push += (aim - push) * Math.min(1, dt * 2.2); clock += dt * (1 + push * 1.5); draw(t); if (++frames > 20) { slow = slow * .92 + dt * .08 * 1000; if (frames % 45 === 0 && slow > 46 && size > .3) { size *= .72; slow = 18; } else if (slow > 90 && frames > 120) { on = false; } } }; // a slow computer gets fewer dots, and in the end a still picture
  const api = {
    get kind() { return now?.kind; }, get colours() { return now?.c; },
    set(kind, c, seed = 0) { if (!PLACES[kind]) kind = "silk"; if (now && now.kind === kind && now.seed === seed && now.c === c) return; old = now; now = { kind, c, seed: seed % 97 }; began = performance.now(); if (!old) began -= 900; if (!on || !raf) draw(began + 900); },
    run(v) { on = v && !calm.matches; if (on && !raf && !dead) { last = performance.now(); raf = requestAnimationFrame(loop); } if (v && calm.matches) draw(); },
    push(v) { aim = v; }, still(t = 4) { clock = t; draw(performance.now() + 2000); },
    end() { dead = true; on = false; cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", wake); gl.getExtension("WEBGL_lose_context")?.loseContext(); },
  }, wake = () => { if (!document.hidden && on && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }; document.addEventListener("visibilitychange", wake); cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); dead = true; cancelAnimationFrame(raf); cv.hidden = true; });
  return api;
}
