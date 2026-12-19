import * as THREE from 'three';
import {OrbitControls} from './vendor/OrbitControls.js';
import {EffectComposer} from './vendor/postprocessing/EffectComposer.js';
import {RenderPass} from './vendor/postprocessing/RenderPass.js';
import {UnrealBloomPass} from './vendor/postprocessing/UnrealBloomPass.js';
import {OutputPass} from './vendor/postprocessing/OutputPass.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {FACADE_AZIMUTH, MIDSUMMER, computeSolarPosition, sunDirectionVector, compassLabel} from './solar.js';
import {environment} from './lighting.js';
import {assignFinish, assignRug} from './finishes.js';
import {wireCatalog} from './catalog-ui.js';

const $ = id => document.getElementById(id);
const read = async path => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
};
const plan = (x,y,z=0) => new THREE.Vector3(x,z,-y);
const modelReady = new GLTFLoader().loadAsync('assets/flat.glb');
const [items, model, {scene: apartment}] = await Promise.all([
  read('assets/items.json'),read('assets/model.json'),modelReady
]).catch(error => {
  $('status').textContent = 'Could not load the model. Open this page through the local server.';
  throw error;
});

function createRenderer(options = {}) {
  const renderer = new THREE.WebGLRenderer({antialias:true,...options});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  return renderer;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color('#dfe5da');
const camera = new THREE.PerspectiveCamera(42,1,.04,100);
const renderer = createRenderer();
let sceneDirty=true;
let frameRequest=null;
function requestFrame(){
  if(frameRequest===null)frameRequest=requestAnimationFrame(frame);
}
function invalidateScene(){
  sceneDirty=true;
  requestFrame();
}
const apartmentEnvironment=environment(renderer);
scene.environment=apartmentEnvironment.texture;
$('view').append(renderer.domElement);
const composer=new EffectComposer(renderer);
composer.addPass(new RenderPass(scene,camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1,1),.115,.32,1.3));
composer.addPass(new OutputPass());
const controls = new OrbitControls(camera,renderer.domElement);
controls.enableDamping = true;
controls.addEventListener('change',invalidateScene);
controls.minDistance = .45;
controls.maxDistance = 36;
controls.maxPolarAngle = Math.PI*.485;
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
scene.add(apartment);
const fill = new THREE.HemisphereLight('#e7efff','#b7a89c',1.45);
const bounce = new THREE.DirectionalLight('#e3ecff',.30);
bounce.position.copy(plan(7.5,10,5.5));
const sun = new THREE.DirectionalLight('#fff1d2',2.6);
sun.target.position.copy(plan(6,4));
sun.castShadow = true;
sun.shadow.mapSize.set(3072,3072);
Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:.1,far:44});
sun.shadow.normalBias = .008;
sun.shadow.bias = -.00012;
scene.add(fill,bounce,sun,sun.target);
const lamps = [[2,5.8],[5.2,5.7],[9.5,4.5],[8.6,1.3],[11.4,1.3],[4.3,1.8],[1.4,3.4]]
  .map(([x,y]) => {
    const lamp = new THREE.PointLight('#ffe3c2',17,5,2);
    lamp.position.copy(plan(x,y,2.52));
    scene.add(lamp);
    return lamp;
  });
const lightDiffuser=new THREE.MeshStandardMaterial({
  color:'#f4efe4',emissive:'#ffdfb4',emissiveIntensity:1.55,roughness:.65
});
const pendantBulb=new THREE.MeshPhysicalMaterial({
  color:'#fff2d6',emissive:'#ffbc63',emissiveIntensity:2,roughness:.27
});
const reflectiveFinishes={
  burgundy:new THREE.MeshPhysicalMaterial({color:'#652419',metalness:.28,roughness:.23,clearcoat:1,clearcoatRoughness:.14}),
  brown_glass:new THREE.MeshPhysicalMaterial({
    color:'#ae865e',roughness:.065,transmission:.83,ior:1.48,
    thickness:.009,attenuationColor:'#896343',attenuationDistance:.043
  }),
  chrome:new THREE.MeshStandardMaterial({color:'#e4e6ed',metalness:.93,roughness:.14}),
  reflector:new THREE.MeshPhysicalMaterial({color:'#f9e6c6',roughness:.43}),
  amber_glass:new THREE.MeshPhysicalMaterial({
    color:'#c3733f',roughness:.16,transmission:.53,thickness:.018,
    attenuationColor:'#bd6834',attenuationDistance:.08,ior:1.47
  }),
  clear_diffuser:new THREE.MeshPhysicalMaterial({
    color:'#f4ead6',transparent:true,opacity:.22,roughness:.07,depthWrite:false,side:THREE.FrontSide
  })
};
const pendantLamps=[];
const bedsideLamps=[];
const rug=model.items.builtin_terracotta_rug;
const bauhausTexture=new THREE.TextureLoader().load('assets/bauhaus-1923.jpg',invalidateScene);
bauhausTexture.colorSpace=THREE.SRGBColorSpace;
const anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());

const parts = [...apartment.children];
apartment.updateMatrixWorld(true);
const plannedGroups = new Map();
const blockers = [];
for(const mesh of parts) {
  if(!mesh.isMesh) continue;
  const name=mesh.name;
  mesh.castShadow=!name.includes('glass')&&!name.startsWith('floor');
  mesh.receiveShadow=true;
  const finish = mesh.material.name;
  if(finish==='bauhaus_paper'){
    const bounds=new THREE.Box3().setFromObject(mesh);
    const geometry=mesh.geometry.clone();
    const pos=geometry.attributes.position;
    const point=new THREE.Vector3();
    const uv=[];
    for(let i=0;i<pos.count;i++){
      point.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
      uv.push((bounds.max.z-point.z)/(bounds.max.z-bounds.min.z),
        (point.y-bounds.min.y)/(bounds.max.y-bounds.min.y));
    }
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    mesh.geometry=geometry;
    mesh.material=new THREE.MeshStandardMaterial({map:bauhausTexture,roughness:.93});
  } else if(name===rug.prefix+'0_pile') {
    assignRug(mesh,rug.dimensions,anisotropy);
  } else if(finish==='bulb'){
    mesh.material=pendantBulb;
    mesh.castShadow=false;
    const bedside=name.startsWith(model.items.builtin_bedside_sconces.prefix);
    const lamp=new THREE.PointLight('#ffdbab',bedside?4.5:8,bedside?2.3:3,2);
    new THREE.Box3().setFromObject(mesh).getCenter(lamp.position);
    lamp.position.y-=.03;
    scene.add(lamp);
    (bedside?bedsideLamps:pendantLamps).push(lamp);
  } else if(reflectiveFinishes[finish]){
    mesh.material=reflectiveFinishes[finish];
    if(finish==='clear_diffuser'||finish==='brown_glass'||finish==='amber_glass')mesh.castShadow=false;
  } else if(finish==='glass') {
    mesh.castShadow=false;
    mesh.material=new THREE.MeshPhysicalMaterial({
      color:'#b6cfd1',roughness:.12,transparent:true,opacity:.22,depthWrite:false,side:THREE.FrontSide
    });
  } else if(name.startsWith('ceiling_lamp_')) {
    mesh.material=lightDiffuser;
    mesh.castShadow=false;
  } else if(finish==='steel'||finish==='bronze'||finish==='dark_bronze') {
    mesh.material=mesh.material.clone();
    mesh.material.roughness=finish==='steel'?.29:.46;
    mesh.material.metalness=.29;
  } else {
    let floor;
    if(name.startsWith('floor_')||name.startsWith('existing_floor_')){
      if(name==='existing_floor_kitchen')floor='slate';
      else if(name.startsWith('floor_threshold_')&&finish==='stone')floor='tile';
      else if(/bath|wc|coat|pantry|existing_floor_dining/.test(name))floor='tile';
      else if(!/balcony|existing_floor_/.test(name))floor='parquet';
    }
    assignFinish(mesh,finish,floor,anisotropy);
  }
  if(/_(pier\d+|end|sill\d+)$|^bath_shaft$|^study_niche$|^item_|^planned_office_chair_|^existing_(sofa|range|base_cabinets)|^variant2_/.test(name)){
    const bounds=new THREE.Box3().setFromObject(mesh);
    if(bounds.max.y>.45 && bounds.min.y<1.38) blockers.push({mesh,bounds});
  }
  for(const [id, spec] of Object.entries(model.items)){
    if(name.startsWith(spec.prefix)){
      if(!plannedGroups.has(id)) plannedGroups.set(id,[]);
      plannedGroups.get(id).push(mesh);
      break;
    }
  }
}

const speakerId='builtin_living_three_way_speakers';
const speakerSpec=model.items[speakerId];
for(const [index,mount] of speakerSpec.mounts.entries()){
  const group=new THREE.Group();
  group.position.copy(plan(...mount.pivot));
  apartment.add(group);
  const speakers=plannedGroups.get(speakerId).filter(mesh=>mesh.name.startsWith(speakerSpec.prefix+index+'_'));
  for(const mesh of speakers)group.attach(mesh);
  group.position.x+=mount.wallOffset;
  group.rotation.y=THREE.MathUtils.degToRad(mount.toe);
  group.updateMatrixWorld(true);
  for(const blocker of blockers.filter(({mesh})=>speakers.includes(mesh)))blocker.bounds.setFromObject(blocker.mesh);
}

const hinges = model.doors.map(def => {
  const hinge = new THREE.Group();
  hinge.position.copy(def.axis==='x'?plan(def.a,def.side):plan(def.side,def.a));
  const closed=(def.axis==='x'?0:Math.PI/2)+(def.rightHinge?Math.PI:0);
  const swing=def.rightHinge?-Math.PI*.52:Math.PI*.52;
  hinge.rotation.y=closed;
  apartment.add(hinge);
  for(const part of parts.filter(p=>p.name===def.name||p.name.startsWith(def.name+'__'))) hinge.add(part);
  const leaf=hinge.children.find(p=>p.name===def.name);
  return {hinge,closed,swing,leaf,open:true};
});
const fullWall = parts.filter(mesh => mesh.name.startsWith('variant2_'));
const galleyId = 'builtin_kitchen_galley';
const fullWallOffsets=new Map([
  ['builtin_dining_table',plan(0,.80)],
  ['builtin_dining_chairs',plan(0,.80)]
]);
const movablePieces=[...fullWallOffsets].flatMap(([id,offset])=>
  plannedGroups.get(id).map(mesh=>({mesh,offset,home:mesh.position.clone(),
    collider:blockers.find(entry=>entry.mesh===mesh)})));
let furnitureShifted=false;
let walk=false;
const versionKey='eotvos47_room_versions_v1';
let roomVersions={};
try { roomVersions=JSON.parse(localStorage.getItem(versionKey))||{}; } catch {}
// Keep stored identifiers stable even though the displayed order changed.
const versionOptions={
  kitchen:[['v2','Version 1 · Full wall + island'],['v1','Version 2 · Short galley + island']]
};
const fullWallSelected=()=>roomVersions.kitchen!=='v1';
const currentPlan=[['v1','Current plan']];
const floorRooms={
  master:'master',study:'work',bath:'bathroom',hall:'hall',entry:'hall',coat:'hall',
  wc:'hall',pantry:'hall',lounge:'living',dining:'living',kitchen:'kitchen',
  balcony:'balcony',balcony_tip:'balcony'
};
const floorZones=parts.flatMap(part=>{
  const room=floorRooms[part.name.slice(6)];
  return part.name.startsWith('floor_')&&room?[{room,bounds:new THREE.Box3().setFromObject(part)}]:[];
});
const roomChooser=$('room');
const versionField=$('room-version-field');
const versionLabel=$('room-version-label');
const versionChooser=$('room-version');
let shownVersionRoom;
let walkRoom;
function updateRoomVersions(){
  if(walk){
    const {x,z}=camera.position;
    const zone=floorZones.find(({bounds})=>x>=bounds.min.x&&x<=bounds.max.x&&z>=bounds.min.z&&z<=bounds.max.z);
    if(zone)walkRoom=zone.room;
  }
  const room=walk?walkRoom:roomChooser.value;
  const show=$('layout').value!=='existing'&&room&&room!=='all';
  versionField.hidden=!show;
  if(!show||room===shownVersionRoom)return;
  shownVersionRoom=room;
  const name=[...roomChooser.options].find(option=>option.value===room).textContent;
  versionLabel.textContent=`${name} version`;
  const options=versionOptions[room]||currentPlan;
  versionChooser.replaceChildren(...options.map(([value,label])=>new Option(label,value)));
  versionChooser.value=options.some(([value])=>value===roomVersions[room])?roomVersions[room]:options[0][0];
  versionChooser.disabled=options.length===1;
}
versionChooser.onchange=()=>{
  roomVersions[shownVersionRoom]=versionChooser.value;
  localStorage.setItem(versionKey,JSON.stringify(roomVersions));
  refreshScene();
  if(!walk&&shownVersionRoom==='kitchen')focus();
};
const offPlanItems=new Set(['builtin_space_chairs']);
const shortGalleyOnly = new Set(['builtin_kitchen_galley']);
const pins = items.map(item=>{
  const button=document.createElement('button');
  button.className='pin';
  button.title=item.name;
  button.setAttribute('aria-label',item.name);
  button.onclick=()=>catalog.open(item.id);
  $('dots').append(button);
  return {button,item};
});

function refreshScene(){
  invalidateScene();
  renderer.shadowMap.needsUpdate=true;
  const existing=$('layout').value==='existing';
  const v2=fullWallSelected();
  for(const mesh of parts){
    const name=mesh.name;
    mesh.visible = !(
      (name.startsWith('existing_')&&!existing)||
      ((name.startsWith('item_')||name.startsWith('planned_'))&&existing)||
      (name.startsWith('variant2_')&&(existing||!v2))||
      (name.startsWith('context_')&&!$('context').checked)||
      (name.startsWith('ceiling_')&&!walk)||
      (name.startsWith('bath_original_tiles')&&!existing)
    );
  }
  for(const id of shortGalleyOnly) for(const mesh of plannedGroups.get(id)||[]) mesh.visible=!existing&&!v2;
  for(const id of offPlanItems) for(const mesh of plannedGroups.get(id)||[]) mesh.visible=false;
  const shift=v2&&!existing;
  if(shift!==furnitureShifted){
    for(const {mesh,offset,home,collider} of movablePieces){
      mesh.position.copy(home);
      if(shift)mesh.position.add(offset);
      mesh.updateMatrixWorld(true);
      if(collider)collider.bounds.setFromObject(mesh);
    }
    furnitureShifted=shift;
  }
  for(const {hinge,closed,swing,open} of hinges) hinge.rotation.y=closed+(open?swing:0);
  apartment.updateMatrixWorld(true);
  for(const lamp of lamps) lamp.visible=$('lights').checked;
  lightDiffuser.emissiveIntensity=$('lights').checked?1.55:0;
  pendantBulb.emissiveIntensity=$('lights').checked?2:0;
  for(const lamp of [...pendantLamps,...bedsideLamps])lamp.visible=!existing&&$('lights').checked;
  updateRoomVersions();
}
for(const id of ['layout','context','doors','lights','pins']) $(id).onchange=()=>{
  if(id==='doors') for(const door of hinges) door.open=$('doors').checked;
  refreshScene();
  if(id==='lights')daylight();
};

const wholeFlatOffset=new THREE.Vector3(-8.7,18.7,-12.6);
const kitchenPlanTarget=plan(11.13,1.99,.65);
const fullWallPlanTarget=plan(9.98,1.38,.79);
const kitchenPlanOffset=new THREE.Vector3(-1.35,4.6,-4.7);
const spots={
  all:[6.25,4,0],living:[9.6,4.6,0],kitchen:[11.28,1.27,0],master:[2,5.75,0],
  work:[5.85,4.90,0],bathroom:[1.65,3.44,0],hall:[5.6,2.35,0],balcony:[9.4,7.23,0]
};
let yaw=0,pitch=0;
function focus(){
  invalidateScene();
  const room=$('room').value;
  const target=plan(...spots[room]);
  if(walk){
    camera.position.copy(target);
    camera.position.y=1.58;
    if($('room').value==='all') camera.position.copy(plan(5.73,2.36,1.58));
    const facing={living:[10.8,4.36,1.2],kitchen:[12.32,1.24,1.15],master:[1.15,5.75,1.08],
      work:[4.77,6.83,.96],bathroom:[.52,3.8,1.32],hall:[4.38,2.1,1.32],balcony:[9.3,6.45,1.3],all:[6.75,3.42,1.31]};
    camera.lookAt(plan(...facing[$('room').value]));
    const direction=new THREE.Euler().setFromQuaternion(camera.quaternion,'YXZ');
    yaw=direction.y;pitch=direction.x;
    camera.rotation.set(pitch,yaw,0,'YXZ');
    walkRoom=undefined;
    updateRoomVersions();
    return;
  }
  const damping=controls.enableDamping;
  controls.enableDamping=false;
  controls.update();
  controls.target.copy(room==='kitchen'?(fullWallSelected()&&$('layout').value!=='existing'?fullWallPlanTarget:kitchenPlanTarget):target);
  const offset=room==='all'?wholeFlatOffset:room==='kitchen'?kitchenPlanOffset:new THREE.Vector3(1.7,5.9,3.7);
  camera.position.copy(controls.target).add(offset);
  controls.update();
  controls.enableDamping=damping;
  updateRoomVersions();
}
function chooseMode(isWalk){
  walk=isWalk;
  camera.fov=walk?67:42;
  camera.zoom=walk?1:Math.min(1,camera.aspect/.91);
  camera.updateProjectionMatrix();
  controls.enabled=!walk;
  $('orbit').setAttribute('aria-pressed',String(!walk));
  $('walk').setAttribute('aria-pressed',String(walk));
  $('touch').hidden=!walk||!matchMedia('(pointer:coarse)').matches;
  $('hint').textContent=walk?'WASD / arrows to move · drag to look · two-finger scroll to zoom · O operates the nearest door':'Drag to orbit · scroll to zoom · select a dot for details';
  refreshScene();
  focus();
}
$('walk').onclick=()=>chooseMode(true);
$('orbit').onclick=()=>chooseMode(false);
$('reset').onclick=()=>{
  if(walk){
    camera.zoom=1;
    camera.updateProjectionMatrix();
  }
  focus();
};
$('room').onchange=focus;

const keys=new Set();
const walkPointers=new Map();
const walkCanvas=renderer.domElement;
function zoomWalk(delta){
  const next=THREE.MathUtils.clamp(camera.zoom*Math.exp(-delta*.0025),.80,2.4);
  if(next===camera.zoom)return;
  camera.zoom=next;
  camera.updateProjectionMatrix();
  invalidateScene();
}
walkCanvas.addEventListener('wheel',event=>{
  if(!walk||!event.deltaY)return;
  event.preventDefault();
  const unit=event.deltaMode===1?16:event.deltaMode===2?walkCanvas.clientHeight:1;
  zoomWalk(event.deltaY*unit);
},{passive:false});
walkCanvas.addEventListener('pointerdown',event=>{
  if(!walk)return;
  walkPointers.set(event.pointerId,{x:event.clientX,y:event.clientY,type:event.pointerType});
  walkCanvas.setPointerCapture(event.pointerId);
});
walkCanvas.addEventListener('pointermove',event=>{
  const previous=walkPointers.get(event.pointerId);
  if(!walk||!previous)return;
  const dx=event.clientX-previous.x,dy=event.clientY-previous.y;
  previous.x=event.clientX;
  previous.y=event.clientY;
  if(walkPointers.size===2&&[...walkPointers.values()].every(pointer=>pointer.type==='touch')){
    zoomWalk(dy/2);
    return;
  }
  if(walkPointers.size!==1)return;
  yaw-=dx*.004;
  pitch=THREE.MathUtils.clamp(pitch-dy*.004,-1.47,1.47);
  camera.rotation.set(pitch,yaw,0,'YXZ');
  invalidateScene();
});
for(const event of ['pointerup','pointercancel','lostpointercapture']){
  walkCanvas.addEventListener(event,event=>walkPointers.delete(event.pointerId));
}
addEventListener('keydown',event=>{
  if(!walk||document.querySelector('dialog[open]')||event.target.matches('input,select,textarea,[contenteditable=true]')) return;
  if(event.key.toLowerCase()==='o'){
    const nearest=hinges.map(door=>({door,distance:Math.hypot(
      door.hinge.position.x-camera.position.x,door.hinge.position.z-camera.position.z)}))
      .sort((a,b)=>a.distance-b.distance)[0];
    if(nearest?.distance<2.1){nearest.door.open=!nearest.door.open;refreshScene();}
  }
  if(/^Arrow/.test(event.key)||/^[wasd]$/i.test(event.key)){
    event.preventDefault();
    keys.add(event.key.toLowerCase());
    requestFrame();
  }
});
addEventListener('keyup',event=>keys.delete(event.key.toLowerCase()));
addEventListener('blur',()=>keys.clear());
for(const button of $('touch').querySelectorAll('button')){
  const key=button.dataset.key.toLowerCase();
  button.onpointerdown=event=>{button.setPointerCapture(event.pointerId);keys.add(key);requestFrame()};
  button.onlostpointercapture=()=>keys.delete(key);
}
const tempBox=new THREE.Box3();
function blocked(x,z){
  if(x<-.01||x>12.50||z>.01||z< -8.13||x<6.56&&z < -7.34||x<2.96&&z> -2.52) return true;
  const hits=b=>x>b.min.x-.13&&x<b.max.x+.13&&z>b.min.z-.13&&z<b.max.z+.13;
  return blockers.some(({mesh,bounds})=>mesh.visible&&hits(bounds))||
    hinges.some(({leaf,open})=>!open&&leaf&&hits(tempBox.setFromObject(leaf)));
}
function move(dt){
  const axis=(positive,negative)=>Number(positive.some(k=>keys.has(k)))-Number(negative.some(k=>keys.has(k)));
  const forward=axis(['w','arrowup'],['s','arrowdown']);
  const side=axis(['d','arrowright'],['a','arrowleft']);
  if(!forward&&!side)return;
  const scale=1.9*dt/Math.hypot(forward,side);
  const dx=(side*Math.cos(yaw)-forward*Math.sin(yaw))*scale;
  const dz=(-side*Math.sin(yaw)-forward*Math.cos(yaw))*scale;
  const {x,z}=camera.position;
  if(!blocked(x+dx,z))camera.position.x+=dx;
  if(!blocked(camera.position.x,z+dz))camera.position.z+=dz;
  if(camera.position.x!==x||camera.position.z!==z){
    updateRoomVersions();
    invalidateScene();
  }
}

const timeControl=$('time');
const startOfDay=Number(timeControl.min);
const endOfDay=Number(timeControl.max);
let playing=false;
let playbackStarted=false;
let clock=Number(timeControl.value);
const clockText=t=>{const m=Math.round(t*60);return `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`};
function daylight(){
  invalidateScene();
  renderer.shadowMap.needsUpdate=true;
  const {month,day,tzOffset}=MIDSUMMER;
  const {altitudeDeg:altitude,azimuthDeg:azimuth,sunriseHour:sunrise,sunsetHour:sunset,tzLabel}=
    computeSolarPosition(month,day,clock,tzOffset);
  const direction=sunDirectionVector(altitude,azimuth,FACADE_AZIMUTH);
  sun.position.copy(sun.target.position).addScaledVector(direction,23);
  const direct=THREE.MathUtils.smoothstep(altitude,0,6);
  const sky=THREE.MathUtils.smoothstep(altitude,-7,8);
  sun.intensity=direct*(1.24+Math.max(0,direction.y)*2.35);
  sun.color.set(altitude<10?'#ffd3a0':altitude<26?'#ffebd4':'#fff2e1');
  scene.environmentIntensity=THREE.MathUtils.lerp($('lights').checked?.19:.035,.72,sky);
  bounce.intensity=THREE.MathUtils.lerp(.025,.68+Math.max(0,direction.y)*.45,sky);
  fill.intensity=THREE.MathUtils.lerp(.32,2.05+Math.max(0,direction.y)*.82,sky);
  scene.background.copy(nightSky).lerp(daySky,sky);
  timeControl.value=clock;
  $('clock').textContent=`${clockText(clock)} ${tzLabel}`;
  $('compass').style.setProperty('--azimuth', `${azimuth}deg`);
  $('sun').textContent=`${Math.round(azimuth)}° ${compassLabel(azimuth)} · ${altitude.toFixed(1)}° elevation · ↑ ${clockText(sunrise)} ↓ ${clockText(sunset)}`;
}
const nightSky=new THREE.Color('#647081');
const daySky=new THREE.Color('#dfe5da');
timeControl.oninput=()=>{
  playbackStarted=true;
  clock=Number(timeControl.value);
  daylight();
};
$('play').onclick=()=>{
  playing=!playing;
  if(playing&&!playbackStarted){
    playbackStarted=true;
    clock=startOfDay;
    daylight();
  }
  $('play').textContent=playing?'Pause':'Play day';
  $('play').setAttribute('aria-pressed',String(playing));
  requestFrame();
};

let preview=null;
let studioRenderer=null;
let studioEnvironment=null;
function closePreview(){
  if(!preview)return;
  preview.controls.dispose();
  preview.key.shadow.dispose();
  preview.ground.geometry.dispose();
  preview.ground.material.dispose();
  preview.renderer.domElement.remove();
  preview=null;
}
function inspect(item){
  closePreview();
  const kind=model.items[item.id]?.kind;
  const pendant=kind==='pendant';
  const alternate=item.id===galleyId&&fullWallSelected();
  const objects=alternate?fullWall:plannedGroups.get(item.id);
  $('preview').hidden=!objects?.length;
  $('preview').nextElementSibling.hidden=!objects?.length;
  if(!objects?.length)return;
  if(!studioRenderer){
    studioRenderer=createRenderer();
    studioRenderer.shadowMap.enabled=true;
    studioRenderer.shadowMap.autoUpdate=false;
    studioRenderer.shadowMap.type=THREE.PCFShadowMap;
    studioEnvironment=environment(studioRenderer,true);
  }
  const stage=new THREE.Scene();
  stage.background=new THREE.Color('#eae8e2');
  stage.environment=studioEnvironment.texture;
  stage.environmentIntensity=.87;
  const group=new THREE.Group();
  const instance=alternate?'variant2_':objects[0].name.match(/^item_\d+_\d+_/)[0];
  for(const object of objects.filter(o=>o.name.startsWith(instance))){
    if(pendant && /_(cord|canopy)$/.test(object.name))continue;
    const clone=object.clone();clone.visible=true;group.add(clone);
  }
  const bounds=new THREE.Box3().setFromObject(group);
  const size=bounds.getSize(new THREE.Vector3());
  group.position.sub(bounds.getCenter(new THREE.Vector3()));
  const extent=Math.max(size.length(),.27);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(extent*50,extent*50),
    new THREE.MeshStandardMaterial({color:'#dedbd2',roughness:.92}));
  ground.rotation.x=-Math.PI/2;
  ground.position.y=-size.y/2-.002;
  ground.receiveShadow=true;
  ground.visible=!pendant;
  const front=model.items[item.id]?.front || [1,1];
  const direction=new THREE.Vector3(front[0],0,front[1]).normalize();
  const side=new THREE.Vector3(-direction.z,0,direction.x);
  const key=new THREE.DirectionalLight('#fff4e6',2.45);
  key.position.copy(direction).multiplyScalar(3).addScaledVector(side,-2).multiplyScalar(extent);
  key.position.y=extent*3.1;
  key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);
  key.shadow.radius=4;
  key.shadow.normalBias=.0025;
  key.shadow.bias=-.00015;
  Object.assign(key.shadow.camera,{left:-extent*1.25,right:extent*1.25,
    top:extent*1.25,bottom:-extent*1.25,near:.01,far:extent*8});
  stage.add(group,ground,key,key.target);

  const host=$('preview');
  const view=new THREE.PerspectiveCamera(36,host.clientWidth/Math.max(host.clientHeight,1),.01,extent*70);
  const fit=Math.max(1,1.35/Math.max(.5,view.aspect));
  view.position.copy(direction).addScaledVector(side,.29);
  view.position.y=pendant?-.22:kind==='rug'?1.14:.36;
  view.position.multiplyScalar(extent*1.16*fit);
  host.append(studioRenderer.domElement);
  const orbit=new OrbitControls(view,studioRenderer.domElement);
  orbit.enableDamping=true;
  orbit.minDistance=extent*.46;
  orbit.maxDistance=extent*5;
  orbit.maxPolarAngle=Math.PI*(pendant?.85:.495);
  orbit.update();
  preview={stage,view,renderer:studioRenderer,controls:orbit,key,ground,dirty:true};
  orbit.addEventListener('change',()=>{if(preview){preview.dirty=true;requestFrame()}});
  studioRenderer.shadowMap.needsUpdate=true;
  requestFrame();
}
const catalog=wireCatalog(items,inspect,item=>item.id===galleyId&&fullWallSelected()?{
  ...item,name:'Full-Wall Kitchen with Integrated Fridge',
  dimensions:'504 cm wall run · 384 × 62 cm worktop · 268 cm tall units',
  notes:'Wall-to-wall run with an integrated fridge and tall pantry at the right end. Brushed stainless worktop with integral sink, gas cooktop, and built-under oven. Open walnut shelf above the prep area.'
}:item);
for(const button of document.querySelectorAll('[data-dialog]'))button.onclick=()=>$(button.dataset.dialog).showModal();
for(const button of document.querySelectorAll('[data-close]'))button.onclick=()=>button.closest('dialog').close();
$('item').addEventListener('close',()=>{if(!$('item').open)closePreview()});
const ray=new THREE.Raycaster();
const projected=new THREE.Vector3();
const pinDirection=new THREE.Vector3();
const wallSection= /_(pier\d+|head\d+|sill\d+|end|jamb_[ab]\d+|header\d+)$/;
const pinOccluders=parts.filter(mesh=>mesh.isMesh&&!mesh.material.transparent&&(
  wallSection.test(mesh.name)||/^(door_|ceiling_|terrace_parapet|study_niche$|bath_shaft$)/.test(mesh.name)
));
function pinIsOccluded(anchor,occluders){
  pinDirection.subVectors(anchor,camera.position);
  ray.far=pinDirection.length()-.008;
  ray.set(camera.position,pinDirection.normalize());
  return ray.intersectObjects(occluders,false).length>0;
}
function updatePins(width,height){
  const visibleOccluders=pinOccluders.filter(mesh=>mesh.visible);
  for(const {button,item} of pins){
    if(!$('pins').checked||$('layout').value==='existing'||offPlanItems.has(item.id)||fullWallSelected()&&shortGalleyOnly.has(item.id)&&item.id!==galleyId){
      button.hidden=true;continue;
    }
    const alternate=item.id===galleyId&&fullWallSelected();
    const anchor=alternate?plan(10.47,.69,1.04):plan(...model.items[item.id].anchor);
    if(furnitureShifted&&fullWallOffsets.has(item.id))anchor.add(fullWallOffsets.get(item.id));
    projected.copy(anchor).project(camera);
    const x=(projected.x+1)*width/2,y=(1-projected.y)*height/2;
    const withinView=projected.z>=-1&&projected.z<=1&&x>10&&x<width-10&&y>65&&y<height-27;
    const visible=withinView&&!pinIsOccluded(anchor,visibleOccluders);
    button.hidden=!visible;
    if(visible){button.style.left=`${x}px`;button.style.top=`${y}px`;}
  }
}
function resize(render,cam,host){
  const {clientWidth:w,clientHeight:h}=host;
  const canvas=render.domElement;
  const ratio=render.getPixelRatio();
  if(w&&h&&(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio))){
    render.setSize(w,h,false);cam.aspect=w/h;
    if(render===renderer){composer.setSize(w,h);if(!walk)cam.zoom=Math.min(1,cam.aspect/.91);}
    cam.updateProjectionMatrix();
    return true;
  }
  return false;
}
let previous=performance.now();
function frame(now){
  frameRequest=null;
  const dt=Math.min(.05,(now-previous)/1000);previous=now;
  if(playing){
    const lastMinute=Math.round(clock*60);
    clock+=dt*.4;if(clock>endOfDay)clock=startOfDay;
    if(Math.round(clock*60)!==lastMinute)daylight();
  }
  if(walk)move(dt);else controls.update();
  if(resize(renderer,camera,$('view')))invalidateScene();
  if(sceneDirty){
    sceneDirty=false;
    composer.render();
    updatePins($('view').clientWidth,$('view').clientHeight);
  }
  if(preview&&$('item').open){
    const resized=resize(preview.renderer,preview.view,$('preview'));
    preview.controls.update();
    if(resized||preview.dirty){
      preview.dirty=false;
      preview.renderer.render(preview.stage,preview.view);
    }
  }
  if(playing||walk&&keys.size)requestFrame();
}
const viewSizeObserver=new ResizeObserver(requestFrame);
viewSizeObserver.observe($('view'));
viewSizeObserver.observe($('preview'));
refreshScene();focus();daylight();
$('status').hidden=true;
requestFrame();
