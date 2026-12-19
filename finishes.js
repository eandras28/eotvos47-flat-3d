import * as THREE from 'three';

const tileSize=1024;
const plankCell=32;
const grainPeriod=2.368;
const materials=new Map();

function randomFrom(seed){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}
function canvas(size=tileSize){
  const image=document.createElement('canvas');
  image.width=image.height=size;
  return image.getContext('2d');
}
function texture(ctx,detail,color=false){
  const result=new THREE.CanvasTexture(ctx.canvas);
  result.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;
  result.wrapS=result.wrapT=THREE.RepeatWrapping;
  result.anisotropy=detail;
  return result;
}
function plank(ctx,x,y,width,depth,rotate,seed){
  const random=randomFrom(seed);
  ctx.save();
  ctx.translate(x,y);
  if(rotate){ctx.translate(depth,0);ctx.rotate(Math.PI/2);}
  ctx.beginPath();ctx.rect(.55,.55,width-1.1,depth-1.1);ctx.clip();
  const light=42+random()*11;
  const tone=29+random()*5;
  const gradient=ctx.createLinearGradient(0,0,width,depth);
  gradient.addColorStop(0,`hsl(${tone},39%,${light-2}%)`);
  gradient.addColorStop(.52,`hsl(${tone+2},44%,${light+2}%)`);
  gradient.addColorStop(1,`hsl(${tone},39%,${light-1}%)`);
  ctx.fillStyle=gradient;ctx.fillRect(0,0,width,depth);
  for(let i=0;i<42;i++){
    const y0=random()*depth;
    const spread=(random()-.5)*5;
    const x0=random()*width*.34-width*.25;
    ctx.strokeStyle=random()<.57?`rgba(62,34,13,${.035+random()*.16})`:`rgba(246,219,169,${.045+random()*.16})`;
    ctx.lineWidth=.25+random()*.8;
    ctx.beginPath();ctx.moveTo(x0,y0);
    ctx.bezierCurveTo(width*.24,y0+spread,width*.69,y0-spread,width*(.52+random()*.56),y0+spread*.42);
    ctx.stroke();
  }
  ctx.restore();
}
function parquet(detail){
  const ctx=canvas(), height=canvas();
  ctx.fillStyle='#755132';ctx.fillRect(0,0,tileSize,tileSize);
  height.fillStyle='#555';height.fillRect(0,0,tileSize,tileSize);
  for(let i=-4;i<32;i++) for(let j=-4;j<32;j++){
    const sum=((i+j)%8+8)%8;
    if(sum!==0&&sum!==4)continue;
    const rotate=sum===4;
    const x=i*plankCell,y=j*plankCell;
    const seed=(((i+32)%32)*37+((j+32)%32)*757+17)*1337;
    plank(ctx,x,y,128,32,rotate,seed);
    height.fillStyle='#bbb';
    height.fillRect(x+.55,y+.55,(rotate?32:128)-1.10,(rotate?128:32)-1.10);
  }
  return new THREE.MeshStandardMaterial({map:texture(ctx,detail,true),
    bumpMap:texture(height,detail),bumpScale:.00125,roughness:.43});
}
function tile(kind,detail){
  const ctx=canvas(512), height=canvas(512);
  const dark=kind==='slate';
  const random=randomFrom(dark?792:997);
  ctx.fillStyle=dark?'#42413d':'#a19f90';ctx.fillRect(0,0,512,512);
  height.fillStyle='#555';height.fillRect(0,0,512,512);
  for(let row=0;row<4;row++)for(let col=0;col<4;col++){
    const x=col*128,y=row*128,l=(dark?31:70)+random()*5;
    ctx.save();ctx.beginPath();ctx.rect(x+1.6,y+1.6,124.8,124.8);ctx.clip();
    ctx.fillStyle=`hsl(${dark?39:45},${dark?6:14}%,${l}%)`;ctx.fillRect(x,y,128,128);
    for(let i=0;i<90;i++){
      ctx.strokeStyle=random()<.65?'#4c463a13':'#efebe223';
      ctx.lineWidth=.4+random()*1.25;
      const x0=x+random()*138-15,y0=y+random()*138-15;
      ctx.beginPath();ctx.moveTo(x0,y0);
      ctx.quadraticCurveTo(x0+12,y0+8,x0+23+random()*17,y0+36);ctx.stroke();
    }
    ctx.restore();
    height.fillStyle='#b9b9b9';height.fillRect(x+1.6,y+1.6,124.8,124.8);
  }
  return new THREE.MeshStandardMaterial({map:texture(ctx,detail,true),
    bumpMap:texture(height,detail),bumpScale:.0015,roughness:dark?.67:.47});
}
const surfaceSettings={
  brushed_stainless:{kind:'steel',period:.24,bump:.00013,roughness:.34},
  plaster:{kind:'plaster',period:.46,bump:.00135,roughness:.90},
  cream:{kind:'paint',period:.42,bump:.00032,roughness:.58},
  oak:{kind:'wood',period:1.04,bump:.00072,roughness:.48},
  walnut:{kind:'wood',period:1.04,bump:.00072,roughness:.43},
  linen:{kind:'fabric',period:.23,bump:.00081,roughness:.9,sheen:.28},
  velvet:{kind:'velvet',period:.24,bump:.00045,roughness:.82,sheen:.76},
  velvet_trim:{kind:'velvet',period:.24,bump:.00037,roughness:.85,sheen:.61},
  rug_binding:{kind:'fabric',period:.18,bump:.00064,roughness:.92},
  officefabric:{kind:'fabric',period:.17,bump:.00071,roughness:.88},
  saddle_leather:{kind:'leather',period:.18,bump:.00052,roughness:.43},
  espresso:{kind:'cord',period:.20,bump:.00120,roughness:.86,sheen:.42},
  cognac:{kind:'fabric',period:.24,bump:.00105,roughness:.84,sheen:.29},
  rust:{kind:'fabric',period:.22,bump:.0014,roughness:.89},
  carpet:{kind:'fabric',period:.30,bump:.0018,roughness:.97},
  stone:{kind:'stone',period:.52,bump:.0011,roughness:.57},
  tile:{kind:'stone',period:.56,bump:.00055,roughness:.49},
  slate:{kind:'stone',period:.48,bump:.00055,roughness:.51},
};
function surfacePattern(kind,detail){
  const albedo=canvas(256), bump=canvas(256);
  const a=albedo.createImageData(256,256), b=bump.createImageData(256,256);
  const random=randomFrom(kind.length*7913);
  const tau=Math.PI*2;
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    let relief=0,roughColor=0;
    const noise=random()-.5;
    if(kind==='wood'){
      const grain=x+1.65*Math.sin(y*tau/256)+1.85*Math.sin(y*tau/128+x*tau/256);
      const fine=Math.sin(grain*tau/3.2);
      const broad=.65*Math.sin(grain*tau/37)+.23*Math.cos(grain*tau/16)+.23*Math.sin((grain+y*.07)*tau/9);
      relief=fine*9+broad*9+noise*5;roughColor=broad*10+fine*4+noise*5;
    }else if(kind==='steel'){
      const brushing=Math.sin(y*tau/3.2)+.55*Math.cos(y*tau/10.2+x*tau/256);
      relief=brushing*8+noise*5;
      roughColor=brushing*4+noise*2;
    }else if(kind==='leather'){
      relief=noise*26+Math.sin(x*.71+y*.59)*4;
      roughColor=noise*5+Math.sin(x*.088+y*.061)*1.6;
    }else if(kind==='velvet'){
      const nap=2*Math.sin(x*tau/64+.92*Math.cos(y*tau/128))
        +2.6*Math.sin(y*tau/37+.52*Math.sin(x*tau/61));
      relief=noise*20+nap*.8;
      roughColor=nap*1.35+noise*5;
    }else if(kind==='fabric'||kind==='cord'){
      const weave=Math.cos(x*tau/4)*Math.cos(y*tau/4);
      const rib=kind==='cord'?Math.cos(x*tau/16):0;
      relief=weave*19+rib*32+noise*15;roughColor=weave*5+rib*12+noise*9;
    }else if(kind==='stone'){
      const vein=Math.sin((x+y)*tau/64+Math.sin(y*tau/256)*1.5);
      relief=noise*19+vein*6;roughColor=noise*11+vein*8;
    }else if(kind==='plaster'){
      const sweep=Math.sin((x*3+y*2)*tau/256+1.4*Math.cos(y*tau/256));
      const trowel=Math.sin((x*7-y*4)*tau/256+sweep*1.35);
      const stipple=Math.sin(x*tau/8+.8*Math.cos(y*tau/16))*Math.sin(y*tau/8);
      relief=sweep*9+trowel*15+stipple*11+noise*24;
      roughColor=0;
    }else{
      relief=noise*31;roughColor=noise*6;
    }
    const idx=(y*256+x)*4;
    for(let c=0;c<3;c++){a.data[idx+c]=235+roughColor;b.data[idx+c]=128+relief;}
    a.data[idx+3]=b.data[idx+3]=255;
  }
  albedo.putImageData(a,0,0);bump.putImageData(b,0,0);
  return {map:texture(albedo,detail,true),bumpMap:texture(bump,detail)};
}

function makeCrossStitch(dimensions,detail) {
  const color=canvas(1024);
  const relief=canvas(1024);
  const width=1024, depth=Math.round(width*dimensions[1]/dimensions[0]);
  color.canvas.height=relief.canvas.height=depth;
  const pixels=color.createImageData(width,depth);
  const reliefPixels=relief.createImageData(width,depth);
  const rand=randomFrom(70319);
  for(let y=0;y<depth;y++)for(let x=0;x<width;x++){
    const nap=Math.sin(x*.025+2*Math.sin(y*.019))*.8+Math.sin(y*.042+x*.009)*.54
      +Math.cos(x*.076-y*.063)*.32;
    const fleck=(rand()-.5)*18;
    const shade=nap*6+fleck;
    const i=4*(y*width+x);
    pixels.data[i]=156+shade;
    pixels.data[i+1]=81+shade*.61;
    pixels.data[i+2]=56+shade*.48;
    pixels.data[i+3]=255;
    const tuft=130+fleck*3+nap*6;
    reliefPixels.data[i]=reliefPixels.data[i+1]=reliefPixels.data[i+2]=tuft;
    reliefPixels.data[i+3]=255;
  }
  color.putImageData(pixels,0,0);
  relief.putImageData(reliefPixels,0,0);
  const columns=13, rows=10;
  const stepX=width/columns,stepY=depth/rows;
  color.strokeStyle='#6c382d40';
  color.lineWidth=1;
  for(let col=0;col<columns;col++){
    const x=(col+.5)*stepX;
    color.beginPath();color.moveTo(x,stepY*.5);color.lineTo(x,depth-stepY*.5);color.stroke();
  }
  for(let row=0;row<rows;row++){
    const y=(row+.5)*stepY;
    color.beginPath();color.moveTo(stepX*.5,y);color.lineTo(width-stepX*.5,y);color.stroke();
  }
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const x=(col+.5)*stepX+(rand()-.5)*1.6;
    const y=(row+.5)*stepY+(rand()-.5)*1.6;
    const length=8.3+rand()*2;
    const slope=(rand()-.5)*2;
    for(const [ctx,stroke,line] of [[color,'#e8cba3',2.45],[relief,'#d7d7d7',2.65]]){
      ctx.strokeStyle=stroke;ctx.lineWidth=line;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(x-length,y+slope);ctx.lineTo(x+length,y-slope);
      ctx.moveTo(x+slope,y-length);ctx.lineTo(x-slope,y+length);ctx.stroke();
    }
  }
  const map=texture(color,detail,true), bumpMap=texture(relief,detail);
  map.wrapS=map.wrapT=bumpMap.wrapS=bumpMap.wrapT=THREE.ClampToEdgeWrapping;
  return new THREE.MeshPhysicalMaterial({
    map,bumpMap,bumpScale:.00125,roughness:.96,sheen:.31,
    sheenColor:new THREE.Color('#a36649'),sheenRoughness:.9,specularIntensity:.17
  });
}
export function assignRug(mesh,dimensions,anisotropy){
  const key='cross-stitch-rug';
  if(!materials.has(key))materials.set(key,makeCrossStitch(dimensions,anisotropy));
  const bounds=new THREE.Box3().setFromObject(mesh);
  const geometry=mesh.geometry.clone();
  const pos=geometry.attributes.position;
  const world=new THREE.Vector3();
  const uv=new Float32Array(pos.count*2);
  for(let i=0;i<pos.count;i++){
    world.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
    uv[2*i]=(world.x-bounds.min.x)/(bounds.max.x-bounds.min.x);
    uv[2*i+1]=(world.z-bounds.min.z)/(bounds.max.z-bounds.min.z);
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  mesh.geometry=geometry;
  mesh.material=materials.get(key);
}

function glazedTile(detail,green){
  const color=canvas(512), depth=canvas(512), gloss=canvas(512);
  const a=color.createImageData(512,512), b=depth.createImageData(512,512);
  const r=gloss.createImageData(512,512);
  const random=randomFrom(18721);
  const shades=Array.from({length:16},()=>random()*10-5);
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const u=x%128, v=y%128;
    const edge=Math.min(u,v,127-u,127-v);
    const tile=shades[Math.floor(y/128)*4+Math.floor(x/128)];
    const wave=Math.sin(u*.083+v*.045)+.52*Math.sin(v*.116-u*.091);
    const i=4*(y*512+x);
    // Warm recessed grout and a slightly uneven fired glaze.
    const blend=Math.min(1,Math.max(0,(edge-.8)/2.0));
    const rgb=green?[28+tile*.8+wave*2.2,68+tile+wave*2.8,46+tile*.75+wave*1.8]:[95+tile+wave*2.9,31+tile*.38+wave*1.6,29+tile*.32+wave*1.2];
    for(let c=0;c<3;c++){
      a.data[i+c]=(green?[164,170,151]:[145,102,88])[c]*(1-blend)+rgb[c]*blend;
      b.data[i+c]=72+blend*(82+wave*3+Math.min(17,edge*2.5));
      r.data[i+c]=204-148*blend+wave*3*blend;
    }
    a.data[i+3]=b.data[i+3]=r.data[i+3]=255;
  }
  color.putImageData(a,0,0);
  depth.putImageData(b,0,0);
  gloss.putImageData(r,0,0);
  return new THREE.MeshPhysicalMaterial({
    map:texture(color,detail,true),bumpMap:texture(depth,detail),roughnessMap:texture(gloss,detail),
    roughness:1,bumpScale:.00125,clearcoat:.32,clearcoatRoughness:.19,
    clearcoatRoughnessMap:texture(gloss,detail),specularIntensity:.90
  });
}

export function assignFinish(mesh,finish,floor,anisotropy){
  const green=finish==='bath_green_tile'||finish==='bath_mosaic';
  const glazed=green||finish==='oxblood_tile';
  if(!floor&&!glazed&&!surfaceSettings[finish]) return;
  const key=floor?`floor:${floor}`:finish;
  let material=materials.get(key);
  if(!material){
    if(floor) material=floor==='parquet'?parquet(anisotropy):tile(floor,anisotropy);
    else if(glazed)material=glazedTile(anisotropy,green);
    else {
      const {kind,bump,roughness,sheen}=surfaceSettings[finish];
      const parameters={...surfacePattern(kind,anisotropy), color:mesh.material.color,roughness,bumpScale:bump};
      material=kind==='steel'?new THREE.MeshPhysicalMaterial({
        ...parameters,metalness:.78,anisotropy:.38,anisotropyRotation:Math.PI/2
      }):sheen?new THREE.MeshPhysicalMaterial({
        ...parameters,sheen,sheenColor:mesh.material.color.clone().lerp(new THREE.Color('#a59b85'),.40),
        sheenRoughness:.76,specularIntensity:.36
      }):new THREE.MeshStandardMaterial(parameters);
    }
    materials.set(key,material);
  }
  const period=finish==='bath_mosaic'?.20:glazed?.40:floor==='parquet'?grainPeriod:floor?1.20:surfaceSettings[finish].period;
  const origin=glazed?new THREE.Box3().setFromObject(mesh).min:new THREE.Vector3();
  const geometry=mesh.geometry.clone();
  const pos=geometry.attributes.position;
  const normal=geometry.attributes.normal;
  const world=new THREE.Vector3();
  const orientation=new THREE.Vector3();
  const normalMatrix=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const uv=new Float32Array(pos.count*2);
  for(let i=0;i<pos.count;i++){
    world.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
    if(glazed)world.sub(origin);
    orientation.fromBufferAttribute(normal,i).applyNormalMatrix(normalMatrix);
    const horizontal=Math.abs(orientation.y)>.6;
    let u=Math.abs(orientation.x)>.6?-world.z:world.x;
    let v=horizontal?-world.z:world.y;
    if(floor==='parquet'&&horizontal){
      [u,v]=[(u+v)*Math.SQRT1_2,(v-u)*Math.SQRT1_2];
    }else if(horizontal&&!floor&&!glazed&&surfaceSettings[finish].kind==='wood'){
      [u,v]=[v,u];
    }
    uv[2*i]=u/period;uv[2*i+1]=v/(finish==='bath_green_tile'?.224:period);
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  mesh.geometry=geometry;
  mesh.material=material;
}
