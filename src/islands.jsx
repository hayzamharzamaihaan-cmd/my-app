import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Box, Compass, Flag, Gem, Hammer, LogOut, MessageCircle, Plus, RotateCw, Trees, Users } from 'lucide-react';
import { props as catalog } from './rules.js';
import { Chat } from './social-pages.jsx';
import { DataError, Empty, Loading, Modal, PageTitle, Panel, PlayerSearch, Price, Status, useApp, useData, useLive } from './ui.jsx';

const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.83, ...extra });
const mesh = (geometry, color, x, y, z, root) => {
  const object = new THREE.Mesh(geometry, material(color));
  object.position.set(x, y, z); object.castShadow = true; object.receiveShadow = true; root.add(object); return object;
};
const block = (width, height, depth, color, x, y, z, root) => mesh(new THREE.BoxGeometry(width, height, depth), color, x, y, z, root);
const cylinder = (top, bottom, height, color, x, y, z, root, sides = 10) => mesh(new THREE.CylinderGeometry(top, bottom, height, sides), color, x, y, z, root);
const release = object => object.traverse(part => { part.geometry?.dispose(); if (part.material) { part.material.map?.dispose(); part.material.dispose(); } });

function makeModel(name) {
  const group = new THREE.Group();
  if (name === 'Pine') {
    cylinder(.17, .25, 2.45, '#775133', 0, 1.2, 0, group, 7);
    for (let index = 0; index < 3; index++) cylinder(0, 1.15 - index * .23, 1.6, ['#2b6947', '#347953', '#4d925b'][index], 0, 1.57 + index * .62, 0, group, 7);
  }
  if (name === 'Lantern') {
    cylinder(.07, .16, 1.65, '#423233', 0, .8, 0, group, 6); block(.42, .47, .42, '#ffd27a', 0, 1.73, 0, group).material.emissive.set('#b16b23');
    cylinder(0, .35, .32, '#47352d', 0, 2.09, 0, group, 4);
  }
  if (name === 'Cottage') {
    const visible = new THREE.Group(); const interior = new THREE.Group(); group.add(visible, interior); group.userData.roof = visible;
    block(4.1, .18, 3.8, '#9d8054', 0, .09, 0, interior);
    block(3.95, 2.4, .18, '#b88755', 0, 1.25, -1.75, interior);
    for (const side of [-1, 1]) block(.19, 2.4, 3.65, '#b88755', side * 1.95, 1.25, 0, interior);
    const front = new THREE.Group(); group.add(front); group.userData.front = front;
    block(1.18, 2.35, .23, '#bf955c', -1.39, 1.25, 1.78, front); block(1.18, 2.35, .23, '#bf955c', 1.39, 1.25, 1.78, front);
    block(1.7, .65, .23, '#ccb17c', 0, 2.12, 1.78, front);
    for (const side of [-1, 1]) block(.55, .6, .08, '#ffcc74', side * 1.36, 1.34, 1.92, front);
    for (const side of [-1, 1]) { const roof = block(2.53, .18, 4.12, '#754232', side * 1.03, 2.91, 0, visible); roof.rotation.z = -side * .47; }
    block(.5, 1.2, .56, '#655049', 1.26, 3.12, -.6, visible);
    block(1.3, .16, .81, '#b8b0a0', 0, .08, 2.02, interior);
    block(.9, .6, .67, '#916742', -.99, .4, -.94, interior);
    block(1.08, .13, .8, '#c69152', -.99, .75, -.94, interior);
  }
  if (name === 'Bench') {
    block(1.7, .14, .58, '#ac7140', 0, .52, 0, group); block(1.7, .38, .12, '#aa7648', 0, .89, -.23, group);
    for (const side of [-1, 1]) block(.13, .56, .46, '#4c4137', side * .64, .28, 0, group);
  }
  if (name === 'Bridge') {
    for (let index = 0; index < 9; index++) block(1.8, .16, .42, index % 2 ? '#a77b4c' : '#946a41', 0, .18 + Math.sin(index * Math.PI / 8) * .22, (index - 4) * .44, group);
    for (const side of [-1, 1]) { block(.13, .13, 4, '#735234', side * .84, .76, 0, group); for (const end of [-1, 1]) block(.15, .68, .15, '#77583c', side * .84, .45, end * 1.78, group); }
  }
  if (name === 'Path') block(1.7, .1, 1.7, '#c4a678', 0, .05, 0, group);
  if (name === 'Fountain') { cylinder(1.06, 1.09, .32, '#a09882', 0, .18, 0, group); cylinder(.92, .92, .1, '#6cbdc6', 0, .36, 0, group); cylinder(.26, .42, .99, '#b5ae9c', 0, .61, 0, group); cylinder(.57, .26, .17, '#c9c0a9', 0, 1.12, 0, group); cylinder(.47, .47, .05, '#96cbd3', 0, 1.22, 0, group); }
  return group;
}

function avatar(color) {
  const group = new THREE.Group();
  block(.75, .7, .62, color, 0, .57, 0, group);
  block(.51, .13, .42, '#5a482a', 0, .16, 0, group);
  cylinder(.38, .35, .13, '#d8a950', 0, .98, 0, group, 5);
  for (const x of [-.15, .15]) block(.06, .13, .02, '#2b2220', x, .63, .315, group);
  block(.17, .045, .015, '#49352b', 0, .48, .32, group);
  return group;
}

function IslandStage({ room, peers, send, selection, onPick, settings }) {
  const mount = useRef(null);
  const sceneRef = useRef(null);
  const inputs = useRef(new Set());
  const pick = useRef(onPick);
  const transmit = useRef(send);
  const building = useRef(selection);
  const [failure, setFailure] = useState('');
  const [hint, setHint] = useState('');
  pick.current = onPick; building.current = selection; transmit.current = send;
  const tier = room.data.tier;

  useEffect(() => {
    const container = mount.current;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: settings.graphics !== 'low', alpha: false }); }
    catch { setFailure('This browser could not start WebGL. Enable hardware acceleration to explore islands.'); return; }
    setFailure('');
    const scene = new THREE.Scene();
    const radius = 18 + (tier - 1) * 3;
    scene.background = new THREE.Color('#91c2cc'); scene.fog = new THREE.Fog('#91c2cc', 44, 105);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.graphics === 'high' ? 2 : 1.45));
    renderer.shadowMap.enabled = settings.graphics !== 'low'; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
    container.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(48, 1, .1, 150);
    const ambient = new THREE.HemisphereLight('#e9f6f4', '#88865d', 2.25); scene.add(ambient);
    const sunshine = new THREE.DirectionalLight('#fff1cf', 2.4); sunshine.position.set(-14, 29, 16); sunshine.castShadow = renderer.shadowMap.enabled;
    Object.assign(sunshine.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25 }); sunshine.shadow.mapSize.set(1024, 1024); sunshine.shadow.bias = -.0003; scene.add(sunshine);
    const terrain = new THREE.Group(); scene.add(terrain);
    const ocean = mesh(new THREE.PlaneGeometry(250, 250), '#377e8e', 0, -.58, 0, terrain); ocean.rotation.x = -Math.PI / 2;
    cylinder(radius + 1.7, radius + 2.2, .65, '#d8bc81', 0, -.33, 0, terrain, 40);
    cylinder(radius, radius + .4, .22, '#659051', 0, -.12, 0, terrain, 40);
    for (let index = 0; index < 28; index++) {
      const a = index * 2.39996; const range = 4 + (index * 13 % 12) * (radius - 3) / 13;
      const x = Math.cos(a) * range, z = Math.sin(a) * range;
      if (index % 3 === 0 && Math.hypot(x, z + 4) > 4) { const tree = makeModel('Pine'); tree.scale.setScalar(.74 + index % 6 * .1); tree.position.set(x, 0, z); terrain.add(tree); }
      else { const grass = cylinder(.23, .5, .075, index % 2 ? '#779b58' : '#507e4f', x, .035, z, terrain, 6); grass.scale.z = .5; }
      if (index % 2 === 0) { const ripple = block(.9 + index % 5, .018, .06, '#86b9ba', Math.cos(a) * (radius + 4 + index % 6), -.56, Math.sin(a) * (radius + 4 + index % 6), terrain); ripple.rotation.y = a; }
    }
    for (const x of [-9.7, -7.8, -6.2]) { const mountain = mesh(new THREE.ConeGeometry(1.7 + Math.abs(x) % 2, 4 + Math.abs(x) % 3, 5), '#6f8271', x, 1.9, -radius + 6, terrain); mountain.rotation.y = x; }
    for (let index = 0; index < 7; index++) { const path = makeModel('Path'); path.position.set(Math.sin(index * .26) * 2, 0, 7 - index * 1.55); terrain.add(path); }
    const lodge = makeModel('Cottage'); lodge.position.set(1.8, 0, -5); terrain.add(lodge);
    const bridge = makeModel('Bridge'); bridge.position.set(0, -.1, radius + .6); terrain.add(bridge);
    const local = avatar('#efb64e'); local.position.set(0, 0, 5); scene.add(local);
    const remoteRoot = new THREE.Group(); const propsRoot = new THREE.Group(); const preview = new THREE.Group(); scene.add(remoteRoot, propsRoot, preview);
    const ray = new THREE.Raycaster(); const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const target = new THREE.Vector3();
    let angle = 0, pitch = .56, jumping = 0, pointer = null, last = performance.now(), frame, lastSend = 0, lastHint = 0;
    let indoors = null;
    const resize = () => { const width = container.clientWidth || 640; const height = container.clientHeight || 420; renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix(); };
    const observer = new ResizeObserver(resize); observer.observe(container); resize();
    const keydown = event => {
      if (!['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyE'].includes(event.code)) return;
      inputs.current.add(event.code); event.preventDefault();
    };
    const keyup = event => inputs.current.delete(event.code);
    const clear = () => inputs.current.clear();
    const down = event => { container.focus(); pointer = [event.clientX, event.clientY, event.clientX, event.clientY]; renderer.domElement.setPointerCapture(event.pointerId); };
    const move = event => {
      if (!pointer) return;
      const speed = .003 * ((settings.sensitivity || 5) / 4);
      angle -= (event.clientX - pointer[2]) * speed;
      pitch = THREE.MathUtils.clamp(pitch + (event.clientY - pointer[3]) * speed, .16, 1.25);
      pointer[2] = event.clientX; pointer[3] = event.clientY;
    };
    const up = event => {
      if (pointer && Math.hypot(event.clientX - pointer[0], event.clientY - pointer[1]) < 8 && building.current?.model) {
        const rect = renderer.domElement.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
        if (ray.ray.intersectPlane(ground, target) && Math.hypot(target.x, target.z) <= radius - 1) pick.current(Math.round(target.x * 10) / 10, Math.round(target.z * 10) / 10);
      }
      pointer = null;
    };
    const cancel = () => { pointer = null; };
    container.addEventListener('keydown', keydown); window.addEventListener('keyup', keyup); container.addEventListener('blur', clear); window.addEventListener('blur', clear);
    renderer.domElement.addEventListener('pointerdown', down); renderer.domElement.addEventListener('pointermove', move); renderer.domElement.addEventListener('pointerup', up); renderer.domElement.addEventListener('pointercancel', cancel);
    sceneRef.current = { remoteRoot, propsRoot, preview, remotes: new Map() };
    const animate = clock => {
      const dt = Math.min(.045, (clock - last) / 1000); last = clock;
      const keys = inputs.current;
      const forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
      const side = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
      if (forward || side) {
        const dx = -Math.sin(angle) * forward + Math.cos(angle) * side;
        const dz = -Math.cos(angle) * forward - Math.sin(angle) * side;
        const mag = Math.hypot(dx, dz);
        const nextX = local.position.x + dx / mag * dt * 5.3, nextZ = local.position.z + dz / mag * dt * 5.3;
        if (Math.hypot(nextX, nextZ) < radius + .65) { local.position.x = nextX; local.position.z = nextZ; }
        local.rotation.y = Math.atan2(dx, dz);
      }
      if (keys.has('Space') && local.position.y <= .01) { jumping = 5.7; keys.delete('Space'); }
      jumping -= 15 * dt; local.position.y = Math.max(0, local.position.y + jumping * dt);
      const buildings = [lodge, ...propsRoot.children.filter(object => object.userData.roof)];
      const near = buildings.find(object => Math.hypot(local.position.x - object.position.x, local.position.z - object.position.z) < 3.8);
      if (keys.has('KeyE')) {
        keys.delete('KeyE');
        if (indoors) { indoors.userData.roof.visible = true; indoors.userData.front.visible = true; local.position.z = indoors.position.z + 2.9; indoors = null; }
        else if (near) { indoors = near; indoors.userData.roof.visible = false; indoors.userData.front.visible = false; local.position.x = near.position.x; local.position.z = near.position.z + .7; }
      }
      if (indoors && Math.hypot(local.position.x - indoors.position.x, local.position.z - indoors.position.z) > 3.1) { indoors.userData.roof.visible = true; indoors.userData.front.visible = true; indoors = null; }
      if (clock - lastHint > 240) { lastHint = clock; setHint(indoors ? 'E · Exit building' : near ? 'E · Enter building' : ''); }
      const distance = indoors ? 5.4 : 9.2;
      target.set(local.position.x + Math.sin(angle) * Math.cos(pitch) * distance, local.position.y + 1.2 + Math.sin(pitch) * distance, local.position.z + Math.cos(angle) * Math.cos(pitch) * distance);
      camera.position.lerp(target, Math.min(1, dt * 9)); camera.lookAt(local.position.x, local.position.y + .95, local.position.z);
      for (const { group, pose } of sceneRef.current.remotes.values()) { group.position.lerp(pose.position, Math.min(1, dt * 14)); group.rotation.y = pose.rotation; }
      if (clock - lastSend >= 85) { lastSend = clock; transmit.current({ kind: 'pose', x: local.position.x, y: local.position.y, z: local.position.z, rotation: local.rotation.y }); }
      renderer.render(scene, camera); frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); container.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); window.removeEventListener('blur', clear); container.removeEventListener('blur', clear); renderer.dispose(); renderer.domElement.remove(); release(scene); sceneRef.current = null; };
  }, [room.id, tier, settings.graphics, settings.sensitivity]);

  const layout = JSON.stringify(room.data.objects);
  useEffect(() => {
    const root = sceneRef.current?.propsRoot;
    if (!root) return;
    for (const object of [...root.children]) { root.remove(object); release(object); }
    for (const row of JSON.parse(layout)) { const object = makeModel(row.model); object.position.set(row.x, .015, row.z); object.rotation.y = THREE.MathUtils.degToRad(row.rotation); root.add(object); }
  }, [layout, room.id, tier, settings.graphics, settings.sensitivity]);

  useEffect(() => {
    const root = sceneRef.current?.preview;
    if (!root) return;
    for (const object of [...root.children]) { root.remove(object); release(object); }
    if (!selection?.model) return;
    const preview = makeModel(selection.model);
    preview.position.set(Number(selection.x), .12, Number(selection.z)); preview.rotation.y = THREE.MathUtils.degToRad(Number(selection.rotation));
    preview.traverse(part => { if (part.material) { part.material.transparent = true; part.material.opacity = .5; part.castShadow = false; } });
    root.add(preview);
    const ring = mesh(new THREE.RingGeometry(.7, .77, 30), '#ffe3a0', Number(selection.x), .025, Number(selection.z), root); ring.rotation.x = -Math.PI / 2;
  }, [selection, room.id, tier, settings.graphics, settings.sensitivity]);

  useEffect(() => {
    const current = sceneRef.current;
    if (!current) return;
    for (const [id, remote] of current.remotes) if (!peers[id]) { current.remoteRoot.remove(remote.group); release(remote.group); current.remotes.delete(id); }
    for (const [id, entry] of Object.entries(peers)) {
      const pose = { position: new THREE.Vector3(entry.x, entry.y, entry.z), rotation: entry.rotation };
      if (current.remotes.has(id)) current.remotes.get(id).pose = pose;
      else { const group = avatar('#8bd6b8'); group.position.copy(pose.position); current.remoteRoot.add(group); current.remotes.set(id, { group, pose }); }
    }
  }, [peers, room.id, tier, settings.graphics, settings.sensitivity]);

  const keys = [['KeyW', ArrowUp, 'Move forward'], ['KeyA', ArrowLeft, 'Move left'], ['KeyS', ArrowDown, 'Move backward'], ['KeyD', ArrowRight, 'Move right']];
  return <div className="island-stage"><div className="island-viewport" ref={mount} tabIndex={0} aria-label="3D island. Focus and use WASD to move, Space to jump, E to interact." />{failure ? <div className="island-failure">{failure}</div> : <><span className="island-instructions">WASD or arrows to move · Space to jump · Drag to look</span>{hint && <button className="button secondary interaction" onClick={() => inputs.current.add('KeyE')}>{hint}</button>}<div className={`touch-controls ${settings.mobile ? 'always' : ''}`}><div className="joystick" aria-label="Movement joystick" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); const rect = event.currentTarget.getBoundingClientRect(); const x = event.clientX - rect.left - rect.width / 2, y = event.clientY - rect.top - rect.height / 2; inputs.current.clear(); if (Math.abs(x) > 9) inputs.current.add(x < 0 ? 'KeyA' : 'KeyD'); if (Math.abs(y) > 9) inputs.current.add(y < 0 ? 'KeyW' : 'KeyS'); }} onPointerMove={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) return; const rect = event.currentTarget.getBoundingClientRect(); const x = event.clientX - rect.left - rect.width / 2, y = event.clientY - rect.top - rect.height / 2; inputs.current.clear(); if (Math.abs(x) > 9) inputs.current.add(x < 0 ? 'KeyA' : 'KeyD'); if (Math.abs(y) > 9) inputs.current.add(y < 0 ? 'KeyW' : 'KeyS'); }} onLostPointerCapture={() => inputs.current.clear()}>{keys.map(([key, Icon, label]) => <Icon key={key} className={`joy-${key}`} aria-label={label} size={15} />)}</div><button className="button secondary" aria-label="Jump" onClick={() => inputs.current.add('Space')}>Jump</button></div></>}</div>;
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
  return <><PageTitle icon={Compass} eyebrow="BEYOND THE VAULT" title={room?.data.name || 'Islands'} description={room ? 'Explore together or build your own corner of the world.' : 'Build a 3D island, invite your friends, and visit worlds made by other players.'} action={room ? <button type="button" className="button secondary" onClick={() => action('island.leave')}><LogOut size={17} /> Leave island</button> : <div className="button-row"><button type="button" className="button secondary" onClick={() => open('join')}>Join by code</button><button type="button" className="button primary" onClick={() => open('create')}><Plus size={17} /> Create island</button></div>} />
    {loading ? <Loading /> : error ? <DataError error={error} retry={reload} /> : room ? <>
      <div className="toolbar"><span className="room-code"><span>ROOM</span> {room.id}</span><div className="button-row wrap"><Status value={connected ? 'Live' : 'Connecting'} /><Status value={room.data.public ? 'Public' : 'Private'} />{own && <button className="button secondary small" onClick={() => setDialog('invite')}><Users size={15} /> Invite</button>}{own && <button className="button primary small" onClick={() => { setLayout(!layout); if (layout) setSelection(null); }}><Hammer size={15} /> {layout ? 'Close builder' : 'Build'}</button>}</div></div>
      <IslandStage room={room} peers={peers} send={send} selection={selection} onPick={(x, z) => setSelection(old => ({ ...old, x, z }))} settings={player.settings} />
      <div className="columns spaced"><Panel title="Visitors" icon={Users} action={<Status value={`${data.visitors.length}/${room.data.capacity}`} />}>{data.visitors.map(person => <div className="row" key={person.id}><span>{person.name}{person.id === room.owner ? ' · Host' : ''}</span>{own && person.id !== player.id && <button className="button secondary small" onClick={() => manage('kick', { target: person.id })}>Remove</button>}</div>)}<div className="button-row spaced wrap">{own ? <><button className="button secondary small" onClick={() => setDialog('settings')}>Island settings</button><button className="button secondary small" disabled={room.data.tier >= 5} onClick={() => manage('upgrade')}><Gem size={14} /> Expand · {room.data.tier * 8} gems</button></> : <button className="button secondary small" onClick={() => setDialog('report')}><Flag size={14} /> Report</button>}</div></Panel><Panel icon={MessageCircle} title="Island chat" action={<button className="button secondary small" onClick={() => setChat(!chat)}>{chat ? 'Minimize' : 'Open chat'}</button>}>{chat ? <Chat embeddedRoom={`island:${room.id}`} compact /> : <p className="muted">Chat with visitors in this room.</p>}</Panel></div>
      {own && layout && <Panel className="spaced" icon={Hammer} title="Island builder" action={<Status value={`${room.data.objects.length}/${room.data.tier * 20} props`} />}><p>Choose a model and click the terrain to preview its position, or enter coordinates below.</p><div className="prop-grid">{Object.entries(catalog).map(([model, item]) => <button type="button" className={`prop ${model === selection?.model && !selection?.object ? 'selected' : ''}`} key={model} onClick={() => setSelection({ model, x: 0, z: 0, rotation: 0 })}><Box size={19} /><strong>{model}</strong><small>{item.type}</small><Price value={item.price} /></button>)}</div>
      {selection && <form className="placement spaced" onSubmit={async event => { event.preventDefault(); if (await manage(selection.object ? 'move' : 'place', selection)) setSelection(null); }}><strong>{selection.object ? 'Move' : 'Place'} {selection.model}</strong><div className="inline-fields"><label>X position<input aria-label="X position" type="number" step="0.1" value={selection.x} onChange={event => setSelection({ ...selection, x: event.target.value })} /></label><label>Z position<input aria-label="Z position" type="number" step="0.1" value={selection.z} onChange={event => setSelection({ ...selection, z: event.target.value })} /></label><label>Rotation<input type="number" min="0" max="359" value={selection.rotation} onChange={event => setSelection({ ...selection, rotation: event.target.value })} /></label><button aria-label="Rotate 45 degrees" className="icon-button" type="button" onClick={() => setSelection({ ...selection, rotation: (Number(selection.rotation) + 45) % 360 })}><RotateCw size={17} /></button></div><div className="button-row"><button className="button primary" type="submit">{selection.object ? 'Save position' : `Buy and place · ${catalog[selection.model].price} coins`}</button><button className="button secondary" type="button" onClick={() => setSelection(null)}>Cancel</button></div></form>}
      {room.data.objects.map(item => <div className="row" key={item.id}><div><strong>{item.model}</strong><small>({item.x}, {item.z}) · {item.rotation}°</small></div><div className="button-row"><button className="button secondary small" onClick={() => setSelection({ ...item, object: item.id })}>Move</button><button className="button secondary small" onClick={async () => { if (await manage('remove', { object: item.id })) setSelection(null); }}>Remove</button></div></div>)}</Panel>}
    </> : <><Panel title="Explore islands" icon={Trees}>{data?.islands?.length ? <div className="card-grid">{data.islands.map(item => <article className="item-card" key={item.id}><div className="item-cover island-card"><Trees size={40} /><Status value={item.public ? 'Public' : 'Private'} /></div><div className="item-body"><h3>{item.name}</h3><p>Island tier {item.tier} · {item.capacity} slots</p><button className="button primary small" onClick={() => action('island.join', { id: item.id })}>Visit island <ArrowRight size={15} /></button></div></article>)}</div> : <Empty icon={Compass} title="No public islands yet" description="Build the first island or join a friend’s using their room code." />}</Panel>{data?.invitations?.length > 0 && <Panel className="spaced" title="Island invitations" icon={Users}>{data.invitations.map(invite => <div key={invite.id} className="row"><span>{invite.data.host} invited you to {invite.data.name}.</span><div className="button-row"><button className="button primary small" onClick={() => action('island.respond', { id: invite.id, accept: true })}>Accept</button><button className="button secondary small" onClick={() => action('island.respond', { id: invite.id, accept: false })}>Decline</button></div></div>)}</Panel>}</>}
    {dialog && <Modal title={{ create: 'Create an island', join: 'Join an island', settings: 'Island settings', invite: 'Invite a player', report: 'Report island' }[dialog]} close={() => setDialog('')}>
      {dialog === 'invite' && room ? <PlayerSearch label="Invite" onPick={async person => { if (await action('island.invite', { id: room.id, target: person.id })) setDialog(''); }} /> : <form className="form-stack" onSubmit={async event => { event.preventDefault(); const form = new FormData(event.currentTarget); const values = { name: form.get('name'), public: form.has('public') }; const result = dialog === 'create' ? await action('island.create', values) : dialog === 'settings' ? await manage('settings', values) : dialog === 'report' ? await action('island.report', { id: room.id, reason: form.get('reason') }) : await action('island.join', { id: form.get('code'), code: true }); if (result) setDialog(''); }}>
        {dialog === 'join' ? <label>Room code<input name="code" minLength={6} maxLength={6} required placeholder="Six characters" /></label> : dialog === 'report' ? <label>Reason<textarea name="reason" maxLength={250} required /></label> : <><label>Island name<input required name="name" maxLength={42} defaultValue={dialog === 'settings' ? room.data.name : ''} /></label><label className="check"><input type="checkbox" name="public" defaultChecked={dialog === 'settings' ? room.data.public : true} /> Public island</label>{dialog === 'create' && data?.islands.some(item => item.owner === player?.id) && <p>The next island slot costs 12 gems. Your first island is free.</p>}</>}
        <button type="submit" className="button primary">{{ create: 'Create island', join: 'Join island', settings: 'Save changes', report: 'Submit report' }[dialog]}</button></form>}
    </Modal>}
  </>;
}
