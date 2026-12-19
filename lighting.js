import * as THREE from 'three';

/** Local studio panels supply prefiltered lighting for rough and glossy materials. */
export function environment(renderer, studio = false) {
  const lighting = new THREE.Scene();
  lighting.background = new THREE.Color(studio ? '#6d6c68' : '#687381');
  const quad = new THREE.PlaneGeometry(1,1);
  const panels = [
    {position:[-3,4,2], size:[4,3], color:'#fff3df', strength:studio?3.5:2.1},
    {position:[4,2,1], size:[2.8,4], color:'#e4eeff', strength:studio?2.45:1.55},
    {position:[0,3,-4], size:[5,2], color:'#fff9f3', strength:studio?3.15:1.35},
    {position:[0,-3,0], size:[12,12], color:'#928478', strength:.43}
  ];
  for (const {position,size,color,strength} of panels) {
    const material=new THREE.MeshBasicMaterial({color,toneMapped:false});
    material.color.multiplyScalar(strength);
    const panel=new THREE.Mesh(quad,material);
    panel.position.set(...position);
    panel.scale.set(...size,1);
    panel.lookAt(0,0,0);
    lighting.add(panel);
  }
  const generator=new THREE.PMREMGenerator(renderer);
  const target=generator.fromScene(lighting,.09,.1,18);
  generator.dispose();
  for(const panel of lighting.children)panel.material.dispose();
  quad.dispose();
  return target;
}
