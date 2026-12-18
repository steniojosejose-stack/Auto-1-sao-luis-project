/*!
 * framegen-webgl2.js
 * Frame Generation (interpolacao de quadros) em WebGL 2.0 puro.
 *
 * Reimplementacao independente da ideia usada por AMD FSR 3 / FidelityFX Frame Generation:
 *   1. pirâmide de luma
 *   2. fluxo óptico bidirecional (block matching coarse-to-fine, refinamento sub-pixel)
 *   3. filtro de mediana vetorial
 *   4. interpolação com seleção de candidato por erro fotométrico + fallback
 *
 * NAO e codigo da AMD e nao e uma traducao do DLL DX12.
 * Requer: WebGL2 + EXT_color_buffer_float (ou EXT_color_buffer_half_float).
 *
 * Uso:
 *   const fg = new FrameGenGL(gl, { width: 960, height: 540 });
 *   fg.pushFrame(canvasOuVideo);        // a cada frame REAL (calcula o fluxo)
 *   fg.interpolate(0.5);                // desenha frame intermediario no framebuffer atual
 *   fg.interpolate(1/3); fg.interpolate(2/3);   // 3x
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FrameGenGL = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 outColor;
`;

  const FS_BLIT = HEAD + `
uniform sampler2D uTex;
uniform float uFlip;
void main(){
  vec2 uv = vec2(vUv.x, mix(vUv.y, 1.0 - vUv.y, uFlip));
  outColor = vec4(texture(uTex, uv).rgb, 1.0);
}`;

  const FS_LUMA_DOWN = HEAD + `
uniform sampler2D uTex;
uniform vec2 uOff;
uniform float uLuma;
void main(){
  vec4 c = 0.25 * (texture(uTex, vUv + vec2( uOff.x,  uOff.y))
                 + texture(uTex, vUv + vec2(-uOff.x,  uOff.y))
                 + texture(uTex, vUv + vec2( uOff.x, -uOff.y))
                 + texture(uTex, vUv + vec2(-uOff.x, -uOff.y)));
  float l = uLuma > 0.5 ? dot(c.rgb, vec3(0.299, 0.587, 0.114)) : c.r;
  outColor = vec4(l, 0.0, 0.0, 1.0);
}`;

  const FS_REFINE = HEAD + `
uniform sampler2D uCur;   // luma do frame de origem
uniform sampler2D uRef;   // luma do frame alvo
uniform sampler2D uPrev;  // fluxo do nivel mais grosso (ou da iteracao anterior)
uniform vec2  uSize;
uniform vec2  uPrevScale;
uniform float uHasPrev;
uniform int   uRadius;
uniform int   uWin;
uniform float uInvCount;
uniform float uLambda;
float cw[25];
float sadAt(vec2 d){
  float s = 0.0; int k = 0;
  for (int j = -uWin; j <= uWin; j++) {
    for (int i = -uWin; i <= uWin; i++) {
      vec2 uv = vUv + (vec2(float(i), float(j)) + d) / uSize;
      float r = texture(uRef, uv).r;
      float e = abs(cw[k] - r);
      if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) e += 0.25;
      s += e; k++;
    }
  }
  return s * uInvCount;
}
void main(){
  int k = 0;
  for (int j = -uWin; j <= uWin; j++)
    for (int i = -uWin; i <= uWin; i++) {
      cw[k] = texture(uCur, vUv + vec2(float(i), float(j)) / uSize).r; k++;
    }
  vec2 init = uHasPrev > 0.5 ? texture(uPrev, vUv).xy * uPrevScale : vec2(0.0);
  float bestC = 1e9, bestPlain = 0.0; vec2 bd = init;
  for (int j = -uRadius; j <= uRadius; j++) {
    for (int i = -uRadius; i <= uRadius; i++) {
      vec2 d = init + vec2(float(i), float(j));
      float c = sadAt(d);
      float cp = c + uLambda * length(d - init);
      if (cp < bestC) { bestC = cp; bestPlain = c; bd = d; }
    }
  }
  if (uHasPrev > 0.5) {
    float c0 = sadAt(vec2(0.0));
    float cp0 = c0 + uLambda * length(init);
    if (cp0 < bestC) { bestC = cp0; bestPlain = c0; bd = vec2(0.0); }
  }
  float cl = sadAt(bd + vec2(-1.0, 0.0)), cr = sadAt(bd + vec2(1.0, 0.0));
  float cu = sadAt(bd + vec2(0.0, -1.0)), cd = sadAt(bd + vec2(0.0, 1.0));
  float dnx = cl - 2.0 * bestPlain + cr;
  float dny = cu - 2.0 * bestPlain + cd;
  float dx = dnx > 1e-6 ? clamp(0.5 * (cl - cr) / dnx, -0.5, 0.5) : 0.0;
  float dy = dny > 1e-6 ? clamp(0.5 * (cu - cd) / dny, -0.5, 0.5) : 0.0;
  outColor = vec4(bd + vec2(dx, dy), bestPlain, 1.0);
}`;

  const FS_MEDIAN = HEAD + `
uniform sampler2D uFlow;
void main(){
  ivec2 sz = textureSize(uFlow, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 v[9]; int k = 0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      v[k] = texelFetch(uFlow, clamp(p + ivec2(i, j), ivec2(0), sz - 1), 0); k++;
    }
  float best = 1e9; int bi = 4;
  for (int a = 0; a < 9; a++) {
    float s = 0.0;
    for (int b = 0; b < 9; b++) { vec2 d = abs(v[a].xy - v[b].xy); s += d.x + d.y; }
    if (s < best - 1e-5) { best = s; bi = a; }
  }
  outColor = v[bi];
}`;

  const FS_INTERP = HEAD + `
uniform sampler2D uA;
uniform sampler2D uB;
uniform sampler2D uFlowAB;
uniform sampler2D uFlowBA;
uniform vec2  uFlowSize;
uniform vec2  uTexel;
uniform float uT;
uniform float uErrLo;
uniform float uErrHi;
uniform int   uDebug;
const vec2 OFS[5] = vec2[5](vec2(0.0), vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0));
vec2 fab(vec2 uv){ return texture(uFlowAB, uv).xy / uFlowSize; }
vec2 fba(vec2 uv){ return -texture(uFlowBA, uv).xy / uFlowSize; }
float photoErr(vec2 pa, vec2 pb){
  float s = 0.0;
  for (int k = 0; k < 5; k++) {
    vec2 o = OFS[k] * uTexel * 1.5;
    s += length(texture(uA, pa + o).rgb - texture(uB, pb + o).rgb);
  }
  s *= 0.2;
  if (any(lessThan(pa, vec2(0.0))) || any(greaterThan(pa, vec2(1.0))) ||
      any(lessThan(pb, vec2(0.0))) || any(greaterThan(pb, vec2(1.0)))) s += 1.0;
  return s;
}
vec3 hsv2rgb(vec3 c){
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
void main(){
  // candidato 1: fluxo A->B
  vec2 v = fab(vUv);
  vec2 pa1 = vUv - uT * v;
  for (int i = 0; i < 2; i++) { v = fab(pa1); pa1 = vUv - uT * v; }
  vec2 pb1 = pa1 + v;
  float e1 = photoErr(pa1, pb1);
  // candidato 2: fluxo B->A
  vec2 w = fba(vUv);
  vec2 pb2 = vUv + (1.0 - uT) * w;
  for (int i = 0; i < 2; i++) { w = fba(pb2); pb2 = vUv + (1.0 - uT) * w; }
  vec2 pa2 = pb2 - w;
  float e2 = photoErr(pa2, pb2);
  bool use1 = e1 <= e2;
  vec2 pa = use1 ? pa1 : pa2;
  vec2 pb = use1 ? pb1 : pb2;
  float e = use1 ? e1 : e2;
  vec3 cA = texture(uA, pa).rgb;
  vec3 cB = texture(uB, pb).rgb;
  vec3 col = mix(cA, cB, uT);
  vec3 nearest = uT < 0.5 ? texture(uA, vUv).rgb : texture(uB, vUv).rgb;
  col = mix(col, nearest, smoothstep(uErrLo, uErrHi, e));
  if (uDebug == 1) {
    vec2 f = texture(uFlowAB, vUv).xy;
    float mag = clamp(length(f) / 6.0, 0.0, 1.0);
    vec3 fc = hsv2rgb(vec3(atan(f.y, f.x) / 6.2831853 + 0.5, 1.0, 1.0));
    col = mix(texture(uB, vUv).rgb * 0.35, fc, mag);
  } else if (uDebug == 2) {
    col = vec3(clamp(e * 3.0, 0.0, 1.0));
  }
  outColor = vec4(col, 1.0);
}`;

  function createShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error('FrameGenGL shader: ' + log);
    }
    return s;
  }

  class Prog {
    constructor(gl, vs, fs, samplers) {
      this.gl = gl;
      const p = gl.createProgram();
      const v = createShader(gl, gl.VERTEX_SHADER, vs);
      const f = createShader(gl, gl.FRAGMENT_SHADER, fs);
      gl.attachShader(p, v); gl.attachShader(p, f);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('FrameGenGL link: ' + gl.getProgramInfoLog(p));
      gl.deleteShader(v); gl.deleteShader(f);
      this.prog = p; this.locs = {};
      gl.useProgram(p);
      samplers.forEach((n, i) => gl.uniform1i(this.loc(n), i));
      this.samplers = samplers;
    }
    loc(n) { if (!(n in this.locs)) this.locs[n] = this.gl.getUniformLocation(this.prog, n); return this.locs[n]; }
    f(n, a, b, c, d) {
      const gl = this.gl, l = this.loc(n);
      if (b === undefined) gl.uniform1f(l, a);
      else if (c === undefined) gl.uniform2f(l, a, b);
      else if (d === undefined) gl.uniform3f(l, a, b, c);
      else gl.uniform4f(l, a, b, c, d);
    }
    i(n, a) { this.gl.uniform1i(this.loc(n), a); }
  }

  class FrameGenGL {
    static supported(gl) {
      return typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext &&
        !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    }

    constructor(gl, opts) {
      opts = opts || {};
      if (!FrameGenGL.supported(gl)) throw new Error('FrameGenGL precisa de WebGL2 + EXT_color_buffer_float');
      this.gl = gl;
      this.width = opts.width | 0;
      this.height = opts.height | 0;
      if (this.width < 16 || this.height < 16) throw new Error('FrameGenGL: width/height invalidos');
      this.flowScale = opts.flowScale || 0.5;
      this.iterations = opts.iterations === undefined ? 1 : opts.iterations;
      this.lambda = opts.lambda === undefined ? 0.004 : opts.lambda;
      this.errLo = opts.errLo === undefined ? 0.15 : opts.errLo;
      this.errHi = opts.errHi === undefined ? 0.40 : opts.errHi;
      this.debug = 0;
      this.count = 0;
      this.idx = 0;

      this.progs = {
        blit: new Prog(gl, VERT, FS_BLIT, ['uTex']),
        down: new Prog(gl, VERT, FS_LUMA_DOWN, ['uTex']),
        refine: new Prog(gl, VERT, FS_REFINE, ['uCur', 'uRef', 'uPrev']),
        median: new Prog(gl, VERT, FS_MEDIAN, ['uFlow']),
        interp: new Prog(gl, VERT, FS_INTERP, ['uA', 'uB', 'uFlowAB', 'uFlowBA'])
      };
      this.vao = gl.createVertexArray();

      // tamanhos da piramide
      let sw = Math.max(8, Math.round(this.width * this.flowScale));
      let sh = Math.max(8, Math.round(this.height * this.flowScale));
      const wantLevels = opts.levels || 5;
      const maxLevels = Math.max(1, 1 + Math.floor(Math.log2(Math.min(sw, sh) / 12)));
      this.levels = Math.min(wantLevels, maxLevels);
      this.sizes = [];
      for (let l = 0; l < this.levels; l++) {
        this.sizes.push([sw, sh]);
        sw = Math.max(1, (sw + 1) >> 1); sh = Math.max(1, (sh + 1) >> 1);
      }

      this.frames = [this._rt(this.width, this.height, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE),
                     this._rt(this.width, this.height, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)];
      const mk = () => this.sizes.map(s => this._rt(s[0], s[1], gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT));
      this.pyr = [mk(), mk()];
      this.flowAB = mk();
      this.flowBA = mk();
      this.tmp1 = mk();
      this.tmp2 = mk();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }

    _rt(w, h, ifmt, fmt, type) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, ifmt, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('FrameGenGL: framebuffer incompleto (' + w + 'x' + h + ')');
      }
      return { tex, fbo, w, h };
    }

    // ---------- estado GL ----------
    _save() {
      const gl = this.gl;
      const s = {
        prog: gl.getParameter(gl.CURRENT_PROGRAM),
        fbo: gl.getParameter(gl.FRAMEBUFFER_BINDING),
        vp: gl.getParameter(gl.VIEWPORT),
        vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING),
        blend: gl.isEnabled(gl.BLEND), depth: gl.isEnabled(gl.DEPTH_TEST),
        cull: gl.isEnabled(gl.CULL_FACE), scissor: gl.isEnabled(gl.SCISSOR_TEST),
        stencil: gl.isEnabled(gl.STENCIL_TEST), mask: gl.getParameter(gl.COLOR_WRITEMASK),
        active: gl.getParameter(gl.ACTIVE_TEXTURE), tex: []
      };
      for (let i = 0; i < 4; i++) { gl.activeTexture(gl.TEXTURE0 + i); s.tex.push(gl.getParameter(gl.TEXTURE_BINDING_2D)); }
      this._s = s;
      gl.bindVertexArray(this.vao);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST);
      gl.colorMask(true, true, true, true);
    }
    _restore() {
      const gl = this.gl, s = this._s;
      for (let i = 0; i < 4; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, s.tex[i]); }
      gl.activeTexture(s.active);
      gl.useProgram(s.prog);
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.fbo);
      gl.viewport(s.vp[0], s.vp[1], s.vp[2], s.vp[3]);
      gl.bindVertexArray(s.vao);
      const en = (c, f) => f ? gl.enable(c) : gl.disable(c);
      en(gl.BLEND, s.blend); en(gl.DEPTH_TEST, s.depth); en(gl.CULL_FACE, s.cull);
      en(gl.SCISSOR_TEST, s.scissor); en(gl.STENCIL_TEST, s.stencil);
      gl.colorMask(s.mask[0], s.mask[1], s.mask[2], s.mask[3]);
    }

    _draw(prog, target, texs) {
      const gl = this.gl;
      gl.useProgram(prog.prog);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, target.w, target.h);
      for (let i = 0; i < texs.length; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texs[i].tex || texs[i]); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // ---------- entrada de frames ----------
    /** Envia um frame real (canvas, video, imagem, ImageBitmap, ImageData). Tamanho deve ser width x height. */
    pushFrame(source) {
      const gl = this.gl;
      this._save();
      const next = 1 - this.idx;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.frames[next].tex);
      const prevFlip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, prevFlip);
      this._advance(next);
      this._restore();
    }

    /** Envia um frame que ja esta numa textura WebGL (orientacao GL padrao). Copia para dentro da biblioteca. */
    pushTexture(texture, flipY) {
      const gl = this.gl;
      this._save();
      const next = 1 - this.idx;
      const p = this.progs.blit;
      gl.useProgram(p.prog); p.f('uFlip', flipY ? 1 : 0);
      this._draw(p, this.frames[next], [texture]);
      this._advance(next);
      this._restore();
    }

    _advance(next) {
      this.idx = next;
      this.count++;
      this._buildPyramid(this.pyr[this.idx], this.frames[this.idx]);
      if (this.count >= 2) {
        const prev = 1 - this.idx;
        this._flow(this.pyr[prev], this.pyr[this.idx], this.flowAB);
        this._flow(this.pyr[this.idx], this.pyr[prev], this.flowBA);
      }
    }

    _buildPyramid(levels, frame) {
      const p = this.progs.down, gl = this.gl;
      gl.useProgram(p.prog);
      for (let l = 0; l < this.levels; l++) {
        const src = l === 0 ? frame : levels[l - 1];
        const dst = levels[l];
        gl.useProgram(p.prog);
        p.f('uOff', 0.25 / dst.w, 0.25 / dst.h);
        p.f('uLuma', l === 0 ? 1 : 0);
        this._draw(p, dst, [src]);
      }
    }

    _flow(curPyr, refPyr, out) {
      const gl = this.gl, p = this.progs.refine, m = this.progs.median;
      for (let l = this.levels - 1; l >= 0; l--) {
        const sz = this.sizes[l];
        const win = l === 0 ? 1 : 2;
        const count = (2 * win + 1) * (2 * win + 1);
        const hasPrev = l < this.levels - 1;
        // passo principal
        gl.useProgram(p.prog);
        p.f('uSize', sz[0], sz[1]);
        p.i('uWin', win);
        p.f('uInvCount', 1 / count);
        p.f('uLambda', this.lambda);
        p.i('uRadius', 2);
        p.f('uHasPrev', hasPrev ? 1 : 0);
        if (hasPrev) {
          const c = this.sizes[l + 1];
          p.f('uPrevScale', sz[0] / c[0], sz[1] / c[1]);
        } else p.f('uPrevScale', 1, 1);
        let cur = this.tmp1[l];
        this._draw(p, cur, [curPyr[l], refPyr[l], hasPrev ? out[l + 1] : curPyr[l]]);
        // iteracoes extras no mesmo nivel (raio 1)
        for (let it = 0; it < this.iterations; it++) {
          const dst = cur === this.tmp1[l] ? this.tmp2[l] : this.tmp1[l];
          gl.useProgram(p.prog);
          p.f('uHasPrev', 1); p.f('uPrevScale', 1, 1); p.i('uRadius', 1);
          this._draw(p, dst, [curPyr[l], refPyr[l], cur]);
          cur = dst;
        }
        // mediana vetorial
        gl.useProgram(m.prog);
        this._draw(m, out[l], [cur]);
      }
    }

    // ---------- saida ----------
    _target(opts) {
      const gl = this.gl;
      opts = opts || {};
      const fbo = opts.framebuffer || null;
      let vp = opts.viewport;
      if (!vp) vp = fbo ? [0, 0, this.width, this.height] : [0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight];
      return { fbo, w: vp[2], h: vp[3], vp, scissor: opts.scissor };
    }
    _drawOut(prog, t, texs) {
      const gl = this.gl;
      gl.useProgram(prog.prog);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(t.vp[0], t.vp[1], t.vp[2], t.vp[3]);
      if (t.scissor) { gl.enable(gl.SCISSOR_TEST); gl.scissor(t.scissor[0], t.scissor[1], t.scissor[2], t.scissor[3]); }
      else gl.disable(gl.SCISSOR_TEST);
      for (let i = 0; i < texs.length; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texs[i].tex || texs[i]); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /** Desenha um frame real: which = 'prev' | 'cur'. opts: {framebuffer, viewport:[x,y,w,h], scissor:[x,y,w,h]} */
    drawFrame(which, opts) {
      if (this.count === 0) return;
      this._save();
      const f = which === 'prev' && this.count > 1 ? this.frames[1 - this.idx] : this.frames[this.idx];
      const p = this.progs.blit;
      gl_use(this.gl, p); p.f('uFlip', 0);
      this._drawOut(p, this._target(opts), [f]);
      this._restore();
    }

    /** Desenha o frame interpolado em t (0 = frame anterior, 1 = frame atual). */
    interpolate(t, opts) {
      if (this.count < 2) { this.drawFrame('cur', opts); return; }
      this._save();
      const p = this.progs.interp, fl = this.sizes[0];
      gl_use(this.gl, p);
      p.f('uFlowSize', fl[0], fl[1]);
      p.f('uTexel', 1 / this.width, 1 / this.height);
      p.f('uT', Math.min(1, Math.max(0, t)));
      p.f('uErrLo', this.errLo); p.f('uErrHi', this.errHi);
      p.i('uDebug', this.debug | 0);
      this._drawOut(p, this._target(opts), [this.frames[1 - this.idx], this.frames[this.idx], this.flowAB[0], this.flowBA[0]]);
      this._restore();
    }

    /** 0 = normal, 1 = visualizar fluxo, 2 = mapa de erro */
    setDebug(mode) { this.debug = mode | 0; }
    getFlowTexture(dir) { return (dir === 'ba' ? this.flowBA : this.flowAB)[0].tex; }

    destroy() {
      const gl = this.gl;
      const kill = r => { gl.deleteTexture(r.tex); gl.deleteFramebuffer(r.fbo); };
      this.frames.forEach(kill);
      [this.pyr[0], this.pyr[1], this.flowAB, this.flowBA, this.tmp1, this.tmp2].forEach(a => a.forEach(kill));
      Object.keys(this.progs).forEach(k => gl.deleteProgram(this.progs[k].prog));
      gl.deleteVertexArray(this.vao);
    }
  }

  function gl_use(gl, p) { gl.useProgram(p.prog); }

  return FrameGenGL;
});
