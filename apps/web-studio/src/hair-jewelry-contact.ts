import * as THREE from 'three/webgpu';
import type { ContactProbe } from './jewelry-collision';
import type { HairCardBinding } from './hair-fibres';

/** Réaction locale des cartes et de leurs fibres, en mètres natifs de l'avatar. */
export const HAIR_JEWELRY_CONTACT_V1 = { model: 'hair-jewelry-contact-v1', displacement: .0027, recoil: .1, iterations: 16, clearance: .0003 } as const;
export const HAIR_JEWELRY_CONTACT = { ...HAIR_JEWELRY_CONTACT_V1, model: 'hair-jewelry-contact-v2' } as const;
interface State {
  mesh: THREE.Mesh; rest: Float32Array; normals: Float32Array; delta: Float32Array; normalDelta: Float32Array;
  pinned: Uint8Array; active: number[]; attenuation: Float32Array; owners: Uint16Array; force: Float32Array;
  source?: State; binding?: HairCardBinding;
}
interface Face { state: State; ids: number[]; box: THREE.Box3 }
interface Branch { box: THREE.Box3; faces?: Face[]; children?: Branch[] }
const tree = (faces: Face[]): Branch => {
  const box = new THREE.Box3(); faces.forEach(f => box.union(f.box));
  if (faces.length < 12) return { box, faces };
  const size = box.getSize(new THREE.Vector3()), axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
  faces.sort((a,b) => a.box.min[axis]+a.box.max[axis]-b.box.min[axis]-b.box.max[axis]);
  const half = Math.floor(faces.length / 2); return { box, children: [tree(faces.slice(0,half)),tree(faces.slice(half))] };
};

export class HairJewelryContact {
  private states = new Map<THREE.Mesh, State>();
  private groups: string[] = [];
  private springs = new Map<string, {position:number;velocity:number}>();
  private applied = false;
  /** Recul des ressorts dans la dernière ombre : leur course entière (0,3 mm) tient sous un texel de la carte d'opacité. */
  private shadowRecoil = new Map<string, number>();
  stats = { movedVertices: 0, maximumDisplacement: 0, before: 0, after: 0, energyBefore: 0, energyAfter: 0, solveMs: 0 };
  constructor(private coverage: (uv: THREE.Vector2) => number, private changed: () => void) {}
  private state(mesh: THREE.Mesh) {
    let state = this.states.get(mesh); if (state) return state;
    const g = mesh.geometry, p = g.getAttribute('position'), bends = g.morphAttributes.position ?? [];
    state = { mesh, rest: new Float32Array(p.array), normals: new Float32Array(g.getAttribute('normal').array),
      delta: new Float32Array(p.count*3), normalDelta: new Float32Array(p.count*3), active: [], attenuation: new Float32Array(p.count), owners:new Uint16Array(p.count),force:new Float32Array(p.count),
      pinned: Uint8Array.from({length:p.count},(_,i)=>Number(bends.every(b=>b.getX(i)===0&&b.getY(i)===0&&b.getZ(i)===0))) };
    this.states.set(mesh,state); return state;
  }
  /** Retour exact au repos avant tout recalcul : aucun cumul au fil des éditions. */
  restore() {
    if (!this.applied) return;
    for (const s of this.states.values()) {
      const p=s.mesh.geometry.getAttribute('position') as THREE.BufferAttribute,n=s.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
      for (const i of s.active) { p.setXYZ(i,s.rest[i*3]!,s.rest[i*3+1]!,s.rest[i*3+2]!);n.setXYZ(i,s.normals[i*3]!,s.normals[i*3+1]!,s.normals[i*3+2]!); }
      p.needsUpdate=true;n.needsUpdate=true;
    }
    this.applied=false; this.changed();
  }
  clear() {
    this.restore();this.states.clear();this.groups=[];this.springs.clear();
    this.stats={movedVertices:0,maximumDisplacement:0,before:0,after:0,energyBefore:0,energyAfter:0,solveMs:0};
  }
  solve(root: THREE.Object3D, cards: readonly THREE.Mesh[], fibres: readonly {mesh:THREE.Mesh;source:THREE.Mesh;data:{binding:HairCardBinding}}[], probes: readonly ContactProbe[], skinDistance?: (point:THREE.Vector3)=>number) {
    const started=performance.now();this.restore();
    if (!probes.length) { this.clear();return; }
    for(const s of this.states.values()){s.delta.fill(0);s.normalDelta.fill(0);s.attenuation.fill(0);s.force.fill(0);s.active=[];}
    this.groups=[...new Set(probes.map(probe=>probe.group??'all'))];
    for(const group of this.groups)if(!this.springs.has(group))this.springs.set(group,{position:0,velocity:0});
    for(const group of this.springs.keys())if(!this.groups.includes(group))this.springs.delete(group);
    const inverse=root.matrixWorld.clone().invert(), inverses=new Map<State,THREE.Matrix4>();
    const positions=new Map<State,Float64Array>(), originals=new Map<State,Float64Array>();
    const region=new THREE.Box3(),point=new THREE.Vector3(),box=new THREE.Box3(),sphere=new THREE.Sphere();
    for(const probe of probes)region.union(sphere.set(probe.centre,probe.radius+HAIR_JEWELRY_CONTACT.displacement).getBoundingBox(box));
    const faces:Face[]=[];
    for(const mesh of cards){
      const s=this.state(mesh), matrix=inverse.clone().multiply(mesh.matrixWorld),p=mesh.geometry.getAttribute('position'),index=mesh.geometry.index;
      inverses.set(s,matrix.clone().invert());
      const values=new Float64Array(p.count*3);
      for(let i=0;i<p.count;i++)point.fromArray(s.rest,i*3).applyMatrix4(matrix).toArray(values,i*3);
      positions.set(s,values);originals.set(s,values.slice());
      for(let i=0;i<(index?.count??p.count);i+=3){
        const ids=[0,1,2].map(j=>index?index.getX(i+j):i+j);box.makeEmpty();ids.forEach(id=>box.expandByPoint(point.fromArray(values,id*3)));
        box.expandByScalar(HAIR_JEWELRY_CONTACT.displacement);
        if(box.intersectsBox(region))faces.push({state:s,ids,box:box.clone()});
      }
    }
    const bvh=tree(faces), pairs:{face:Face;probe:ContactProbe}[]=[];
    for(const probe of probes){
      sphere.set(probe.centre,probe.radius+HAIR_JEWELRY_CONTACT.clearance);
      const visit=(node:Branch)=>{if(!node.box.intersectsSphere(sphere))return;if(node.children)node.children.forEach(visit);else for(const face of node.faces!)if(face.box.intersectsSphere(sphere))pairs.push({face,probe});};visit(bvh);
    }
    const triangle=new THREE.Triangle(),closest=new THREE.Vector3(),direction=new THREE.Vector3(),bary=new THREE.Vector3(),uv=new THREE.Vector2(),sampleUV=new THREE.Vector2(),delta=new THREE.Vector3(),origin=new THREE.Vector3();
    const contact=(face:Face,probe:ContactProbe)=>{
      const values=positions.get(face.state)!,a=face.ids[0]!,b=face.ids[1]!,c=face.ids[2]!;
      triangle.a.fromArray(values,a*3);triangle.b.fromArray(values,b*3);triangle.c.fromArray(values,c*3);
      triangle.closestPointToPoint(probe.centre,closest);const distance=closest.distanceTo(probe.centre),depth=probe.radius+(probe.guard?0:HAIR_JEWELRY_CONTACT.clearance)-distance;
      if(depth<=0)return 0;
      if(!triangle.getBarycoord(closest,bary))return 0;
      const attribute=face.state.mesh.geometry.getAttribute('uv');uv.set(0,0);
      for(let j=0;j<3;j++){const id=face.ids[j]!,weight=bary.getComponent(j);uv.x+=attribute.getX(id)*weight;uv.y+=attribute.getY(id)*weight;}
      let covered=this.coverage(uv)>.06;
      const span=Math.max(triangle.a.distanceTo(triangle.b),triangle.b.distanceTo(triangle.c),triangle.c.distanceTo(triangle.a),1e-6);
      for(let j=1;j<3&&!covered;j++)for(const sign of [-1,1]){
        sampleUV.set(attribute.getX(face.ids[j]!)-attribute.getX(a),attribute.getY(face.ids[j]!)-attribute.getY(a)).multiplyScalar(sign*probe.radius/span).add(uv);
        covered ||= this.coverage(sampleUV)>.06;
      }
      if(!covered)return 0;
      direction.subVectors(closest,probe.centre);
      if(distance<1e-10)triangle.getNormal(direction);else direction.divideScalar(distance);
      return depth;
    };
    const measure=()=>{let maximum=0,energy=0;for(const pair of pairs){const depth=contact(pair.face,pair.probe);maximum=Math.max(maximum,depth);energy+=depth*depth;}return{maximum,energy};};
    const before=measure();
    const guards=new Map<string,number>();
    for(const {face,probe} of pairs)if(probe.guard){const group=probe.group??'all';guards.set(group,Math.max(guards.get(group)??0,contact(face,probe)));}
    for(let iteration=0;iteration<HAIR_JEWELRY_CONTACT.iterations;iteration++)for(const {face,probe} of pairs){
      if(probe.guard)continue;
      const depth=contact(face,probe);if(depth<1e-6)continue;
      let mass=0;for(let j=0;j<3;j++)if(!face.state.pinned[face.ids[j]!])mass+=bary.getComponent(j)**2;
      if(mass<1e-10)continue;
      const values=positions.get(face.state)!,rest=originals.get(face.state)!;
      for(let j=0;j<3;j++){
        const id=face.ids[j]!;if(face.state.pinned[id])continue;
        const force=depth*bary.getComponent(j);
        if(force>face.state.force[id]!){face.state.force[id]=force;face.state.owners[id]=this.groups.indexOf(probe.group??'all');}
        point.fromArray(values,id*3).addScaledVector(direction,Math.min(.0005,depth)*bary.getComponent(j)/mass);
        delta.subVectors(point,origin.fromArray(rest,id*3));delta.clampLength(0,HAIR_JEWELRY_CONTACT.displacement);
        point.fromArray(rest,id*3).add(delta).toArray(values,id*3);
      }
    }
    // Ne pas résoudre un contact avec le métal en poussant une mèche dans la peau.
    if(skinDistance)for(const [s,values] of positions){
      const rest=originals.get(s)!;
      for(let i=0;i<s.pinned.length;i++){
        origin.fromArray(rest,i*3);point.fromArray(values,i*3);delta.subVectors(point,origin);
        if(delta.lengthSq()<1e-18)continue;
        const minimum=Math.min(.0002,skinDistance(origin));
        point.copy(origin).addScaledVector(delta,1+HAIR_JEWELRY_CONTACT.recoil);
        if(skinDistance(point)>=minimum)continue;
        let lo=0,hi=1;
        for(let j=0;j<8;j++){const middle=(lo+hi)/2;point.copy(origin).addScaledVector(delta,middle*(1+HAIR_JEWELRY_CONTACT.recoil));if(skinDistance(point)>=minimum)lo=middle;else hi=middle;}
        point.copy(origin).addScaledVector(delta,lo).toArray(values,i*3);
      }
    }
    // Des contraintes opposées peuvent se disputer un sommet d'une carte large.
    // Restaurer ces sommets si la correction crée un contact plus profond que le maximum initial.
    for(let pass=0;pass<8;pass++){
      let reverted=false;
      for(const {face,probe} of pairs)if(contact(face,probe)>(probe.guard?guards.get(probe.group??'all')!:before.maximum)+1e-7){
        const values=positions.get(face.state)!,rest=originals.get(face.state)!;
        for(const id of face.ids)for(let j=0;j<3;j++){const k=id*3+j;if(values[k]!==rest[k]){values[k]=rest[k]!;reverted=true;}}
      }
      if(!reverted)break;
    }
    const after=measure();let movedVertices=0,maximumDisplacement=0;
    for(const mesh of cards){
      const s=this.states.get(mesh)!,values=positions.get(s)!,rest=originals.get(s)!;
      for(let i=0;i<s.pinned.length;i++){
        const movement=point.fromArray(values,i*3).distanceTo(delta.fromArray(rest,i*3));
        if(movement<1e-9)continue;
        maximumDisplacement=Math.max(maximumDisplacement,movement);movedVertices++;
        point.fromArray(values,i*3).applyMatrix4(inverses.get(s)!).sub(delta.fromArray(s.rest,i*3)).toArray(s.delta,i*3);
        s.active.push(i);s.attenuation[i]=THREE.MathUtils.smoothstep(movement,.00003,.0003);
      }
      this.normals(s);
    }
    for(const {mesh,source,data} of fibres){
      const src=this.states.get(source)!;if(!src?.active.length)continue;const s=this.state(mesh),{indices:ids,weights}=data.binding;
      s.source=src;s.binding=data.binding;
      for(let i=0;i<s.pinned.length;i++){
        point.set(0,0,0);let attenuation=0;
        const section=Math.floor(i/3)*3;
        let strongest=0;for(let j=1;j<3;j++)if(weights[section+j]!>weights[section+strongest]!)strongest=j;
        s.owners[i]=src.owners[ids[section+strongest]!]!;
        for(let j=0;j<3;j++){const id=ids[section+j]!,w=weights[section+j]!;point.addScaledVector(delta.fromArray(src.delta,id*3),w);attenuation+=src.attenuation[id]!*w;}
        if(point.lengthSq()<1e-18)continue;
        point.toArray(s.delta,i*3);s.active.push(i);s.attenuation[i]=attenuation;
      }
      this.normals(s);
    }
    this.apply();
    this.stats={movedVertices,maximumDisplacement,before:before.maximum,after:after.maximum,energyBefore:before.energy,energyAfter:after.energy,solveMs:performance.now()-started};
  }
  private normals(s:State){
    if(!s.active.length)return;
    const scratch=s.mesh.geometry.clone();scratch.setAttribute('position',new THREE.BufferAttribute(s.rest.slice(),3));scratch.computeVertexNormals();
    const rest=new Float32Array(scratch.getAttribute('normal').array),p=scratch.getAttribute('position') as THREE.BufferAttribute;
    for(const i of s.active)p.setXYZ(i,s.rest[i*3]!+s.delta[i*3]!,s.rest[i*3+1]!+s.delta[i*3+1]!,s.rest[i*3+2]!+s.delta[i*3+2]!);
    scratch.computeVertexNormals();const n=scratch.getAttribute('normal');
    for(const i of s.active)for(let j=0;j<3;j++)s.normalDelta[i*3+j]=n.getComponent(i,j)-rest[i*3+j]!;
    scratch.dispose();
  }
  /** Petit ressort amorti entraîné par la vitesse réelle du bijou, sans oscillation imposée. */
  advance(delta:number,speeds:ReadonlyMap<string,number>|number){
    if(!(delta>0)||!Number.isFinite(delta))return;
    const dt=Math.min(delta,.05);
    for(const [group,spring] of this.springs){
      const speed=typeof speeds==='number'?speeds:speeds.get(group)??0,target=Math.min(HAIR_JEWELRY_CONTACT.recoil,Math.max(0,speed)*.08);
      spring.velocity+=(144*(target-spring.position)-24*spring.velocity)*dt;
      spring.position=THREE.MathUtils.clamp(spring.position+spring.velocity*dt,0,HAIR_JEWELRY_CONTACT.recoil);
    }
    this.apply();
  }
  /** Positions CPU, rendu GPU, ombres et raycast natif partagent la même correction. */
  apply(){
    let changed=false;const normal=new THREE.Vector3();
    // Cartes avant tubes : chaque section reprend exactement le déplacement de ses trois sommets sources.
    const ordered=[...this.states.values()].sort((a,b)=>Number(!!a.source)-Number(!!b.source));
    for(const s of ordered){
      if(!s.active.length)continue;
      let dirty=false;
      const g=s.mesh.geometry,p=g.getAttribute('position') as THREE.BufferAttribute,n=g.getAttribute('normal') as THREE.BufferAttribute;
      const bends=g.morphAttributes.position??[],normalBends=g.morphAttributes.normal??[],weights=s.mesh.morphTargetInfluences??[];
      for(const i of s.active){
        const recoil=this.springs.get(this.groups[s.owners[i]!]!)?.position??0;
        for(let j=0;j<3;j++){
          let wind=0,normalWind=0;
          for(let k=0;k<bends.length;k++){wind+=bends[k]!.getComponent(i,j)*(weights[k]??0);normalWind+=(normalBends[k]?.getComponent(i,j)??0)*(weights[k]??0);}
          let offset=s.delta[i*3+j]!*(1+recoil)-wind*s.attenuation[i]!;
          if(s.source&&s.binding){
            offset=0;const section=Math.floor(i/3)*3,src=s.source,attribute=src.mesh.geometry.getAttribute('position');
            for(let k=0;k<3;k++){const id=s.binding.indices[section+k]!,w=s.binding.weights[section+k]!;offset+=(attribute.getComponent(id,j)-src.rest[id*3+j]!)*w;}
          }
          const value=s.rest[i*3+j]!+offset;
          if(p.getComponent(i,j)!==Math.fround(value)){p.setComponent(i,j,value);dirty=true;}
          normal.setComponent(j,s.normals[i*3+j]!+s.normalDelta[i*3+j]!*(1+recoil)-normalWind*s.attenuation[i]!);
        }
        normal.normalize();n.setXYZ(i,normal.x,normal.y,normal.z);
      }
      if(dirty){p.needsUpdate=true;n.needsUpdate=true;changed=true;}
    }
    // Le vent des mèches invalide l'ombre par son horloge ; le recul du bijou, seulement au-delà de 0,05 mm.
    const recoiled=[...this.springs].some(([group,spring])=>Math.abs(spring.position-(this.shadowRecoil.get(group)??0))>.02);
    if(changed&&(!this.applied||recoiled)){this.shadowRecoil=new Map([...this.springs].map(([group,spring])=>[group,spring.position]));this.changed();}
    this.applied=true;
  }
}
