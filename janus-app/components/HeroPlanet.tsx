"use client";

import React, { useEffect, useRef } from "react";

/**
 * Janus horizon: a low-res, Bayer-dithered planet rising at the bottom of the hero.
 * Rendered at 3px (phone) / 4px (desktop) cells and scaled up with pixelated sampling.
 * Pauses off-screen, still frame for reduced motion, plain navy if WebGL is missing.
 */
const VS = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FS = `precision highp float;
uniform vec2 u_res;uniform float u_t;uniform vec2 u_m;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(11.7,7.3);a*=.5;}return v;}
float b2(vec2 a){a=floor(a);return fract(a.x/2.+a.y*a.y*.75);}
float b4(vec2 a){return b2(.5*a)*.25+b2(a);}
float b8(vec2 a){return b4(.5*a)*.25+b2(a);}
vec3 pal(float i){vec3 c=vec3(.024,.024,.047);
 if(i>.5)c=vec3(.075,.063,.25);
 if(i>1.5)c=vec3(.2,.175,.64);
 if(i>2.5)c=vec3(.357,.314,.961);
 return c;}
void main(){
 vec2 fc=gl_FragCoord.xy; float s=min(u_res.y,u_res.x*1.15);
 vec2 uv=(fc-.5*u_res)/s;
 float wide=step(1.,u_res.x/u_res.y);
 vec2 c=vec2(0.,mix(-1.15,-1.36,wide)); float R=mix(.86,1.08,wide);
 vec2 p=uv-c; float r=length(p); float v=0.;
 if(r<R){
  vec2 pn=p/R; vec3 n=vec3(pn,sqrt(max(0.,1.-dot(pn,pn))));
  float lon=atan(n.x,n.z)+u_t*.09; float lat=asin(clamp(n.y,-1.,1.));
  float land=fbm(vec2(lon*1.7,lat*2.6)+3.1);
  float grid=max(smoothstep(.965,1.,.5+.5*cos(lon*12.)),smoothstep(.975,1.,.5+.5*cos(lat*18.)));
  float shade=pow(abs(n.x),.75)*.95+.18*n.z;
  float rim=pow(1.-n.z,2.2);
  v=shade*(.3+.6*land)+grid*.2*shade+rim*.55;
 } else {
  float g=exp(-(r-R)*11.); v=g*.95;
  float d=length(uv-u_m); v+=.16*sin(d*24.-u_t*2.4)*exp(-d*4.)*(1.-g);
 }
 float idx=clamp(floor(clamp(v,0.,1.)*3.+b8(fc)),0.,3.);
 gl_FragColor=vec4(pal(idx),1.);
}`;

export default function HeroPlanet({ className = "" }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const cv = document.createElement("canvas");
    cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;image-rendering:pixelated";
    el.appendChild(cv);
    const gl = cv.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return () => cv.remove();

    const mk = (t: number, src: string) => {
      const sh = gl.createShader(t)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const pr = gl.createProgram()!;
    gl.attachShader(pr, mk(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    gl.useProgram(pr);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(pr, "u_res");
    const uT = gl.getUniformLocation(pr, "u_t");
    const uM = gl.getUniformLocation(pr, "u_m");

    let W = 0, H = 0, cell = 4, raf = 0, last = 0, visible = true;
    const m = [9, 9];
    let tg = [9, 9];
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const draw = (t: number) => {
      gl.uniform2f(uR, W, H);
      gl.uniform1f(uT, t);
      gl.uniform2f(uM, m[0], m[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const size = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      cell = w < 700 ? 3 : 4;
      W = Math.ceil(w / cell);
      H = Math.ceil(h / cell);
      cv.width = W;
      cv.height = H;
      gl.viewport(0, 0, W, H);
      if (reduce) draw(7);
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || now - last < 33 || !W) return;
      last = now;
      m[0] += (tg[0] - m[0]) * 0.08;
      m[1] += (tg[1] - m[1]) * 0.08;
      draw(now / 1000);
    };
    const zone = el.parentElement || el;
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = el.getBoundingClientRect(), s = Math.min(H, W * 1.15);
      tg = [((e.clientX - r.left) / cell - W / 2) / s, (H / 2 - (e.clientY - r.top) / cell) / s];
    };
    const leave = () => { tg = [9, 9]; };

    const ro = new ResizeObserver(size);
    ro.observe(el);
    size();
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(el);
    if (!reduce) {
      zone.addEventListener("pointermove", move);
      zone.addEventListener("pointerleave", leave);
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      zone.removeEventListener("pointermove", move);
      zone.removeEventListener("pointerleave", leave);
      cv.remove();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);

  return <div ref={host} aria-hidden className={`absolute inset-0 bg-background pointer-events-none ${className}`} />;
}
