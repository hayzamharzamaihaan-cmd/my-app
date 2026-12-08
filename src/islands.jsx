import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Box, Compass, Flag, Gem, Hammer, LogOut, MessageCircle, Plus, RotateCw, Trees, Users } from 'lucide-react';
import { props as catalog } from './rules.js';
import { Chat } from './social-pages.jsx';
import { DataError, Empty, Loading, Modal, PageTitle, Panel, PlayerSearch, Price, Status, useApp, useData, useLive } from './ui.jsx';

// ─── 2D prop drawing functions ─────────────────────────────────────────────
// Each draws into a canvas 2D context at world (x, z) with a per-unit scale.
// Props are drawn with a slight 3/4 perspective: a shadow ellipse, then the
// object rising slightly above the ground for depth. Y-sort handles overlap.

const TAU = Math.PI * 2;

function shadow(ctx, x, z, w, scale) {
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(x, z, w * scale, w * scale * 0.42, 0, 0, TAU);
  ctx.fill();
}

function drawPine(ctx, x, z, rot, scale) {
  shadow(ctx, x, z + 3 * scale, 8, scale);
  // trunk
  ctx.fillStyle = '#6b4a2e';
  ctx.fillRect(x - 1.5 * scale, z - 2 * scale, 3 * scale, 6 * scale);
  // foliage layers (top-down → concentric dark-to-light)
  const layers = [
    { r: 9, c: '#2d5a3d', off: 0 },
    { r: 7, c: '#357a4d', off: -4 },
    { r: 5, c: '#4a9658', off: -8 },
  ];
  for (const { r, c, off } of layers) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(x, z + off * scale, r * scale, r * scale * 0.72, 0, 0, TAU);
    ctx.fill();
  }
  // highlight
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.ellipse(x - 2 * scale, z - 9 * scale, 2.5 * scale, 1.8 * scale, 0, 0, TAU);
  ctx.fill();
}

function drawCottage(ctx, x, z, rot, scale) {
  shadow(ctx, x, z + 5 * scale, 16, scale);
  const w = 14 * scale, h = 11 * scale;
  // walls
  const wallGrad = ctx.createLinearGradient(x - w / 2, z - h, x + w / 2, z);
  wallGrad.addColorStop(0, '#c9a877');
  wallGrad.addColorStop(1, '#a88556');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(x - w / 2, z - h, w, h);
  // wall trim
  ctx.fillStyle = '#8a6a40';
  ctx.fillRect(x - w / 2, z - 2 * scale, w, 2 * scale);
  // roof
  ctx.fillStyle = '#6e4030';
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 2 * scale, z - h);
  ctx.lineTo(x, z - h - 7 * scale);
  ctx.lineTo(x + w / 2 + 2 * scale, z - h);
  ctx.closePath();
  ctx.fill();
  // roof highlight
  ctx.fillStyle = '#855038';
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 2 * scale, z - h);
  ctx.lineTo(x, z - h - 7 * scale);
  ctx.lineTo(x - 1 * scale, z - h - 5 * scale);
  ctx.lineTo(x - w / 2, z - h + 1 * scale);
  ctx.closePath();
  ctx.fill();
  // door
  ctx.fillStyle = '#4a3420';
  ctx.fillRect(x - 2 * scale, z - 6 * scale, 4 * scale, 6 * scale);
  ctx.fillStyle = '#d4a84a';
  ctx.beginPath();
  ctx.arc(x + 1.2 * scale, z - 3 * scale, 0.5 * scale, 0, TAU);
  ctx.fill();
  // windows
  ctx.fillStyle = '#7ec8e8';
  ctx.fillRect(x - w / 2 + 1.5 * scale, z - h + 3 * scale, 3 * scale, 3 * scale);
  ctx.fillRect(x + w / 2 - 4.5 * scale, z - h + 3 * scale, 3 * scale, 3 * scale);
  ctx.strokeStyle = '#5a4030';
  ctx.lineWidth = 0.5 * scale;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 + 3 * scale, z - h + 3 * scale);
  ctx.lineTo(x - w / 2 + 3 * scale, z - h + 6 * scale);
  ctx.moveTo(x + w / 2 - 3 * scale, z - h + 3 * scale);
  ctx.lineTo(x + w / 2 - 3 * scale, z - h + 6 * scale);
  ctx.stroke();
  // chimney
  ctx.fillStyle = '#7a5a44';
  ctx.fillRect(x + 3 * scale, z - h - 6 * scale, 2.5 * scale, 4 * scale);
}

function drawLantern(ctx, x, z, rot, scale) {
  shadow(ctx, x, z + 2 * scale, 4, scale);
  // post
  ctx.fillStyle = '#3a3028';
  ctx.fillRect(x - 0.7 * scale, z - 8 * scale, 1.4 * scale, 8 * scale);
  ctx.fillRect(x - 2 * scale, z - 8.5 * scale, 4 * scale, 1.2 * scale);
  // lantern body
  const glow = ctx.createRadialGradient(x, z - 10 * scale, 0, x, z - 10 * scale, 6 * scale);
  glow.addColorStop(0, 'rgba(255,210,120,0.55)');
  glow.addColorStop(1, 'rgba(255,210,120,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, z - 10 * scale, 6 * scale, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffd27a';
  ctx.beginPath();
  ctx.ellipse(x, z - 10 * scale, 2.2 * scale, 3 * scale, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#8a6a40';
  ctx.lineWidth = 0.6 * scale;
  ctx.stroke();
  // cap
  ctx.fillStyle = '#5a4030';
  ctx.beginPath();
  ctx.moveTo(x - 2.5 * scale, z - 12 * scale);
  ctx.lineTo(x, z - 14 * scale);
  ctx.lineTo(x + 2.5 * scale, z - 12 * scale);
  ctx.closePath();
  ctx.fill();
}

function drawBench(ctx, x, z, rot, scale) {
  shadow(ctx, x, z + 2 * scale, 7, scale);
  ctx.save();
  ctx.translate(x, z);
  ctx.rotate(rot * Math.PI / 180);
  // seat
  ctx.fillStyle = '#9a6a3e';
  ctx.fillRect(-7 * scale, -3 * scale, 14 * scale, 2.5 * scale);
  // back
  ctx.fillStyle = '#8a5e34';
  ctx.fillRect(-7 * scale, -6 * scale, 14 * scale, 1.5 * scale);
  ctx.fillRect(-6 * scale, -5 * scale, 1.2 * scale, 2.5 * scale);
  ctx.fillRect(-1 * scale, -5 * scale, 1.2 * scale, 2.5 * scale);
  ctx.fillRect(4.8 * scale, -5 * scale, 1.2 * scale, 2.5 * scale);
  // legs
  ctx.fillStyle = '#4a3a2e';
  ctx.fillRect(-6 * scale, -1 * scale, 1.5 * scale, 3 * scale);
  ctx.fillRect(4.5 * scale, -1 * scale, 1.5 * scale, 3 * scale);
  ctx.restore();
}

function drawBridge(ctx, x, z, rot, scale) {
  ctx.save();
  ctx.translate(x, z);
  ctx.rotate(rot * Math.PI / 180);
  const planks = 7;
  for (let i = 0; i < planks; i++) {
    ctx.fillStyle = i % 2 ? '#a07040' : '#8a5e30';
    ctx.fillRect(-6 * scale, (i - planks / 2) * 3 * scale, 12 * scale, 2.8 * scale);
  }
  // rails
  ctx.fillStyle = '#7a5234';
  ctx.fillRect(-7 * scale, -planks / 2 * 3 * scale, 1.5 * scale, planks * 3 * scale);
  ctx.fillRect(5.5 * scale, -planks / 2 * 3 * scale, 1.5 * scale, planks * 3 * scale);
  // rail posts
  for (const side of [-7, 5.5]) {
    for (let i = 0; i <= planks; i += 2) {
      ctx.fillRect(side * scale, (i - planks / 2) * 3 * scale, 1.5 * scale, 3 * scale);
    }
  }
  ctx.restore();
}

function drawPath(ctx, x, z, rot, scale) {
  ctx.save();
  ctx.translate(x, z);
  ctx.rotate(rot * Math.PI / 180);
  const s = 7 * scale, r = 3 * scale;
  ctx.fillStyle = '#c4a678';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(-s, -s, s * 2, s * 2, r);
  else { ctx.moveTo(-s + r, -s); ctx.arcTo(s, -s, s, s, r); ctx.arcTo(s, s, -s, s, r); ctx.arcTo(-s, s, -s, -s, r); ctx.arcTo(-s, -s, s, -s, r); ctx.closePath(); }
  ctx.fill();
  // cobblestones
  ctx.fillStyle = '#b89868';
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const cx = (c - 1) * 4 * scale;
      const cy = (r - 1) * 4 * scale;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 1.6 * scale, 1.3 * scale, 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.beginPath();
      ctx.ellipse((c - 1) * 4 * scale - 0.4 * scale, (r - 1) * 4 * scale - 0.4 * scale, 0.6 * scale, 0.4 * scale, 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawFountain(ctx, x, z, rot, scale) {
  shadow(ctx, x, z + 2 * scale, 12, scale);
  // outer stone
  ctx.fillStyle = '#9a9080';
  ctx.beginPath();
  ctx.ellipse(x, z, 10 * scale, 8 * scale, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#7a7060';
  ctx.lineWidth = 1.2 * scale;
  ctx.stroke();
  // water
  const water = ctx.createRadialGradient(x, z, 0, x, z, 8 * scale);
  water.addColorStop(0, '#7dd0d8');
  water.addColorStop(0.7, '#5ab8c4');
  water.addColorStop(1, '#4aa0aa');
  ctx.fillStyle = water;
  ctx.beginPath();
  ctx.ellipse(x, z, 8 * scale, 6.4 * scale, 0, 0, TAU);
  ctx.fill();
  // ripple
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 0.6 * scale;
  ctx.beginPath();
  ctx.ellipse(x, z, 5 * scale, 4 * scale, 0, 0, TAU);
  ctx.stroke();
  // central pillar
  ctx.fillStyle = '#b8a890';
  ctx.beginPath();
  ctx.ellipse(x, z, 2.5 * scale, 2 * scale, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#d8c8a8';
  ctx.beginPath();
  ctx.ellipse(x, z - 1 * scale, 1.8 * scale, 1.4 * scale, 0, 0, TAU);
  ctx.fill();
  // water spout
  ctx.fillStyle = 'rgba(150,220,230,0.6)';
  ctx.beginPath();
  ctx.ellipse(x, z - 4 * scale, 1 * scale, 3 * scale, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(200,240,250,0.5)';
  ctx.beginPath();
  ctx.ellipse(x, z - 5.5 * scale, 2.5 * scale, 1 * scale, 0, 0, TAU);
  ctx.fill();
}

const propDrawers = { Pine: drawPine, Cottage: drawCottage, Lantern: drawLantern, Bench: drawBench, Bridge: drawBridge, Path: drawPath, Fountain: drawFountain };
const solidProps = { Cottage: 14, Fountain: 10, Pine: 7, Lantern: 3, Bench: 6, Bridge: 0 };

function drawAvatar(ctx, x, z, color, angle, name, scale) {
  shadow(ctx, x, z + 2 * scale, 5, scale);
  // body
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, z, 4 * scale, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 0.8 * scale;
  ctx.stroke();
  // direction indicator
  if (angle !== undefined) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const dx = Math.sin(angle) * 4 * scale;
    const dz = Math.cos(angle) * 4 * scale;
    ctx.beginPath();
    ctx.moveTo(x + dx, z + dz);
    ctx.lineTo(x + dx * 0.4 - dz * 0.3, z + dz * 0.4 + dx * 0.3);
    ctx.lineTo(x + dx * 0.4 + dz * 0.3, z + dz * 0.4 - dx * 0.3);
    ctx.closePath();
    ctx.fill();
  }
  // name
  if (name) {
    ctx.font = `${Math.round(2.4 * scale)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(name, x + 0.5, z - 7 * scale + 0.5);
    ctx.fillStyle = '#fff';
    ctx.fillText(name, x, z - 7 * scale);
  }
}

function IslandStage({ room, peers, send, selection, onPick, settings }) {
  const mount = useRef(null);
  const inputs = useRef(new Set());
  const pick = useRef(onPick);
  const transmit = useRef(send);
  const building = useRef(selection);
  const [hint, setHint] = useState('');
  pick.current = onPick; building.current = selection; transmit.current = send;
  const tier = room.data.tier;
  const radius = 18 + (tier - 1) * 3;

  useEffect(() => {
    const container = mount.current;
    const canvas = document.createElement('canvas');
    canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.touchAction = 'none';
    container.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    // camera & world state
    const cam = { x: 0, z: 5 };
    const player = { x: 0, z: 5, angle: 0 };
    let pxScale = 16; // pixels per world unit
    let last = performance.now(), frame, lastSend = 0, animTime = 0;
    const remotes = new Map();

    const resize = () => {
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      const dpr = Math.min(window.devicePixelRatio, 2);
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      pxScale = Math.max(10, Math.min(24, h / 28));
    };
    const observer = new ResizeObserver(resize); observer.observe(container); resize();

    // world → screen
    const toScreen = (wx, wz) => [(wx - cam.x) * pxScale + canvas.clientWidth / 2, (wz - cam.z) * pxScale + canvas.clientHeight / 2];
    // screen → world
    const toWorld = (sx, sy) => [(sx - canvas.clientWidth / 2) / pxScale + cam.x, (sy - canvas.clientHeight / 2) / pxScale + cam.z];

    // input
    const keydown = e => {
      if (!['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code)) return;
      inputs.current.add(e.code); e.preventDefault();
    };
    const keyup = e => inputs.current.delete(e.code);
    const clear = () => inputs.current.clear();
    container.addEventListener('keydown', keydown); window.addEventListener('keyup', keyup);
    container.addEventListener('blur', clear); window.addEventListener('blur', clear);

    // click to place in build mode
    let pointerDown = null;
    const down = e => { container.focus(); pointerDown = [e.clientX, e.clientY]; };
    const up = e => {
      if (pointerDown && Math.hypot(e.clientX - pointerDown[0], e.clientY - pointerDown[1]) < 8 && building.current?.model) {
        const rect = canvas.getBoundingClientRect();
        const wx = (e.clientX - rect.left - rect.width / 2) / pxScale + cam.x;
        const wz = (e.clientY - rect.top - rect.height / 2) / pxScale + cam.z;
        if (Math.hypot(wx, wz) <= radius) pick.current(Math.round(wx * 10) / 10, Math.round(wz * 10) / 10);
      }
      pointerDown = null;
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointerup', up);

    // collision check
    const collides = (x, z, objects) => {
      for (const obj of objects) {
        const r = solidProps[obj.model] || 0;
        if (r > 0 && Math.hypot(x - obj.x, z - obj.z) < r * 0.7) return true;
      }
      return false;
    };

    const objects = room.data.objects;

    const animate = clock => {
      const dt = Math.min(0.045, (clock - last) / 1000); last = clock;
      animTime += dt;
      const keys = inputs.current;
      const fwd = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
      const side = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
      if (fwd || side) {
        const dx = side, dz = fwd;
        const mag = Math.hypot(dx, dz);
        const spd = 5.3 * dt;
        const nx = player.x + dx / mag * spd;
        const nz = player.z + dz / mag * spd;
        if (Math.hypot(nx, nz) < radius + 0.5 && !collides(nx, nz, objects)) { player.x = nx; player.z = nz; }
        else if (Math.hypot(nx, player.z) < radius + 0.5 && !collides(nx, player.z, objects)) player.x = nx;
        else if (Math.hypot(player.x, nz) < radius + 0.5 && !collides(player.x, nz, objects)) player.z = nz;
        player.angle = Math.atan2(dx, dz);
      }
      // smooth camera
      cam.x += (player.x - cam.x) * Math.min(1, dt * 8);
      cam.z += (player.z - cam.z) * Math.min(1, dt * 8);

      // send pose
      if (clock - lastSend >= 85) { lastSend = clock; transmit.current({ kind: 'pose', x: player.x, y: 0, z: player.z, rotation: player.angle }); }

      // ─── render ─────────────────────────────────
      const W = canvas.clientWidth, H = canvas.clientHeight;
      ctx.clearRect(0, 0, W, H);

      // water background
      const waterGrad = ctx.createLinearGradient(0, 0, 0, H);
      waterGrad.addColorStop(0, '#3a8a9a');
      waterGrad.addColorStop(1, '#2a6a7a');
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, 0, W, H);
      // water ripples
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        const ry = (i * H / 6 + animTime * 12) % H;
        ctx.beginPath();
        for (let sx = 0; sx <= W; sx += 8) {
          const wave = Math.sin(sx / 40 + animTime * 2 + i) * 2;
          if (sx === 0) ctx.moveTo(sx, ry + wave);
          else ctx.lineTo(sx, ry + wave);
        }
        ctx.stroke();
      }

      const [islandX, islandY] = toScreen(0, 0);
      const islandR = radius * pxScale;

      // island beach ring
      ctx.fillStyle = '#d8bc81';
      ctx.beginPath();
      ctx.ellipse(islandX, islandY, islandR + 6, islandR * 0.82 + 5, 0, 0, TAU);
      ctx.fill();
      // grass
      const grassGrad = ctx.createRadialGradient(islandX, islandY - islandR * 0.2, islandR * 0.2, islandX, islandY, islandR);
      grassGrad.addColorStop(0, '#5a9a50');
      grassGrad.addColorStop(0.7, '#4a8a40');
      grassGrad.addColorStop(1, '#3e7a38');
      ctx.fillStyle = grassGrad;
      ctx.beginPath();
      ctx.ellipse(islandX, islandY, islandR, islandR * 0.82, 0, 0, TAU);
      ctx.fill();

      // decorative grass tufts at edges
      ctx.fillStyle = '#5fa058';
      for (let i = 0; i < 32; i++) {
        const a = i * 0.1966;
        const dist = radius - 1.5 - (i % 3);
        const wx = Math.cos(a) * dist, wz = Math.sin(a) * dist;
        const [sx, sy] = toScreen(wx, wz);
        ctx.beginPath();
        ctx.ellipse(sx, sy, 1.5 * pxScale, 1 * pxScale, 0, 0, TAU);
        ctx.fill();
      }

      // y-sorted render queue (objects + avatars)
      const queue = [];
      // paths first (flat, always behind)
      for (const obj of objects) if (obj.model === 'Path') {
        const [sx, sy] = toScreen(obj.x, obj.z);
        queue.push({ z: obj.z - 100, draw: () => drawPath(ctx, sx, sy, obj.rotation, pxScale) });
      }
      // bridges next
      for (const obj of objects) if (obj.model === 'Bridge') {
        const [sx, sy] = toScreen(obj.x, obj.z);
        queue.push({ z: obj.z - 50, draw: () => drawBridge(ctx, sx, sy, obj.rotation, pxScale) });
      }
      // other props
      for (const obj of objects) if (!['Path', 'Bridge'].includes(obj.model)) {
        const [sx, sy] = toScreen(obj.x, obj.z);
        const drawer = propDrawers[obj.model];
        if (drawer) queue.push({ z: obj.z, draw: () => drawer(ctx, sx, sy, obj.rotation, pxScale) });
      }
      // local player
      const [px, pz] = toScreen(player.x, player.z);
      queue.push({ z: player.z, draw: () => drawAvatar(ctx, px, pz, '#efb64e', player.angle, null, pxScale) });
      // remote players
      for (const [id, r] of remotes) {
        const [sx, sy] = toScreen(r.x, r.z);
        queue.push({ z: r.z, draw: () => drawAvatar(ctx, sx, sy, '#8bd6b8', r.rotation, r.name, pxScale) });
      }
      // build preview
      if (building.current?.model && building.current.x !== undefined) {
        const [sx, sy] = toScreen(Number(building.current.x), Number(building.current.z));
        queue.push({ z: Number(building.current.z) - 0.1, draw: () => {
          ctx.globalAlpha = 0.5;
          const d = propDrawers[building.current.model];
          if (d) d(ctx, sx, sy, Number(building.current.rotation) || 0, pxScale);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = '#ffe3a0';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sx, sy, 6 * pxScale, 0, TAU);
          ctx.stroke();
        }});
      }
      queue.sort((a, b) => a.z - b.z);
      for (const item of queue) item.draw();

      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);

    // update remote peers
    const syncPeers = () => {
      for (const [id, r] of remotes) if (!peers[id]) remotes.delete(id);
      for (const [id, entry] of Object.entries(peers)) {
        if (!remotes.has(id)) remotes.set(id, { x: entry.x, z: entry.z, rotation: entry.rotation, name: null });
        else Object.assign(remotes.get(id), { x: entry.x, z: entry.z, rotation: entry.rotation });
      }
    };
    syncPeers();
    // store for external peer updates
    mount.current._syncPeers = syncPeers;

    return () => { cancelAnimationFrame(frame); observer.disconnect(); container.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); container.removeEventListener('blur', clear); window.removeEventListener('blur', clear); canvas.remove(); };
  }, [room.id, tier]);

  // update peers when prop changes
  useEffect(() => {
    if (mount.current?._syncPeers) mount.current._syncPeers();
  }, [peers]);

  const keys = [['KeyW', ArrowUp, 'Move forward'], ['KeyA', ArrowLeft, 'Move left'], ['KeyS', ArrowDown, 'Move backward'], ['KeyD', ArrowRight, 'Move right']];
  return <div className="island-stage"><div className="island-viewport" ref={mount} tabIndex={0} aria-label="2D island. Focus and use WASD to move. Drag or click to interact." />
    <span className="island-instructions">WASD or arrows to move</span>
    <div className={`touch-controls ${settings.mobile ? 'always' : ''}`}><div className="joystick" aria-label="Movement joystick" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); const rect = event.currentTarget.getBoundingClientRect(); const x = event.clientX - rect.left - rect.width / 2, y = event.clientY - rect.top - rect.height / 2; inputs.current.clear(); if (Math.abs(x) > 9) inputs.current.add(x < 0 ? 'KeyA' : 'KeyD'); if (Math.abs(y) > 9) inputs.current.add(y < 0 ? 'KeyW' : 'KeyS'); }} onPointerMove={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) return; const rect = event.currentTarget.getBoundingClientRect(); const x = event.clientX - rect.left - rect.width / 2, y = event.clientY - rect.top - rect.height / 2; inputs.current.clear(); if (Math.abs(x) > 9) inputs.current.add(x < 0 ? 'KeyA' : 'KeyD'); if (Math.abs(y) > 9) inputs.current.add(y < 0 ? 'KeyW' : 'KeyS'); }} onLostPointerCapture={() => inputs.current.clear()}>{keys.map(([key, Icon, label]) => <Icon key={key} className={`joy-${key}`} aria-label={label} size={15} />)}</div></div>
  </div>;
}

export function Islands() {
  const { player, action, showAuth, flash } = useApp();
  const { data, loading, error, reload } = useData('islands', '', 8500);
  const [dialog, setDialog] = useState('');
  const [chat, setChat] = useState(false);
  const [layout, setLayout] = useState(false);
  const [selection, setSelection] = useState(null);
  const [peers, setPeers] = useState({});
  const room = data?.current;
  const own = room?.owner === player?.id;
  const { connected, send } = useLive({ enabled: Boolean(room && player), watch: room ? { kind: 'island', id: room.id } : null, receive: event => {
    if (event.kind === 'layout' || event.kind === 'removed') reload();
    if (event.kind === 'removed') flash('You were removed from the island.', true);
    if (event.kind === 'pose') setPeers(previous => ({ ...previous, [event.id]: event }));
    if (event.kind === 'depart') setPeers(previous => { const next = { ...previous }; delete next[event.id]; return next; });
  } });
  useEffect(() => { setPeers({}); setSelection(null); setChat(false); setLayout(false); }, [room?.id]);
  useEffect(() => { if (!connected) setPeers({}); }, [connected]);
  useEffect(() => { if (!room) return; const timer = setInterval(() => action('island.heartbeat', { id: room.id }, { quiet: true, silent: true }), 25_000); return () => clearInterval(timer); }, [room?.id, action]);
  const manage = (mode, extra = {}) => action('island.manage', { id: room.id, mode, ...extra });
  const open = type => player ? setDialog(type) : showAuth('login');
  return <><PageTitle icon={Compass} eyebrow="BEYOND THE VAULT" title={room?.data.name || 'Islands'} description={room ? 'Explore together or build your own corner of the world.' : 'Build a 2D island, invite your friends, and visit worlds made by other players.'} action={room ? <button type="button" className="button secondary" onClick={() => action('island.leave')}><LogOut size={17} /> Leave island</button> : <div className="button-row"><button type="button" className="button secondary" onClick={() => open('join')}>Join by code</button><button type="button" className="button primary" onClick={() => open('create')}><Plus size={17} /> Create island</button></div>} />
    {loading ? <Loading /> : error ? <DataError error={error} retry={reload} /> : room ? <>
      <div className="toolbar"><span className="room-code"><span>ROOM</span> {room.id}</span><div className="button-row wrap"><Status value={connected ? 'Live' : 'Connecting'} /><Status value={room.data.public ? 'Public' : 'Private'} />{own && <button className="button secondary small" onClick={() => setDialog('invite')}><Users size={15} /> Invite</button>}{own && <button className="button primary small" onClick={() => { setLayout(!layout); if (layout) setSelection(null); }}><Hammer size={15} /> {layout ? 'Close builder' : 'Build'}</button>}</div></div>
      <IslandStage room={room} peers={peers} send={send} selection={selection} onPick={(x, z) => setSelection(old => ({ ...old, x, z }))} settings={player?.settings ?? {}} />
      <div className="columns spaced"><Panel title="Visitors" icon={Users} action={<Status value={`${data.visitors.length}/${room.data.capacity}`} />}>{data.visitors.map(person => <div className="row" key={person.id}><span>{person.name}{person.id === room.owner ? ' · Host' : ''}</span>{own && person.id !== player?.id && <button className="button secondary small" onClick={() => manage('kick', { target: person.id })}>Remove</button>}</div>)}<div className="button-row spaced wrap">{own ? <><button className="button secondary small" onClick={() => setDialog('settings')}>Island settings</button><button className="button secondary small" disabled={room.data.tier >= 5} onClick={() => manage('upgrade')}><Gem size={14} /> Expand · {room.data.tier * 8} gems</button></> : <button className="button secondary small" onClick={() => setDialog('report')}><Flag size={14} /> Report</button>}</div></Panel><Panel icon={MessageCircle} title="Island chat" action={<button className="button secondary small" onClick={() => setChat(!chat)}>{chat ? 'Minimize' : 'Open chat'}</button>}>{chat ? <Chat embeddedRoom={`island:${room.id}`} compact /> : <p className="muted">Chat with visitors in this room.</p>}</Panel></div>
      {own && layout && <Panel className="spaced" icon={Hammer} title="Island builder" action={<Status value={`${room.data.objects.length}/${room.data.tier * 20} props`} />}><p>Choose a model and click the island to preview its position, or enter coordinates below.</p><div className="prop-grid">{Object.entries(catalog).map(([model, item]) => <button type="button" className={`prop ${model === selection?.model && !selection?.object ? 'selected' : ''}`} key={model} onClick={() => setSelection({ model, x: 0, z: 0, rotation: 0 })}><Box size={19} /><strong>{model}</strong><small>{item.type}</small><Price value={item.price} /></button>)}</div>
      {selection && <form className="placement spaced" onSubmit={async event => { event.preventDefault(); if (await manage(selection.object ? 'move' : 'place', selection)) setSelection(null); }}><strong>{selection.object ? 'Move' : 'Place'} {selection.model}</strong><div className="inline-fields"><label>X position<input aria-label="X position" type="number" step="0.1" value={selection.x} onChange={event => setSelection({ ...selection, x: event.target.value })} /></label><label>Z position<input aria-label="Z position" type="number" step="0.1" value={selection.z} onChange={event => setSelection({ ...selection, z: event.target.value })} /></label><label>Rotation<input type="number" min="0" max="359" value={selection.rotation} onChange={event => setSelection({ ...selection, rotation: event.target.value })} /></label><button aria-label="Rotate 45 degrees" className="icon-button" type="button" onClick={() => setSelection({ ...selection, rotation: (Number(selection.rotation) + 45) % 360 })}><RotateCw size={17} /></button></div><div className="button-row"><button className="button primary" type="submit">{selection.object ? 'Save position' : `Buy and place · ${catalog[selection.model].price} coins`}</button><button className="button secondary" type="button" onClick={() => setSelection(null)}>Cancel</button></div></form>}
      {room.data.objects.map(item => <div className="row" key={item.id}><div><strong>{item.model}</strong><small>({item.x}, {item.z}) · {item.rotation}°</small></div><div className="button-row"><button className="button secondary small" onClick={() => setSelection({ ...item, object: item.id })}>Move</button><button className="button secondary small" onClick={async () => { if (await manage('remove', { object: item.id })) setSelection(null); }}>Remove</button></div></div>)}</Panel>}
    </> : <><Panel title="Explore islands" icon={Trees}>{data?.islands?.length ? <div className="card-grid">{data.islands.map(item => <article className="item-card" key={item.id}><div className="item-cover island-card"><Trees size={40} /><Status value={item.public ? 'Public' : 'Private'} /></div><div className="item-body"><h3>{item.name}</h3><p>Island tier {item.tier} · {item.capacity} slots</p><button className="button primary small" onClick={() => action('island.join', { id: item.id })}>Visit island <ArrowRight size={15} /></button></div></article>)}</div> : <Empty icon={Compass} title="No public islands yet" description="Build the first island or join a friend's using their room code." />}</Panel>{data?.invitations?.length > 0 && <Panel className="spaced" title="Island invitations" icon={Users}>{data.invitations.map(invite => <div key={invite.id} className="row"><span>{invite.data.host} invited you to {invite.data.name}.</span><div className="button-row"><button className="button primary small" onClick={() => action('island.respond', { id: invite.id, accept: true })}>Accept</button><button className="button secondary small" onClick={() => action('island.respond', { id: invite.id, accept: false })}>Decline</button></div></div>)}</Panel>}</>}
    {dialog && <Modal title={{ create: 'Create an island', join: 'Join an island', settings: 'Island settings', invite: 'Invite a player', report: 'Report island' }[dialog]} close={() => setDialog('')}>
      {dialog === 'invite' && room ? <PlayerSearch label="Invite" onPick={async person => { if (await action('island.invite', { id: room.id, target: person.id })) setDialog(''); }} /> : <form className="form-stack" onSubmit={async event => { event.preventDefault(); const form = new FormData(event.currentTarget); const values = { name: form.get('name'), public: form.has('public') }; const result = dialog === 'create' ? await action('island.create', values) : dialog === 'settings' ? await manage('settings', values) : dialog === 'report' ? await action('island.report', { id: room.id, reason: form.get('reason') }) : await action('island.join', { id: form.get('code'), code: true }); if (result) setDialog(''); }}>
        {dialog === 'join' ? <label>Room code<input name="code" minLength={6} maxLength={6} required placeholder="Six characters" /></label> : dialog === 'report' ? <label>Reason<textarea name="reason" maxLength={250} required /></label> : <><label>Island name<input required name="name" maxLength={42} defaultValue={dialog === 'settings' ? room.data.name : ''} /></label><label className="check"><input type="checkbox" name="public" defaultChecked={dialog === 'settings' ? room.data.public : true} /> Public island</label>{dialog === 'create' && data?.islands.some(item => item.owner === player?.id) && <p>The next island slot costs 12 gems. Your first island is free.</p>}</>}
        <button type="submit" className="button primary">{{ create: 'Create island', join: 'Join island', settings: 'Save changes', report: 'Submit report' }[dialog]}</button></form>}
    </Modal>}
  </>;
}
