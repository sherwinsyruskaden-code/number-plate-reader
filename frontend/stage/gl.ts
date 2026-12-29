/** Shared by both drawings: colours, program setup and what the page has told the worker. */
import type { Scene } from "../scene";

export const room = {
  scene: {
    dark: false,
    mood: "overview",
    work: null,
    hold: false,
    lift: false,
  } as Scene,
  still: false,
  hidden: false,
};

/** Without a real graphics card the pictures are drawn once and left still. */
export function software(gl: WebGLRenderingContext) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  return /swiftshader|llvmpipe|basic render|software/i.test(String(name));
}

/** Light colours shared by the light field and the embossed plate, as sRGB triples. */
export type Rgb = [number, number, number];
const hex = (s: string): Rgb => [
  parseInt(s.slice(0, 2), 16) / 255,
  parseInt(s.slice(2, 4), 16) / 255,
  parseInt(s.slice(4, 6), 16) / 255,
];
export const LIGHT = {
  /* Deep night: petrol sky, sodium lamps, one line of first light. */
  night: {
    top: hex("060d10"),
    mid: hex("0c2529"),
    glow: hex("b4541a"),
    hot: hex("ffb765"),
    ground: hex("080f11"),
  },
  /* Dawn: pale celadon above a peach horizon. */
  dawn: {
    top: hex("c3d9d6"),
    mid: hex("e3ebe2"),
    glow: hex("ffd0a3"),
    hot: hex("fff3dc"),
    ground: hex("d5e0dc"),
  },
};

/** Link a program without stopping the page while the driver translates it. */
export async function compile(gl: WebGLRenderingContext, fragment: string) {
  const program = gl.createProgram()!;
  const add = (type: number, source: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  };
  add(
    gl.VERTEX_SHADER,
    "attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}",
  );
  add(gl.FRAGMENT_SHADER, fragment);
  gl.bindAttribLocation(program, 0, "a");
  gl.linkProgram(program);
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  if (parallel)
    while (
      !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) &&
      !gl.isContextLost()
    )
      await new Promise((done) => setTimeout(done, 30));
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const cache = new Map<string, WebGLUniformLocation | null>();
  return (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
    return cache.get(name)!;
  };
}
