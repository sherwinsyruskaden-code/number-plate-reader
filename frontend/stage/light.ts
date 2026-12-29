/**
 * The living light behind the interface: a horizon, out-of-focus lamps and their reflection on a
 * wet surface with a trace of petrol film. Drawn at about a third of the screen resolution, 30
 * times a second while something moves, 12 when it only drifts, and not at all when the page is
 * hidden, footage is playing or nobody has touched the page for a minute.
 */
import { compile, LIGHT, room, software, type Rgb } from "./gl";

const FRAGMENT = `
precision highp float;
uniform vec2 uR; uniform float uT,uHor,uWarm,uZoom,uCam,uWork,uWorkOn,uRise,uDark,uLift;
uniform vec2 uP; uniform vec4 uDock;
uniform vec3 uTop,uMid,uGlow,uHot,uGround;
uniform vec4 uLamp[12]; uniform vec3 uTint[12];
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.55+noise(p*2.1+7.3)*.29+noise(p*4.3+1.7)*.16;}
vec3 sky(float x,float y){
  float n=fbm(vec2(x*1.1-uT*.014+uCam*.3,y*1.9+uT*.017));
  vec3 c=mix(uMid,uTop,smoothstep(0.,.62,y+(n-.5)*.34));
  float g=exp(-y*(7.5-4.*n))*(.25+1.25*n*n*1.6);
  c=mix(c,uGlow,clamp(g*uWarm,0.,.96));
  float line=exp(-y*34.)*(.15+1.1*n*n)*uWarm;
  return mix(c,uHot,clamp(line,0.,1.));
}
vec3 lamps(vec3 c,vec2 q,float squash,float power){
  for(int i=0;i<12;i++){
    vec4 k=uLamp[i]; float r=k.z;
    vec2 v=q-k.xy; v.y*=squash; float l=length(v);
    float disc=smoothstep(r,r*.72,l)*(.5+.5*smoothstep(0.,r,l));
    c=mix(c,uTint[i],disc*power*k.w);
  }
  return c;
}
vec3 scene(vec2 uv){
  float asp=uR.x/uR.y;
  vec2 p=vec2((uv.x-.5)*asp-uP.x*.012,uv.y);
  float hz=uHor-uP.y*.018+(uRise-1.)*.35;
  float up=(p.y-hz)/uZoom;
  float a=mix(.42,.9,uDark);
  vec3 c;
  if(up>0.){ c=lamps(sky(p.x,up),vec2(p.x,up*uZoom),1.,a); }
  else {
    float d=-up;
    float n=noise(vec2(p.x*7.,d*46./(d+.22)+uT*.16));
    float n2=noise(vec2(p.x*2.2+4.,d*17.-uT*.08));
    float x=p.x+(n-.5)*.10*(.15+d)+(n2-.5)*.07*d;
    c=mix(uGround,sky(x,d*.95),.72*exp(-d*1.5));
    c=lamps(c,vec2(x,d*uZoom),.17,a*.6*exp(-d*2.4));
    float t=fbm(vec2(p.x*1.5+uCam*.4,d*3.4)+uT*.012);
    vec3 film=.5+.5*cos(t*15.+d*5.+vec3(.2,1.5,3.1));
    film=mix(film,vec3(film.g*.35,film.g*.75,film.b*.7),.45);
    float amt=smoothstep(.38,.72,t)*smoothstep(0.,.25,d)*mix(.17,.12,uDark);
    c=uDark>.5?c+film*amt*.8:mix(c,vec3(.7,.72,.66)+vec3(.3,.24,.2)*film,amt*2.2);
  }
  // A recording being worked on lights the horizon from the left up to its progress.
  float xw=(uWork-.5)*asp; float dx=p.x-xw;
  float band=exp(-abs(p.y-hz)*70.);
  float trail=smoothstep(.02,-.02,dx)*(.35+.25*smoothstep(-1.2,0.,dx));
  float head=exp(-dx*dx*26.)*exp(-abs(p.y-hz)*9.)*(.78+.22*sin(uT*2.1));
  c=mix(c,uHot,clamp((band*trail+head)*uWorkOn,0.,.95));
  c=mix(c,uHot,uLift*.3*exp(-abs(p.y-hz)*2.2));
  return c;
}
void main(){
  vec2 px=gl_FragCoord.xy; vec2 uv=px/uR; float rim=0.;
  // The dock is a lens: light bends inwards along its edge.
  if(uDock.z>0.){
    vec2 q=px-uDock.xy; float r=min(uDock.z,uDock.w)*.7;
    vec2 k=abs(q)-uDock.zw+2.+r;
    float sd=length(max(k,0.))+min(max(k.x,k.y),0.)-r;
    float e=smoothstep(-r*.95,0.,sd)*step(sd,0.);
    uv=(px-q*e*e*1.15)/uR; rim=e*e*e*.2*step(sd,0.);
  }
  vec3 c=scene(uv);
  c+=rim*mix(vec3(.5),uHot,.6);
  c*=mix(1.,smoothstep(0.,1.,uRise)*.75+.25,uDark);
  c+=(h2(px+fract(uT))-.5)/160.;
  gl_FragColor=vec4(c,1);
}`;

type Mood = { hor: number; warm: number; zoom: number; cam: number };
const MOODS: Record<string, Mood> = {
  overview: { hor: 0.5, warm: 1, zoom: 1, cam: 0 },
  videos: { hor: 0.7, warm: 0.75, zoom: 1.25, cam: 0.55 },
  investigate: { hor: 0.3, warm: 0.85, zoom: 0.8, cam: 1.1 },
  sightings: { hor: 0.8, warm: 0.7, zoom: 1.1, cam: 1.65 },
  vehicles: { hor: 0.74, warm: 0.8, zoom: 1.3, cam: 1.85 },
  review: { hor: 0.84, warm: 0.6, zoom: 0.95, cam: 2.05 },
};
const DETAIL = 0.36;

/** Twelve lamps out of focus. The nearer ones are larger and drift further. */
const fract = (n: number) => n - Math.floor(n);
const chance = (n: number) => fract(Math.sin(n * 91.17) * 43758.55);
const LAMPS = Array.from({ length: 12 }, (_, i) => {
  const f = i + 1;
  const kind = chance(f * 5.3) < 0.62 ? 0 : chance(f * 2.9) < 0.5 ? 1 : 2;
  return {
    x: chance(f) - 0.5,
    y: chance(f * 7.7),
    near: 0.25 + 0.75 * chance(f * 3.1),
    power: 0.3 + 0.7 * chance(f * 11),
    kind,
  };
});
const SPREAD = 3.4;

export async function startLight(canvas: OffscreenCanvas, lost: () => void) {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: "low-power",
  });
  const at = gl && (await compile(gl, FRAGMENT));
  if (!gl || !at) return null;
  const still = room.still || software(gl);
  const mood = () => MOODS[room.scene.mood] || MOODS.overview;
  const now = {
    ...mood(),
    dark: room.scene.dark ? 1 : 0,
    on: 0,
    work: 0,
    lift: 0,
  };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let timer: ReturnType<typeof setTimeout> | 0 = 0;
  let rise = still ? 1 : 0,
    clock = 40,
    last = 0,
    touched = performance.now(),
    request = 0,
    slow = 0,
    scale = DETAIL,
    dead = false;
  const view = { width: 2, height: 2, dock: null as number[] | null };

  function resize() {
    canvas.width = Math.max(2, Math.round(view.width * scale));
    canvas.height = Math.max(2, Math.round(view.height * scale));
    gl!.viewport(0, 0, canvas.width, canvas.height);
  }
  function draw() {
    const { night, dawn } = LIGHT;
    const tone = (k: keyof typeof night) =>
      night[k].map((v, i) => dawn[k][i] + (v - dawn[k][i]) * now.dark) as Rgb;
    gl!.uniform2f(at!("uR"), canvas.width, canvas.height);
    gl!.uniform1f(at!("uT"), clock);
    gl!.uniform1f(at!("uHor"), now.hor);
    gl!.uniform1f(at!("uWarm"), now.warm);
    gl!.uniform1f(at!("uZoom"), now.zoom);
    gl!.uniform1f(at!("uCam"), now.cam);
    gl!.uniform1f(at!("uDark"), now.dark);
    gl!.uniform1f(at!("uRise"), rise);
    gl!.uniform1f(at!("uWork"), now.work);
    gl!.uniform1f(at!("uWorkOn"), now.on);
    gl!.uniform1f(at!("uLift"), now.lift);
    gl!.uniform2f(at!("uP"), pointer.x, pointer.y);
    gl!.uniform3fv(at!("uTop"), tone("top"));
    gl!.uniform3fv(at!("uMid"), tone("mid"));
    gl!.uniform3fv(at!("uGlow"), tone("glow"));
    gl!.uniform3fv(at!("uHot"), tone("hot"));
    gl!.uniform3fv(at!("uGround"), tone("ground"));
    const lamps: number[] = [],
      tints: number[] = [];
    const hot = tone("hot"),
      glow = tone("glow");
    const cool = [0.62, 0.93, 0.86],
      red = [1, 0.42, 0.3];
    for (const l of LAMPS) {
      let x = l.x * SPREAD - now.cam * l.near * 0.9 - pointer.x * l.near * 0.07;
      x = (fract(x / SPREAD + 0.5) - 0.5) * SPREAD;
      lamps.push(
        x * now.zoom,
        (0.03 + 0.2 * l.y * l.near) * now.zoom,
        (0.018 + 0.075 * l.near * l.near) * now.zoom,
        l.power,
      );
      hot.forEach((v, i) => {
        const own = [v, v * 0.2 + cool[i] * 0.8, red[i]][l.kind];
        tints.push(glow[i] * 0.28 + own * 0.72);
      });
    }
    gl!.uniform4fv(at!("uLamp"), lamps);
    gl!.uniform3fv(at!("uTint"), tints);
    const k = canvas.width / view.width;
    if (view.dock) {
      const [x, y, w, h] = view.dock;
      gl!.uniform4f(
        at!("uDock"),
        (x + w / 2) * k,
        canvas.height - (y + h / 2) * k,
        (w / 2) * k,
        (h / 2) * k,
      );
    }
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }
  /** Move everything towards its target. Returns how far there is still to go. */
  function advance(dt: number) {
    const m = mood(),
      ease = 1 - Math.exp(-dt * 3.2);
    let left = 0;
    const to = (key: keyof typeof now, target: number) => {
      left += Math.abs(target - now[key]);
      now[key] += (target - now[key]) * ease;
    };
    to("hor", m.hor);
    to("warm", m.warm);
    to("zoom", m.zoom);
    to("cam", m.cam);
    to("dark", room.scene.dark ? 1 : 0);
    to("on", room.scene.work === null ? 0 : 1);
    if (room.scene.work !== null) to("work", room.scene.work);
    to("lift", room.scene.lift ? 1 : 0);
    pointer.x += (pointer.tx - pointer.x) * ease * 0.8;
    pointer.y += (pointer.ty - pointer.y) * ease * 0.8;
    left += Math.abs(pointer.tx - pointer.x) + Math.abs(pointer.ty - pointer.y);
    left += 1 - rise;
    rise += (1 - rise) * (1 - Math.exp(-dt * 2.1));
    return left;
  }
  function frame(time: number) {
    request = 0;
    const gap = (time - last) / 1000;
    last = time;
    const dt = Math.min(0.1, Math.max(0.001, gap));
    clock += dt;
    const left = still ? (advance(50), 0) : advance(dt);
    const before = performance.now();
    draw();
    // Weak graphics hardware gets a coarser picture instead of a slower page.
    if (performance.now() - before > 14 && ++slow === 6 && scale > 0.2) {
      scale *= 0.6;
      slow = 0;
      resize();
    }
    if (still) return;
    const idle = performance.now() - touched;
    const settled = left < 0.01;
    if (
      settled &&
      (room.scene.hold || (idle > 60000 && room.scene.work === null))
    )
      return;
    schedule(settled ? 83 : 30);
  }
  function schedule(wait: number) {
    if (request || timer || dead || room.hidden) return;
    timer = setTimeout(() => {
      timer = 0;
      request = requestAnimationFrame(frame);
    }, wait);
  }
  function wake() {
    touched = performance.now();
    if (timer) clearTimeout(timer);
    timer = 0;
    schedule(performance.now() - last > 30 ? 0 : 24);
  }
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    dead = true;
    lost();
  });
  return {
    wake,
    view(width: number, height: number, dock: number[] | null) {
      Object.assign(view, { width, height, dock });
      resize();
      wake();
    },
    /** Pointer from -1 to 1. A loop that is already running keeps its pace. */
    move(x: number, y: number) {
      if (still) return;
      pointer.tx = x;
      pointer.ty = y;
      touched = performance.now();
      if (!request && !timer && !room.scene.hold) wake();
    },
  };
}
