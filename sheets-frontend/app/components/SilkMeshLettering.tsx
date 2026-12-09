'use client';

import { useEffect, useRef } from 'react';

interface SilkMeshLetteringProps {
  text?: string;
  className?: string;
}

const VERTEX_SHADER = `
attribute vec2 aPosition;
varying vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;

varying vec2 vUv;

uniform vec2 uResolution;
uniform float uTime;
uniform sampler2D uMask;
uniform vec2 uGustPos[6];
uniform vec2 uGustVel[6];
uniform vec4 uGustMeta[6]; // x: bornTime, y: strength, z: radius, w: active

float silkHeight(vec2 p, float t) {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 q = vec2(p.x * aspect, p.y);

  // Layered drifting breeze waves across the satin lettering
  float w1 = sin(q.x * 2.5 - t * 1.18 + sin(q.y * 2.1 + t * 0.55) * 0.65);
  float w2 = sin(q.x * 4.8 + q.y * 3.1 - t * 1.55) * 0.45;
  float w3 = cos(q.x * 1.6 - q.y * 4.2 + t * 0.85) * 0.32;
  float h = (w1 + w2 + w3) * 0.042;

  // Interactive pointer sweeps & click gusts
  for (int i = 0; i < 6; i++) {
    vec4 meta = uGustMeta[i];
    if (meta.w > 0.5) {
      float age = max(t - meta.x, 0.0);
      if (age < 2.6) {
        float decay = exp(-age * 1.65);
        vec2 delta = vec2((p.x - uGustPos[i].x) * aspect, p.y - uGustPos[i].y);
        float dist2 = dot(delta, delta);
        float rad = max(meta.z, 0.08);
        float env = exp(-dist2 / (rad * rad));
        float wave = sin(sqrt(dist2) * 16.0 - age * 8.5 + dot(delta, uGustVel[i]) * 4.0);
        float puff = cos(min(sqrt(dist2) / rad, 1.5707)) * 0.65;
        h += (wave * 0.55 + puff) * env * decay * meta.y * 0.075;
      }
    }
  }

  return h;
}

void main() {
  vec2 eps = vec2(1.4 / max(uResolution.x, 1.0), 1.4 / max(uResolution.y, 1.0));

  float hC = silkHeight(vUv, uTime);
  float hX = silkHeight(vUv + vec2(eps.x, 0.0), uTime);
  float hY = silkHeight(vUv + vec2(0.0, eps.y), uTime);

  vec3 normal = normalize(vec3((hC - hX) * 32.0, (hC - hY) * 32.0, 1.0));

  // Deform letterforms along the cloth surface normal for physical drape
  vec2 warpedUv = vUv - normal.xy * 0.019;
  float alpha = texture2D(uMask, clamp(warpedUv, 0.0, 1.0)).a;

  if (alpha < 0.004) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Slowly drifting studio key light & soft secondary rim
  float lightTheta = -0.62 + sin(uTime * 0.35) * 0.22;
  vec3 lightDir = normalize(vec3(cos(lightTheta) * 0.65, sin(lightTheta) * 0.45 + 0.42, 0.78));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 halfVec = normalize(lightDir + viewDir);

  float diff = clamp(dot(normal, lightDir), 0.0, 1.0);
  float spec = pow(clamp(dot(normal, halfVec), 0.0, 1.0), 26.0);
  float fresnel = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 2.2);

  // High-contrast Lernova emerald silk palette tuned for a white canvas
  vec3 deepFold = vec3(0.012, 0.169, 0.133);   // #032b22
  vec3 baseSilk = vec3(0.000, 0.486, 0.384);   // #007c62
  vec3 sheenMint = vec3(0.173, 0.769, 0.608);  // #2cc49b
  vec3 crestGlow = vec3(0.722, 0.969, 0.894);  // #b8f7e4

  vec3 color = mix(deepFold, baseSilk, smoothstep(0.15, 0.88, diff));
  color = mix(color, sheenMint, clamp(fresnel * 0.78 + smoothstep(0.65, 1.0, diff) * 0.36, 0.0, 1.0));
  color += crestGlow * spec * 0.68;

  // Subtle ambient occlusion in compressed cloth valleys
  color *= 0.88 + 0.16 * clamp(hC * 10.0 + 0.5, 0.0, 1.0);

  gl_FragColor = vec4(color * alpha, alpha);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function SilkMeshLettering({
  text = 'Light as air',
  className = '',
}: SilkMeshLetteringProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
      premultipliedAlpha: true,
    });
    if (!gl) return;

    const vert = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vert || !frag) {
      if (vert) gl.deleteShader(vert);
      if (frag) gl.deleteShader(frag);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vert);
      gl.deleteShader(frag);
      return;
    }

    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    gl.deleteShader(vert);
    gl.deleteShader(frag);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }

    const quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPosition = gl.getAttribLocation(program, 'aPosition');
    const uResolution = gl.getUniformLocation(program, 'uResolution');
    const uTime = gl.getUniformLocation(program, 'uTime');
    const uMask = gl.getUniformLocation(program, 'uMask');
    const uGustPos = gl.getUniformLocation(program, 'uGustPos[0]');
    const uGustVel = gl.getUniformLocation(program, 'uGustVel[0]');
    const uGustMeta = gl.getUniformLocation(program, 'uGustMeta[0]');

    const maskCanvas = document.createElement('canvas');
    const maskCtx = maskCanvas.getContext('2d');
    const texture = gl.createTexture();
    if (!maskCtx || !texture) {
      if (quadBuffer) gl.deleteBuffer(quadBuffer);
      if (texture) gl.deleteTexture(texture);
      gl.deleteProgram(program);
      return;
    }

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    let width = 0;
    let height = 0;
    let dpr = 1;

    const rasterizeMask = () => {
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;

      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.round(rect.width * dpr);
      height = Math.round(rect.height * dpr);

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      maskCanvas.width = width;
      maskCanvas.height = height;

      const computedFamily =
        getComputedStyle(stage).fontFamily || 'Inter, system-ui, sans-serif';
      const maxTextWidth = width * 0.88;
      let fontSize = Math.min(height * 0.66, width * 0.155);

      maskCtx.clearRect(0, 0, width, height);
      maskCtx.font = `800 ${fontSize}px ${computedFamily}`;
      const measured = maskCtx.measureText(text).width;
      if (measured > maxTextWidth && measured > 0) {
        fontSize *= maxTextWidth / measured;
      }

      maskCtx.font = `800 ${fontSize}px ${computedFamily}`;
      maskCtx.textAlign = 'center';
      maskCtx.textBaseline = 'middle';
      maskCtx.fillStyle = '#ffffff';
      maskCtx.fillText(text, width * 0.5, height * 0.51);

      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        maskCanvas
      );
      gl.viewport(0, 0, width, height);
    };

    const gustPos = new Float32Array(12);
    const gustVel = new Float32Array(12);
    const gustMeta = new Float32Array(24);
    let gustCursor = 0;
    let elapsedTime = 0;
    let lastTimestamp = performance.now();
    let lastPointer: { x: number; y: number; t: number } | null = null;

    const injectGust = (
      uvX: number,
      uvY: number,
      vx: number,
      vy: number,
      strength: number,
      radius: number
    ) => {
      const idx = gustCursor % 6;
      gustCursor += 1;
      gustPos[idx * 2] = uvX;
      gustPos[idx * 2 + 1] = uvY;
      gustVel[idx * 2] = vx;
      gustVel[idx * 2 + 1] = vy;
      gustMeta[idx * 4] = elapsedTime;
      gustMeta[idx * 4 + 1] = strength;
      gustMeta[idx * 4 + 2] = radius;
      gustMeta[idx * 4 + 3] = 1.0;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const uvX = (e.clientX - rect.left) / rect.width;
      const uvY = 1.0 - (e.clientY - rect.top) / rect.height;
      const now = performance.now();

      if (lastPointer) {
        const dt = Math.max((now - lastPointer.t) / 1000, 0.008);
        const dx = uvX - lastPointer.x;
        const dy = uvY - lastPointer.y;
        const speed = Math.hypot(dx, dy) / dt;
        if (speed > 0.05) {
          const strength = Math.min(0.4 + speed * 0.45, 1.35);
          injectGust(
            uvX,
            uvY,
            Math.max(-2.5, Math.min(2.5, dx / dt)),
            Math.max(-2.5, Math.min(2.5, dy / dt)),
            strength,
            0.22
          );
        }
      }
      lastPointer = { x: uvX, y: uvY, t: now };
    };

    const handlePointerDown = (e: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const uvX = (e.clientX - rect.left) / rect.width;
      const uvY = 1.0 - (e.clientY - rect.top) / rect.height;
      injectGust(uvX, uvY, 0.35, 0.55, 1.5, 0.3);
    };

    const handlePointerLeave = () => {
      lastPointer = null;
    };

    stage.addEventListener('pointermove', handlePointerMove);
    stage.addEventListener('pointerdown', handlePointerDown);
    stage.addEventListener('pointerleave', handlePointerLeave);

    let isVisible = true;
    let isTabVisible = document.visibilityState !== 'hidden';
    let rafId = 0;

    const renderFrame = (now: number) => {
      rafId = 0;
      if (!isVisible || !isTabVisible) return;

      const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
      lastTimestamp = now;
      elapsedTime += dt;

      if (width > 0 && height > 0) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
        gl.enableVertexAttribArray(aPosition);
        gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(uMask, 0);
        gl.uniform2f(uResolution, width, height);
        gl.uniform1f(uTime, elapsedTime);
        gl.uniform2fv(uGustPos, gustPos);
        gl.uniform2fv(uGustVel, gustVel);
        gl.uniform4fv(uGustMeta, gustMeta);

        gl.drawArrays(gl.TRIANGLES, 0, 6);

        if (canvas.dataset.ready !== 'true') {
          canvas.dataset.ready = 'true';
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    const ensureLoop = () => {
      if (!rafId && isVisible && isTabVisible) {
        lastTimestamp = performance.now();
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rasterizeMask();
    document.fonts?.ready.then(() => {
      rasterizeMask();
    });

    const resizeObserver = new ResizeObserver(() => {
      rasterizeMask();
    });
    resizeObserver.observe(stage);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible) {
          ensureLoop();
        } else if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.02 }
    );
    intersectionObserver.observe(stage);

    const handleVisibilityChange = () => {
      isTabVisible = document.visibilityState !== 'hidden';
      if (isTabVisible) {
        ensureLoop();
      } else if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    ensureLoop();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      stage.removeEventListener('pointermove', handlePointerMove);
      stage.removeEventListener('pointerdown', handlePointerDown);
      stage.removeEventListener('pointerleave', handlePointerLeave);
      gl.deleteBuffer(quadBuffer);
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    };
  }, [text]);

  return (
    <div ref={stageRef} className={`nt-silk-stage ${className}`.trim()}>
      <canvas ref={canvasRef} className="nt-silk-canvas" aria-hidden="true" />
      <div className="nt-silk-fallback" aria-hidden="true">
        {text}
      </div>
      <span className="ln-sr">{text}</span>
    </div>
  );
}
