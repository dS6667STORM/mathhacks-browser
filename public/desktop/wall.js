/* Living wallpapers, drawn by the graphics card. They move slowly, follow the time of day and the accent colour, and rest
   whenever nobody can see them (a big window in front, another tab, the lock screen on top). */
(() => {
  "use strict";
  const HEAD = `precision highp float;uniform vec2 R;uniform float T,H;uniform vec3 A;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<6;i++){s+=a*n2(p);p=m*p;a*=.5;}return s;}
float fb3(vec2 p){float a=.5,s=0.;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<3;i++){s+=a*n2(p);p=m*p;a*=.5;}return s;}
vec3 stars(vec2 p,float k,float t){vec3 c=vec3(0);for(int j=0;j<3;j++){float s=j==0?k*1.9:j==1?k:k*.5;vec2 g=floor(p*s),f=fract(p*s)-.5;float r=h1(g+float(j)*17.3);vec2 o=vec2(h1(g+3.1),h1(g+7.7))-.5;float w=s/R.y*(j==2?1.15:.8),d=length(f-o*.8)/w,b=smoothstep(j==0?.86:.94,1.,r);float tw=.75+.25*sin(t*(.5+r*2.)+r*40.);c+=b*tw*exp(-d*d*.55)*mix(vec3(.72,.83,1.),vec3(1.,.9,.78),h1(g+1.7))*(j==0?.42:j==1?.8:1.15);}return c;}
vec3 hue(vec3 c,float a){vec3 k=vec3(.57735);float s=sin(a),o=cos(a);return max(c*o+cross(k,c)*s+k*dot(k,c)*(1.-o),0.);}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
`;
  const TAIL = `void main(){vec2 uv=gl_FragCoord.xy/R;vec2 p=(gl_FragCoord.xy-.5*R)/R.y;vec3 c=scene(p,uv);c+=(h1(gl_FragCoord.xy+fract(T)*61.)-.5)/220.;gl_FragColor=vec4(c,1.);}`;
  const SCENES = {
    // The edge of the Earth from orbit. The sun stands where it does at this hour.
    orbit: `vec3 scene(vec2 p,vec2 uv){
 float w=max(1.,R.x/R.y/1.78);vec2 c=vec2(-.12*w,-2.62);float rad=2.42;vec2 q=p-c;float l=length(q),d=l-rad;vec2 n=q/l;
 float day=smoothstep(5.,9.,H)*(1.-smoothstep(17.,21.5,H));float ang=mix(.62,.30,smoothstep(6.,13.,H))-.62*smoothstep(13.,20.,H);vec2 sd=vec2(sin(ang),cos(ang));
 float s=max(dot(n,sd),0.),near=pow(s,60.),wide=pow(s,7.);
 vec3 col=vec3(.0035,.005,.012)+stars(p+vec2(T*.0006,0),46.,T)*(1.-.55*near)*smoothstep(-.02,.16,d);
 float mw=fb3(p*2.2+vec2(3.,1.))*fb3(vec2(p.x*.9+p.y*1.4,p.y*3.-p.x)*1.7);col+=vec3(.045,.05,.085)*pow(mw,2.)*4.*smoothstep(.0,.35,d);
 float up=max(d,0.);
 vec3 air=vec3(.10,.34,1.)*exp(-up*17.)*(.26+1.15*wide)+vec3(.35,.72,1.)*exp(-up*62.)*(.35+1.7*wide)+vec3(1.,.78,.52)*exp(-up*88.)*near*2.6;
 vec2 sp=c+sd*(rad+.006);float sl=length(p-sp);air+=vec3(1.,.86,.66)*(.020/(sl*sl*9.+.012))*(.35+.75*day)+vec3(1.,.55,.28)*exp(-sl*5.2)*.34;
 vec3 g=vec3(0);if(d<0.){float z=sqrt(max(rad*rad-l*l,0.));vec2 m=vec2(q.x/(z+.62),q.y/(z+.62)+.0)*3.1;m.x+=T*.0022;
  float land=smoothstep(.49,.56,fbm(m*1.35+4.)),cl=fbm(m*2.7+vec2(T*.0035,9.)+fb3(m*3.)*.9);cl=smoothstep(.46,.82,cl);
  float lit=smoothstep(-.02,1.05,wide*1.15+near*.5);vec3 sea=mix(vec3(.004,.012,.03),vec3(.02,.12,.30),lit),gr=mix(vec3(.006,.010,.014),vec3(.10,.15,.10),lit);
  g=mix(sea,gr,land);vec2 cg=m*26.;float town=pow(n2(cg),7.)*pow(fb3(m*6.+2.),2.)*9.+pow(n2(cg*2.6),16.)*2.2*smoothstep(.45,.7,fb3(m*5.));g+=vec3(1.,.62,.28)*town*land*(1.-lit)*(1.-cl*.8)*.75*smoothstep(.16,.62,z);
  g=mix(g,mix(vec3(.018,.026,.046),vec3(.78,.86,.98),lit*.92),cl*(.32+.6*lit));
  float rim=exp(d*15.);g+=vec3(.10,.38,1.)*rim*(.20+1.05*wide)+vec3(.55,.82,1.)*exp(d*70.)*(.18+1.5*wide)+vec3(1.,.7,.42)*exp(d*46.)*near*1.6;g*=mix(.55,1.,smoothstep(-1.1,-.05,d));}
 float e=smoothstep(-.0022,.0022,d);col=mix(g,col+air,e);return aces(col*1.12);}`,
    // Mountains, mist and a lake. The sun, the moon and the light are where they are at this hour.
    horizon: `float hh(vec2 p){float a=fract(p.x*.7548777+p.y*.5698403);return fract(a*a*97.3+a*31.7);}
float nh(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);} // steadier than n2: ridges have no steps
float hill(float x,float s,float o){float v=0.,a=.5;for(int i=0;i<6;i++){float k=nh(vec2(x*s+o,float(i)*7.+floor(o)));v+=a*(1.-abs(2.*k-1.));s*=2.07;a*=.46;}return v;}
float trees(vec2 p,float base,float k,float tall,float o){float m=0.,e=1.1/R.y;for(int j=0;j<3;j++){float kk=k*(1.+float(j)*.43),x=p.x*kk+o+float(j)*3.7,g=floor(x);for(int d=-1;d<2;d++){float c=g+float(d),r=h1(vec2(c,o+float(j)*5.)),h=tall*(.42+.58*r)*(1.-.13*float(j)),cx=c+.5+(h1(vec2(c,o+9.))-.5)*.8,t=(base+h-p.y)/h;if(t<0.)continue;
 float s=t*(8.+4.*r),w=h*(.026*min(t*7.,1.)+.235*pow(min(t,1.),.92)*(.58+.50*fract(s))+.018*n2(vec2(p.x*kk*30.,s*3.)));m=max(m,smoothstep(w+e,w-e,abs(x-cx)/kk)*smoothstep(0.,.02,t));}}return m;}
float shore(float x){return -.485+.30*pow(smoothstep(.38,1.05,abs(x+.04)),1.4)+.012*sin(x*7.);}
float near(vec2 p){float b=shore(p.x),g=smoothstep(.30,.95,abs(p.x+.04));float m=smoothstep(b+.0012,b-.0012,p.y);if(p.y<b+.30)m=max(m,trees(p,b-.012,mix(15.,9.,step(.55,abs(p.x+.04))),.055+.17*g,9.));return m;}
vec3 lo,hi,sunc;vec2 sp;float el,dayk,dusk,night;
void light(){float a=(H-6.4)/11.8;el=sin(clamp(a,-.35,1.35)*3.14159);dayk=smoothstep(.02,.55,el);dusk=exp(-pow((el-.08)*3.1,2.));night=1.-smoothstep(-.42,.06,el);sp=vec2(mix(-.62,.66,a),-.02+.50*el);
 hi=mix(mix(vec3(.030,.050,.150),vec3(.045,.200,.640),dayk),vec3(.115,.095,.340),dusk*.75);lo=mix(mix(vec3(.050,.085,.210),vec3(.55,.78,.97),dayk),H<12.?vec3(1.12,.66,.42):vec3(1.10,.44,.25),dusk*.86);sunc=mix(vec3(1.,.95,.86),vec3(1.,.55,.28),dusk);}
vec3 sky(vec2 p){float y=clamp((p.y+.12)/.72,0.,1.);vec3 c=mix(lo,hi,pow(y,.62));c=mix(c,H<12.?vec3(.86,.50,.60)*.8:vec3(.93,.34,.46)*.66,dusk*.55*exp(-pow((y-.34)*4.2,2.)));
 c+=(stars(p+vec2(T*.0005,0.),42.,T)*1.1+vec3(.05,.06,.11)*pow(fb3(p*2.3+vec2(p.y*2.,1.)),2.)*1.4)*night*smoothstep(.05,.4,y)*smoothstep(.034,.040,length(p-vec2(.40,.27)));
 float d=length(p-sp);c+=sunc*(exp(-d*4.2)*.42+exp(-d*13.)*.55+smoothstep(.040,.034,d)*2.4)*(1.-night);
 vec2 mp=vec2(.40,.27);float m=length(p-mp);float disc=smoothstep(.0355,.0335,m);float cut=smoothstep(.0345,.0365,length(p-mp-vec2(.013,.007)));c+=night*(vec3(.95,.95,.88)*disc*(.07+1.02*cut)*(.86+.14*n2(p*70.))+vec3(.32,.40,.62)*(exp(-m*7.)*.26+exp(-m*26.)*.34));
 float cl=fbm(vec2(p.x*1.15+T*.0035,p.y*4.6+1.)+fb3(p*vec2(2.,5.))*.55);float band=smoothstep(.0,.16,p.y+.02)*smoothstep(.62,.20,p.y);float k=smoothstep(.50,.80,cl)*band;vec3 cc=mix(mix(vec3(.10,.13,.24),vec3(1.,1.,1.),dayk),vec3(1.15,.50,.42),dusk*.85);c=mix(c,cc+sunc*exp(-d*3.4)*.35*(1.-night),k*mix(.34,.72,dayk+dusk*.4));return c;}
vec3 land(vec2 q,float up){vec3 c=sky(q);vec2 ls=normalize(mix(sp,vec2(.40,.27),night)-vec2(0.,-.18));vec3 lc=mix(sunc*(.55+.65*dayk),vec3(.30,.38,.60)*.55,night);
 for(int i=0;i<5;i++){float f=float(i)/4.;float s=mix(1.05,1.9,f),o=3.7+float(i)*11.3,b=mix(-.115,-.275,f),amp=mix(.40,.150,f)*(i==0?1.:.92);float env=i==0?(.42+.62*exp(-pow((q.x-.16)*1.55,2.))):(.60+.40*sin(q.x*1.7+float(i)*2.1));
  float h=b+amp*hill(q.x,s,o)*env,e=.0016;float in1=smoothstep(h+e,h-e,q.y);if(in1<=0.)continue;float dd=h-q.y;
  float dx=.006,wx=q.x+dd*(n2(vec2(q.x*3.1+dd*2.,float(i)*3.))-.5)*2.6,sl=(hill(wx+dx,s,o)-hill(wx-dx,s,o))*amp*env/(2.*dx)*exp(-dd*3.5);float rock=fb3(vec2(q.x*13.+dd*9.,q.y*21.)+float(i)*5.);float side=sl*1.15+(rock-.44)*2.3+(n2(vec2(q.x*46.+dd*60.,q.y*30.))-.5)*.8;float lit=clamp(.42-side*ls.x*1.2,0.,1.);
  vec3 body=mix(vec3(.105,.125,.165),mix(vec3(.030,.052,.060),vec3(.050,.095,.060),dayk),f);vec3 g=body*(lo*.42+hi*.55+.035)+body*lc*lit*2.1;
  if(i<2){float sn=smoothstep(.055,.0,dd-(.115-.07*float(i))*(.35+1.15*rock)*env)*smoothstep(-.06,.03,h-b-.10);g=mix(g,(lo*.35+hi*.55+.05)+lc*lit*.95,sn*.92);}
  float mist=mix(.80,.10,pow(f,.75))+.34*exp(-max(q.y-b+.02,0.)*13.);g=mix(g,mix(lo,hi,.24)*mix(.86,.62,f),clamp(mist,0.,.93));c=mix(c,g,in1);}
 float tb=-.268+.030*fb3(vec2(q.x*3.,2.))+.012*sin(q.x*2.3+1.);float t1=max(smoothstep(tb+.0012,tb-.0012,q.y),q.y<tb+.07?trees(q,tb-.004,46.,.046,5.):0.);c=mix(c,mix(vec3(.010,.020,.024),lo*.22,.45),t1*.95);
 if(up>.5)c=mix(c,vec3(.0035,.007,.010)+lo*.016,near(q));return c;}
vec3 scene(vec2 p,vec2 uv){light();float w=-.262;if(p.y>=w)return aces(land(p,1.)*1.06);
 float dep=w-p.y;vec2 q=vec2(p.x,w+dep*.95);float r=(n2(vec2(p.x*6.,dep*70./(.25+dep)-T*.35))-.5)+.5*(n2(vec2(p.x*22.+T*.2,dep*170./(.3+dep)+T*.5))-.5);q.x+=r*.020*(.2+dep*2.6);q.y+=r*.030*(.25+dep*2.2);
 vec3 c=land(q,0.);c=mix(c*vec3(.78,.86,.94),hi*.30,smoothstep(0.,.36,dep)*.55);vec2 s=mix(sp,vec2(.40,.27),night);float gl=exp(-pow((p.x-s.x)*(5.5-dep*7.),2.))*smoothstep(.10,.42,r+.22)*(.25+dep);c+=mix(sunc*(.55+dusk*.8),vec3(.40,.48,.68)*.5,night)*gl;c+=mix(lo,hi,.3)*.30*exp(-dep*42.);
 c=mix(c,vec3(.0035,.007,.010)+lo*.016,near(p));return aces(c*1.06);}`,
    // Big folds of coloured light, from deep blue to peach.
    bloom: `vec3 ramp(float t){t=clamp(t,0.,1.);vec3 a=vec3(.012,.035,.20),b=vec3(.03,.20,.95),c=vec3(.36,.12,.95),d=vec3(1.,.20,.55),e=vec3(1.,.58,.50);return t<.25?mix(a,b,smoothstep(0.,.25,t)):t<.5?mix(b,c,smoothstep(.25,.5,t)):t<.75?mix(c,d,smoothstep(.5,.75,t)):mix(d,e,smoothstep(.75,1.,t));}
vec3 scene(vec2 p,vec2 uv){float t=T*.035;p.x*=.92;vec3 col=mix(vec3(.02,.05,.24),vec3(.05,.30,1.),smoothstep(-.4,.6,p.y+.25*p.x));col+=vec3(.30,.10,.55)*exp(-dot(p-vec2(.75,.35),p-vec2(.75,.35))*2.2);
 for(int i=0;i<6;i++){float f=float(i)/5.;float x=p.x;float y=mix(.36,-.60,f)+.23*sin(x*1.25+f*3.9+t*(1.+.4*f))+.075*sin(x*2.7-f*6.3-t*1.4)-.16*x*(1.-1.7*f);float d=y-p.y,aa=1.4/R.y,in1=smoothstep(-aa,aa,d),e=max(d,0.);
  float h=.10+.86*f+.20*sin(x*1.1+f*5.+t*.8)-.42*e+.10*x;vec3 c=ramp(h);float fold=.5+.5*sin(x*2.1+f*8.+e*5.+t);vec3 l=c*(.42+.80*exp(-e*2.5)*(.62+.38*fold));l+=mix(c,vec3(1.),.5)*exp(-e*20.)*(.10+.30*fold);l+=vec3(1.,.96,.92)*exp(-e*130.)*(.06+.20*fold);l*=mix(.55,1.,exp(-e*.8));
  col*=1.-.50*exp(-max(-d,0.)*8.5)*(1.-in1);col=mix(col,l,in1);}
 col*=1.-.16*dot(p*vec2(.55,.8),p*vec2(.55,.8));return aces(col*1.02);}`,
    // Long waves at night, with a little light along the top of each.
    midnight: `vec3 scene(vec2 p,vec2 uv){float t=T*.045;vec3 k=mix(A,vec3(.62,.60,.56),.45);vec3 col=mix(vec3(.004,.0045,.005),vec3(.0105,.0115,.013),smoothstep(.9,.0,uv.y))+vec3(.020,.022,.025)*exp(-dot(p-vec2(0.,-.62),p-vec2(0.,-.62))*2.6);
 for(int i=0;i<6;i++){float f=float(i),s=mod(f,2.)*2.-1.;float x=p.x*(.62+.07*f)+s*t*(.8+.12*f)+f*2.3;float y=.20-.105*f+.085*sin(x*1.55)+.040*sin(x*2.9+f*1.7-t)+.05*s*p.x;float d=y-p.y,in1=smoothstep(-.0016,.0016,d);
  float side=smoothstep(-1.05,-.1,s*p.x+.42*sin(t*.7+f*1.9))*smoothstep(1.15,.15,s*p.x);float lit=exp(-max(d,0.)*(15.+f*2.))*(.095+.06*sin(f*2.4+t)+.075*f/5.)*side;vec3 body=mix(vec3(.0065,.007,.008),vec3(.012,.013,.015),f/5.);col=mix(col,body+k*lit*1.25+col*.35,in1);}
 return aces(col*1.35);}`,
    // Folds of silk in the accent colour.
    silk: `vec3 scene(vec2 p,vec2 uv){float t=T*.05;vec3 a=A,b=hue(A,.62)*1.05,k=mix(hue(A,1.25),vec3(1.,.72,.80),.30);
 vec3 col=mix(a*.05+.006,a*.13,uv.y);
 for(int i=0;i<8;i++){float f=float(i)/7.;float x=p.x*(.85+.35*f);
  float y=mix(.50,-.62,f)+.17*sin(x*1.5+t*(1.1+f)+f*5.1)+.07*sin(x*3.3-t*1.3+f*11.)+.035*sin(x*6.1+t+f*3.)+.13*p.x*(f-.45);float d=y-p.y;
  float in1=smoothstep(-.0016,.0016,d),dd=max(d,0.);vec3 c=mix(mix(a,b,smoothstep(.1,.6,f+.25*sin(x*1.2+f*4.))),k,smoothstep(.55,1.1,f+.22*sin(x*1.7+t)));
  float fold=.5+.5*sin(x*2.3+f*7.+dd*7.+t);vec3 l=c*(.10+.62*exp(-dd*3.4)*(.55+.45*fold))+(c*.5+.5)*exp(-dd*26.)*(.16+.42*fold)+vec3(1)*exp(-dd*150.)*.16*fold;
  col*=1.-.55*exp(-max(-d,0.)*9.)*(1.-in1);col=mix(col,l,in1);}
 col*=1.-.35*dot(p,p);return aces(col*1.25);}`,
    // Northern lights over a mountain lake.
    aurora: `float ridge(float x,float s,float o){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*(1.-abs(2.*n2(vec2(x*s+o,float(i)*7.1+o))-1.));s*=2.03;a*=.48;}return v;}
vec3 sky(vec2 p){float y=p.y;vec3 c=mix(vec3(.010,.030,.060),vec3(.004,.008,.024),smoothstep(-.1,.55,y))+vec3(.02,.05,.07)*exp(-max(y+.12,0.)*7.);c+=stars(p,40.,T)*smoothstep(-.05,.2,y);
 float t=T*.035;for(int i=0;i<4;i++){float f=float(i),x=p.x*(1.1+f*.16)+f*2.7;float bend=fb3(vec2(x*1.2+t*(.9+.2*f),t*.7+f*3.))-.45;float edge=-.02+.10*f+.30*bend+.05*sin(x*2.+t*3.);float u=y-edge;
  float ray=.45+.55*n2(vec2(x*17.+bend*22.,t*3.+f))+.35*n2(vec2(x*52.+bend*40.,t*5.));float b=smoothstep(-.012,.03,u)*exp(-max(u,0.)*(4.6-f*.5))*ray*smoothstep(1.35,.2,abs(p.x-.25*sin(t+f)));float amp=(.62-.10*f)*(.55+.45*sin(t*1.7+f*1.9));
  c+=b*amp*mix(mix(vec3(.10,1.,.52),vec3(.08,.72,.92),smoothstep(.02,.20,u)),vec3(.58,.20,.92),smoothstep(.12,.42,u));}return c;}
vec3 scene(vec2 p,vec2 uv){float water=-.215;vec2 q=p;float under=step(p.y,water);if(p.y<water){float dep=water-p.y;q.y=water+dep*.92;q.x+=(n2(vec2(p.x*9.,dep*90.-T*.5))-.5)*.030*(.25+dep*2.4);q.y+=(n2(vec2(p.x*14.,dep*150.+T*.7))-.5)*.022*(.3+dep*2.);}
 vec3 c=sky(q);vec3 fog=vec3(.030,.085,.105);
 float m1=-.20+.21*ridge(q.x*.55,1.15,3.)*(.55+.45*smoothstep(1.,.0,abs(q.x+.35)));float m2=-.225+.155*ridge(q.x*.8,1.5,11.7);float m3=-.235+.085*ridge(q.x,2.4,27.);
 float e=.0018;float s1=smoothstep(m1+e,m1-e,q.y),s2=smoothstep(m2+e,m2-e,q.y),s3=smoothstep(m3+e,m3-e,q.y);float snow=smoothstep(.02,.10,q.y-m2+.06)*n2(vec2(q.x*30.,q.y*60.));
 c=mix(c,mix(vec3(.016,.032,.050)+vec3(.05,.10,.11)*snow*.5,fog,smoothstep(.12,-.22,q.y)*.75),s1);c=mix(c,mix(vec3(.007,.016,.026),fog*.8,smoothstep(.02,-.25,q.y)*.7),s2);c=mix(c,vec3(.0025,.006,.010),s3);
 if(under>.5){float dep=water-p.y;c*=mix(.80,.34,smoothstep(0.,.34,dep));c+=vec3(.006,.016,.022);}c+=fog*.35*exp(-abs(p.y-water)*46.);return aces(c*1.35);}`,
    // Slow light in deep glass, in the accent colour.
    glass: `vec3 scene(vec2 p,vec2 uv){float t=T*.045;vec2 q=p*1.15;for(int i=1;i<6;i++){float f=float(i);q.x+=.42/f*sin(f*1.55*q.y+t*1.1+f*1.7);q.y+=.36/f*cos(f*1.35*q.x-t*.9+f*2.6);}
 float v=.5+.5*sin(q.x*1.7+q.y*1.3);float e=.5+.5*sin(q.x*3.1-q.y*2.2+1.);vec3 a=A,b=hue(A,.60),k=mix(hue(A,1.30),vec3(1.,.70,.62),.35);
 vec3 c=mix(a*.055+.008,a*.60,smoothstep(.10,.95,v));c=mix(c,b*.72,smoothstep(.45,1.,e)*.62);c=mix(c,k*.80,smoothstep(.78,1.08,v*e+.16)*.62);
 float g=pow(max(1.-abs(v-.72)*5.,0.),3.);c+=vec3(1.,.97,.92)*g*.10+a*pow(max(1.-abs(e-.6)*7.,0.),4.)*.12;c*=1.-.55*dot(p*vec2(.8,1.),p*vec2(.8,1.));return aces(c*1.25);}`,
  };
  // How sharp and how often each one is drawn. They move so slowly that this is all they need, and it leaves the graphics card free.
  const COST = { horizon: [.8, 66], orbit: [1, 66], silk: [1, 40], aurora: [.75, 50], glass: [.5, 40], midnight: [1, 50], bloom: [1, 50] }, calm = matchMedia("(prefers-reduced-motion: reduce)");
  let cv = null, gl = null, prog = null, loc = {}, id = "", raf = 0, on = false, resting = false, scale = 1, last = 0, t0 = performance.now(), slow = 0, n = 0, still = false, accent = [.18, .49, .96];
  const srgb = (hex) => (hex.match(/\w\w/g) || ["2f", "7d", "f6"]).map((x) => Math.pow(parseInt(x, 16) / 255, 1.7));
  function build(name) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}")); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, HEAD + SCENES[name] + TAIL)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    if (prog) gl.deleteProgram(prog); prog = p; gl.useProgram(p); for (const k of ["R", "T", "H", "A"]) loc[k] = gl.getUniformLocation(p, k);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const at = gl.getAttribLocation(p, "a"); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  }
  function size() { const k = Math.min(devicePixelRatio || 1, 3840 / Math.max(1, cv.clientWidth)) * scale * COST[id][0], w = Math.max(2, Math.round(cv.clientWidth * k)), h = Math.max(2, Math.round(cv.clientHeight * k)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); } }
  function paint(now, hour) {
    if (!gl || gl.isContextLost()) return; size(); const d = new Date(), h = hour ?? d.getHours() + d.getMinutes() / 60;
    gl.uniform2f(loc.R, cv.width, cv.height); gl.uniform1f(loc.T, (now - t0) / 1000 + 40); gl.uniform1f(loc.H, h); gl.uniform3f(loc.A, ...accent); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function loop(now) { // fewer pixels on slow computers, a still picture on very slow ones
    raf = requestAnimationFrame(loop); const gap = COST[id][1]; if (now - last < gap - 6) return; const dt = now - last; last = now; paint(now);
    if (dt < 600) { slow += dt; if (++n === 40) { const per = slow / 40; slow = n = 0; if (per > gap + 34) { if (scale > .45) scale *= .72; else { still = true; pause(); } } } }
  }
  // One small picture tells how fast this graphics card is, so a slow one never has to struggle first.
  function measure() {
    const px = new Uint8Array(4), one = () => { const t = performance.now(); paint(t); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
    scale = .25; still = false; one(); const full = Math.min(one(), one()) * 16; scale = full < 22 ? 1 : full < 44 ? .7 : full < 90 ? .5 : .35; still = full > 170; return full;
  }
  function pause() { cancelAnimationFrame(raf); raf = 0; }
  function go() { if (!on || resting || raf || !gl || document.hidden) return; if (still || calm.matches) return paint(performance.now()); last = 0; raf = requestAnimationFrame(loop); }
  document.addEventListener("visibilitychange", () => (document.hidden ? pause() : go())); addEventListener("resize", () => { if (on && !raf) paint(performance.now()); });
  window.LIVEWALL = {
    names: { horizon: "Horizon", bloom: "Bloom", midnight: "Midnight", orbit: "Orbit", silk: "Silk", aurora: "Aurora", glass: "Glass" },
    // Puts scene `name` on the canvas; false when this computer can't draw it.
    show(canvas, name, hex) { if (cv !== canvas) { pause(); const dead = gl; if (dead) setTimeout(() => dead.getExtension("WEBGL_lose_context")?.loseContext(), 900); cv = canvas; gl = canvas.getContext("webgl", { antialias: false, depth: false, stencil: false, alpha: false, powerPreference: "low-power", preserveDrawingBuffer: false }); prog = null; if (!gl) return false; canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (cv === canvas) pause(); }); canvas.addEventListener("webglcontextrestored", () => { if (cv !== canvas) return; prog = null; try { build(id); go(); } catch {} }); } if (hex) accent = srgb(hex); try { if (id !== name || !prog) { build(id = name); this.cost = Math.round(measure()); } } catch (e) { console.warn("[wallpaper]", e.message); return false; } on = true; paint(performance.now()); go(); return true; },
    tint(hex) { accent = srgb(hex); if (on && !raf) paint(performance.now()); }, rest(v) { if (v === resting) return; resting = v; v ? pause() : go(); }, off() { on = false; pause(); cv = gl = prog = null; }, running: () => !!raf,
    copy(fn) { if (!on || !gl) return; paint(performance.now()); fn(cv); }, // hands over the picture that was just drawn
    draw(hour, seconds) { t0 = performance.now() - (seconds ?? 0) * 1000; paint(performance.now(), hour); },
  };
})();
