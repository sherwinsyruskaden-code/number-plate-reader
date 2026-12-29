/**
 * A pressed number plate, ray traced on one small canvas: an aluminium blank under
 * retroreflective sheeting, raised characters and a foil mark. It is drawn only while it moves.
 */
import { compile, LIGHT, room, software, type Rgb } from "./gl";

const FRAGMENT = `
precision highp float;
uniform vec2 uR,uL; uniform mat3 uM; uniform sampler2D uTex; uniform float uDark,uIn;
uniform vec3 uTop,uMid,uGlow,uHot;
const vec3 B=vec3(2.08,.5,.035);
float rr(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
vec3 tex(vec2 p){return texture2D(uTex,clamp(p/(2.*B.xy)+.5,0.,1.)).rgb;}
float map(vec3 p){
  vec2 w=vec2(rr(p.xy,B.xy,.09),abs(p.z)-B.z);
  float d=min(max(w.x,w.y),0.)+length(max(w,0.))-.02;
  if(p.z>0.)d-=tex(p.xy).g*.026;
  return d*.8;
}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 env(vec3 r){
  float y=r.y;
  vec3 c=y>0.?mix(uMid,uTop,smoothstep(0.,.8,y)):mix(uMid,uTop,.6)*.55;
  c=mix(c,uGlow,exp(-abs(y+.04)*4.5)*.85);
  c+=uHot*exp(-abs(y+.02)*26.)*(.35+.65*smoothstep(-.6,.7,r.x));
  // Two long lamps overhead give the lacquer its travelling highlights.
  c+=uHot*smoothstep(.05,.0,abs(y-.34-r.x*.22))*.9*smoothstep(.9,.2,abs(r.x+.25));
  c+=vec3(.75,.95,.92)*smoothstep(.03,.0,abs(y-.55+r.x*.1))*.6*smoothstep(.8,.1,abs(r.x-.35));
  return c;
}
void main(){
  vec2 s=(gl_FragCoord.xy-.5*uR)/uR.x*5.35;
  vec3 ro=vec3(0,0,9.),rd=normalize(vec3(s,0.)-ro);
  vec3 o=ro*uM,d=rd*uM; // row vector product is the inverse rotation
  float t=7.2,near=1e3,hit=0.;
  for(int i=0;i<56;i++){
    float m=map(o+d*t); near=min(near,m); if(m<.0012){hit=1.;break;} t+=m; if(t>11.)break;
  }
  float px=5.35/uR.x;
  vec2 fall=s-vec2(.10,-.30);
  float shade=smoothstep(.42,-.45,rr(fall,vec2(1.98,.44),.2))*mix(.30,.62,uDark);
  if(hit<.5&&near>px*1.2){gl_FragColor=vec4(0,0,0,shade*uIn);return;}
  vec3 p=o+d*t; vec2 e=vec2(.0045,0);
  vec3 n=normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));
  float front=step(.6,n.z)*step(0.,p.z);
  vec3 tx=front>.5?tex(p.xy):vec3(0);
  vec3 N=uM*n,V=-rd,R=reflect(rd,N);
  vec3 P=uM*p;
  vec3 L=normalize(vec3(uL.x*2.6,uL.y*1.4,2.3)-P);
  float nl=max(dot(N,L),0.);
  vec3 H=normalize(L+V); float nh=max(dot(N,H),0.);
  float fr=.04+.96*pow(1.-max(dot(N,V),0.),5.);
  vec3 amb=mix(mix(uGlow,uMid,.35)*.8,mix(uTop,uMid,.3)*1.25,N.y*.5+.5);
  amb=mix(amb,vec3(dot(amb,vec3(.33))),.25);
  amb=mix(amb*1.02,amb*1.4+.24,uDark);
  // Glass-bead sheeting sends light back to whoever carries the lamp.
  float cell=.94+.06*step(.08,abs(fract((p.x+p.y*.58)*16.)-.5))*step(.08,abs(fract((p.x-p.y*.58)*16.)-.5));
  vec2 fromLamp=P.xy-uL*vec2(2.1,.75);
  float retro=exp(-dot(fromLamp,fromLamp)*.62);
  vec3 sheet=vec3(.93,.935,.90)*cell;
  float ink=smoothstep(.35,.65,tx.r);
  float foil=smoothstep(.75,.9,tx.b);
  float ind=smoothstep(.3,.45,tx.b)*(1.-foil);
  sheet=mix(sheet,vec3(.05,.17,.42),ind);
  vec3 alb=mix(sheet,vec3(.018,.02,.022),ink);
  vec3 c=alb*(amb+nl*mix(.28,.42,uDark)*mix(vec3(1),uHot,.35));
  c+=sheet*(1.-ink)*retro*mix(.10,.58,uDark)*mix(vec3(1),uHot,.25);
  c+=env(R)*(fr*mix(.9,1.2,ink)+.03);
  c+=uHot*pow(nh,ink>.5?90.:240.)*(ink>.5?.35:.7);
  if(front<.5){ c=env(R)*vec3(.80,.82,.82)+amb*.18; }
  else if(foil>.5){
    float a=dot(p.xy,vec2(6.,9.))+dot(R,vec3(9.,7.,0.));
    float wheel=.75+.25*sin(atan(p.y-.27,p.x+1.84)*24.);
    c=(.55+.45*cos(a+vec3(0.,1.9,3.6)))*(.45+nl*.6)*wheel+env(R)*.35;
  }
  c=c/(1.+max(c-.8,0.)*.7);
  float cover=hit>.5?1.:1.-clamp((near-px*.2)/px,0.,1.);
  cover*=uIn;
  float a=cover+shade*uIn*(1.-cover);
  gl_FragColor=vec4(c*cover,a);
}`;

export async function startPlate(canvas: OffscreenCanvas) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    powerPreference: "low-power",
  });
  const at = gl && (await compile(gl, FRAGMENT));
  if (!gl || !at) return null;
  const plain = software(gl);
  const still = room.still || plain;
  const rest = { x: -0.13, y: -0.3 };
  const entry = { x: 0.9, y: 0.75, z: 0.16, lx: 0.1, ly: 0.5, in: 0 };
  const now = { ...entry };
  const to = { x: rest.x, y: rest.y, z: -0.035, lx: 0.1, ly: 0.5, in: 1 };
  const speed = { x: 0, y: 0, z: 0, lx: 0, ly: 0, in: 0 };
  let dark = room.scene.dark ? 1 : 0,
    request = 0,
    last = 0,
    ready = false;

  function draw() {
    const [cx, sx, cy, sy, cz, sz] = [now.x, now.y, now.z].flatMap((a) => [
      Math.cos(a),
      Math.sin(a),
    ]);
    // Column-major: rotate about z, then x, then y.
    gl!.uniformMatrix3fv(at!("uM"), false, [
      cy * cz + sy * sx * sz,
      cx * sz,
      -sy * cz + cy * sx * sz,
      -cy * sz + sy * sx * cz,
      cx * cz,
      sy * sz + cy * sx * cz,
      sy * cx,
      -sx,
      cy * cx,
    ]);
    const { night, dawn } = LIGHT;
    const tone = (k: keyof typeof night) =>
      night[k].map((v, i) => dawn[k][i] + (v - dawn[k][i]) * dark) as Rgb;
    gl!.uniform2f(at!("uR"), canvas.width, canvas.height);
    gl!.uniform2f(at!("uL"), now.lx, now.ly);
    gl!.uniform1f(at!("uDark"), dark);
    gl!.uniform1f(at!("uIn"), Math.min(1, now.in));
    gl!.uniform3fv(at!("uTop"), tone("top"));
    gl!.uniform3fv(at!("uMid"), tone("mid"));
    gl!.uniform3fv(at!("uGlow"), tone("glow"));
    gl!.uniform3fv(at!("uHot"), tone("hot"));
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }
  function frame(time: number) {
    request = 0;
    const dt = Math.min(0.033, (time - last) / 1000 || 0.016);
    last = time;
    let left = 0;
    for (const k of Object.keys(now) as (keyof typeof now)[]) {
      // A damped spring with the weight of a sheet of metal.
      speed[k] += ((to[k] - now[k]) * 46 - speed[k] * 10.5) * dt;
      now[k] += speed[k] * dt;
      left += Math.abs(to[k] - now[k]) + Math.abs(speed[k]);
    }
    const tone = room.scene.dark ? 1 : 0;
    left += Math.abs(tone - dark);
    dark += (tone - dark) * (1 - Math.exp(-dt * 3.2));
    if (still) {
      Object.assign(now, to);
      dark = tone;
      left = 0;
    }
    draw();
    if (left > 0.004) wake();
  }
  function wake() {
    if (ready && !request && !room.hidden)
      request = requestAnimationFrame(frame);
  }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
  ])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  return {
    wake,
    /** Pointer from the middle of the plate, in plate widths and heights. */
    move(x: number, y: number) {
      if (still || !ready) return;
      const soft = (v: number) => Math.tanh(v * 1.3);
      to.y = rest.y + soft(x) * 0.42;
      to.x = rest.x - soft(y * 0.8) * 0.26;
      to.lx = soft(x) * 1.15;
      to.ly = soft(y) * 1.2;
      wake();
    },
    size(width: number, height: number, density: number) {
      // Drawn larger than shown, so the metal edges come out smooth.
      const ratio = plain ? 1 : Math.min(density * 1.75, 2.25);
      const w = Math.round(width * ratio),
        h = Math.round(height * ratio);
      if (!w || !h || (canvas.width === w && canvas.height === h)) return;
      canvas.width = w;
      canvas.height = h;
      gl!.viewport(0, 0, w, h);
      wake();
    },
    hang(picture: ImageBitmap) {
      const { RGB, UNSIGNED_BYTE, TEXTURE_2D } = gl;
      gl.texImage2D(TEXTURE_2D, 0, RGB, RGB, UNSIGNED_BYTE, picture);
      picture.close();
      Object.assign(now, entry);
      Object.assign(speed, { x: 0, y: 0, z: 0, lx: 0, ly: 0, in: 0 });
      ready = true;
      wake();
    },
    rest() {
      ready = false;
    },
  };
}
