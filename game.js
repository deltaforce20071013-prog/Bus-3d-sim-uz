import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Scene and mobile renderer
const scene=new THREE.Scene();
scene.background=new THREE.Color(0xa9c8d8);
scene.fog=new THREE.Fog(0xa9c8d8,90,220);
const camera=new THREE.PerspectiveCamera(68,innerWidth/innerHeight,0.08,500);
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:"high-performance"});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.18;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xeaf6ff,0x66705d,2.0));
const sun=new THREE.DirectionalLight(0xfff4df,2.4);
sun.position.set(-30,55,28);sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024);scene.add(sun);

// 100 x 100 metre test area
const ground=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.MeshStandardMaterial({color:0x777d78,roughness:1}));
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
const road=new THREE.Mesh(new THREE.PlaneGeometry(12,100),new THREE.MeshStandardMaterial({color:0x303437,roughness:1}));
road.rotation.x=-Math.PI/2;road.position.y=.012;road.receiveShadow=true;scene.add(road);
const markingMat=new THREE.MeshBasicMaterial({color:0xe9dfbd});
for(let z=-48;z<50;z+=8){const m=new THREE.Mesh(new THREE.PlaneGeometry(.14,4),markingMat);m.rotation.x=-Math.PI/2;m.position.set(0,.025,z);scene.add(m);}

const $=id=>document.getElementById(id);
const loading=$("loading"),fill=$("loadFill"),percent=$("loadPercent"),status=$("status"),errorBox=$("error");
function progress(v){v=Math.max(0,Math.min(100,Math.round(v)));fill.style.width=v+"%";percent.textContent=v+"%";}
function fail(msg){errorBox.style.display="block";errorBox.textContent=msg;status.textContent="Yuklash xatosi";$("loadText").textContent="Model yuklanmadi";}

let bus=null,bounds=null;
let wheelNodes={front:[],rear:[]};
let cameraMode="TPP",orbitYaw=0,orbitPitch=.16,dragging=false,lastX=0,lastY=0;
let speed=0,engineRPM=800,steer=0,steerTarget=0,gear="N",throttle=0,brake=0,clutch=0;
const MAX_STEER=THREE.MathUtils.degToRad(34);
const gearRatios={1:5.10,2:2.90,3:1.75,4:1.22,5:.88,R:4.65,N:0};
const finalDrive=4.55,wheelRadius=.48,vehicleMass=10500;
let wheelSpin=0,busHeading=0;

const manager=new THREE.LoadingManager();
manager.setURLModifier(url=>{
  const clean=decodeURIComponent(url.split(/[\\/]/).pop().split("?")[0]);
  if(/\.(png|jpe?g|webp)$/i.test(clean))return new URL("./assets/textures/"+clean,location.href).href;
  return url;
});
manager.onProgress=(url,loaded,total)=>progress(total?Math.min(94,loaded/total*90):8);
manager.onError=url=>console.warn("Resurs topilmadi:",url);

function findWheels(root){
  root.traverse(o=>{
    const n=(o.name||"").toLowerCase().replace(/[ -]/g,"_");
    if(/wheel|balon|gildirak|g'ildirak/.test(n)){
      if(/lf|rf|front|old|_f/.test(n))wheelNodes.front.push(o);
      else if(/lb|rb|rear|back|orqa|_b/.test(n))wheelNodes.rear.push(o);
    }
  });
  // If naming is not recognized, try exact known names from the supplied model.
  ["wheel_lf","wheel_rf"].forEach(n=>{const o=root.getObjectByName(n);if(o&&!wheelNodes.front.includes(o))wheelNodes.front.push(o);});
  ["wheel_lb","wheel_rb"].forEach(n=>{const o=root.getObjectByName(n);if(o&&!wheelNodes.rear.includes(o))wheelNodes.rear.push(o);});
}

function improveBusMaterials(root,size,center){
  root.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=true;o.receiveShadow=true;
    const name=(o.name+" "+(o.material?.name||"")).toLowerCase();
    const mats=Array.isArray(o.material)?o.material:[o.material];
    const protectedPart=/tire|tyre|wheel|balon|glass|window|oyna|light|lamp|seat|salon|interior|dashboard|torpedo|rul|rubber|black|shina/.test(name);
    const bodyPart=/body|kuzov|exterior|shell|door|eshik|panel|main|bus|mesh/.test(name);
    mats.forEach(m=>{
      if(!m)return;
      if(m.color && bodyPart && !protectedPart){
        m.color.set(0xf0eee5);
        m.roughness=Math.max(m.roughness??.5,.48);
      }
      m.needsUpdate=true;
    });
  });
  // Thin blue livery stripes on both sides, attached to the bus so they move with it.
  const stripeMat=new THREE.MeshStandardMaterial({color:0x0877bd,metalness:.12,roughness:.42});
  const stripeLength=size.z*.72;
  for(const side of [-1,1]){
    const stripe=new THREE.Mesh(new THREE.BoxGeometry(.025,size.y*.035,stripeLength),stripeMat);
    stripe.position.set(center.x+side*(size.x*.502),center.y+size.y*.43,center.z);
    stripe.castShadow=true;root.add(stripe);
    const lower=new THREE.Mesh(new THREE.BoxGeometry(.022,size.y*.014,stripeLength*.88),stripeMat);
    lower.position.set(center.x+side*(size.x*.502),center.y+size.y*.385,center.z);root.add(lower);
  }
}

const loader=new GLTFLoader(manager);
loader.load("./assets/Untitled.glb",gltf=>{
  bus=gltf.scene;
  const initialBox=new THREE.Box3().setFromObject(bus);
  const originalSize=initialBox.getSize(new THREE.Vector3());
  const center=initialBox.getCenter(new THREE.Vector3());
  const maxDim=Math.max(originalSize.x,originalSize.y,originalSize.z);
  if(!Number.isFinite(maxDim)||maxDim<=0){fail("Model o‘lchami noto‘g‘ri.");return;}
  const scale=5.5/maxDim;
  bus.scale.setScalar(scale);
  bus.position.set(-center.x*scale,-initialBox.min.y*scale,-center.z*scale);
  scene.add(bus);
  bounds={width:originalSize.x*scale,height:originalSize.y*scale,length:originalSize.z*scale};
  findWheels(bus);
  improveBusMaterials(bus,originalSize,center);
  // The model's forward direction is -Z. Driver seat is on the left.
  progress(100);status.textContent="Avtobus tayyor";
  $("loadText").textContent="Tayyor";
  setTimeout(()=>loading.style.display="none",450);
  updateCamera();
},xhr=>{if(xhr.total)progress(Math.min(94,xhr.loaded/xhr.total*90));},err=>{
  console.error(err);fail("assets/Untitled.glb yoki teksturalar yuklanmadi. Fayl nomlari va manzillarini tekshiring.");
});

// Hold controls work with touch and mouse.
function hold(id,setter){const el=$(id);const down=e=>{e.preventDefault();setter(true);};const up=e=>{e.preventDefault();setter(false);};el.addEventListener("pointerdown",down);["pointerup","pointercancel","pointerleave"].forEach(t=>el.addEventListener(t,up));}
hold("gasBtn",v=>throttle=v?1:0);
hold("brakeBtn",v=>brake=v?1:0);
hold("clutchBtn",v=>clutch=v?1:0);
hold("leftBtn",v=>steerTarget=v?-1:0);
hold("rightBtn",v=>steerTarget=v?1:0);
document.querySelectorAll("[data-gear]").forEach(btn=>btn.addEventListener("click",()=>{
  const next=btn.dataset.gear;
  if(Math.abs(speed)>.8 && clutch<.5 && next!==gear && next!=="N")return;\n  if(next==="R" && speed>.8)return;\n  if(["1","2","3","4","5"].includes(next) && speed<-.8)return;
  gear=next;
  $("gearDisplay").textContent=gear;
  document.querySelectorAll("[data-gear]").forEach(b=>b.classList.toggle("active",b.dataset.gear===gear));
}));

$("cameraBtn").addEventListener("click",()=>{
  cameraMode=cameraMode==="TPP"?"FPP":"TPP";
  $("cameraLabel").textContent=cameraMode;
  updateCamera();
});

renderer.domElement.addEventListener("pointerdown",e=>{dragging=true;lastX=e.clientX;lastY=e.clientY;});
addEventListener("pointerup",()=>dragging=false);
addEventListener("pointercancel",()=>dragging=false);
addEventListener("pointermove",e=>{
  if(!dragging)return;
  const dx=e.clientX-lastX,dy=e.clientY-lastY;
  // Inverted orbit drag corrected: drag right moves the view to the right.
  orbitYaw-=dx*.006;
  orbitPitch=THREE.MathUtils.clamp(orbitPitch+dy*.004,-.22,.72);
  lastX=e.clientX;lastY=e.clientY;
});

function updateCamera(){
  if(!bus||!bounds)return;
  const forward=new THREE.Vector3(0,0,-1).applyAxisAngle(new THREE.Vector3(0,1,0),busHeading);
  if(cameraMode==="FPP"){
    const eyeLocal=new THREE.Vector3(-bounds.width*.24,bounds.height*.90,-bounds.length*.12);
    const eye=bus.localToWorld(eyeLocal.clone());
    camera.position.copy(eye);
    const viewDir=forward.clone().applyAxisAngle(new THREE.Vector3(0,1,0),orbitYaw).applyAxisAngle(new THREE.Vector3(1,0,0),-orbitPitch);
    camera.lookAt(eye.clone().add(viewDir.multiplyScalar(12)));
  }else{
    const dist=Math.max(6,bounds.length*1.18);
    const horizontal=Math.cos(orbitPitch)*dist;
    const offset=new THREE.Vector3(Math.sin(orbitYaw)*horizontal,Math.sin(orbitPitch)*dist+1.8,Math.cos(orbitYaw)*horizontal);
    offset.applyAxisAngle(new THREE.Vector3(0,1,0),busHeading);
    camera.position.copy(bus.position).add(offset);
    camera.lookAt(bus.position.x,bus.position.y+bounds.height*.48,bus.position.z);
  }
}

// Basic vehicle dynamics: engine torque, gear ratios, braking, rolling resistance and steering.
function simulate(dt){
  if(!bus)return;
  steerTarget=THREE.MathUtils.clamp(steerTarget,-1,1);
  steer=THREE.MathUtils.damp(steer,steerTarget,5.5,dt);
  const ratio=gearRatios[gear]||0;
  const inGear=ratio!==0 && clutch<.5;
  const direction=gear==="R"?-1:1;
  const speedKmh=Math.abs(speed)*3.6;
  const idle=800,redline=2400;
  const wheelRPM=Math.abs(speed)/wheelRadius*60/(2*Math.PI);
  const coupledRPM=wheelRPM*Math.abs(ratio)*finalDrive;
  const freeRPM=idle+throttle*1050;
  engineRPM=inGear?THREE.MathUtils.clamp(Math.max(idle,coupledRPM+throttle*260),idle,redline):freeRPM;
  const rpmFactor=THREE.MathUtils.clamp(1-Math.max(0,engineRPM-1900)/1100,.35,1);
  const torque=950;
  let driveForce=0;
  if(inGear && throttle>0){
    driveForce=torque*ratio*finalDrive*.82/wheelRadius*throttle*rpmFactor*direction;
  }
  const brakeForce=brake*vehicleMass*5.5;
  let acceleration=driveForce/vehicleMass;
  if(Math.abs(speed)>.02)acceleration-=Math.sign(speed)*(brakeForce/vehicleMass+.16+Math.abs(speed)*.018);
  if(brake>0 && Math.abs(speed)<.18)speed=0;
  speed+=acceleration*dt;
  speed=THREE.MathUtils.clamp(speed,-9,27);
  if(!inGear && Math.abs(speed)<.04)speed=0;

  const steeringAngle=steer*MAX_STEER;
  // Front axle steering pivots; wheels roll around their local axle.
  wheelNodes.front.forEach(w=>{w.rotation.y=steeringAngle;});
  const wheelDelta=(speed/wheelRadius)*dt;
  wheelSpin-=wheelDelta;
  [...wheelNodes.front,...wheelNodes.rear].forEach(w=>{if(!w.userData.baseRot)w.userData.baseRot=w.rotation.clone();w.rotation.x-=wheelDelta;});

  const wheelBase=Math.max(2.8,bounds.length*.48);
  if(Math.abs(speed)>.05)busHeading+=Math.tan(steeringAngle)/wheelBase*speed*dt;
  bus.rotation.y=busHeading;
  bus.position.x+=-Math.sin(busHeading)*speed*dt;
  bus.position.z+=-Math.cos(busHeading)*speed*dt;

  $("speed").textContent=Math.round(Math.abs(speed)*3.6)+" km/h";
  $("rpm").textContent=Math.round(engineRPM)+" RPM";
}

let previous=performance.now();
function animate(now){
  requestAnimationFrame(animate);
  const dt=Math.min(.04,(now-previous)/1000||0);previous=now;
  simulate(dt);
  updateCamera();
  renderer.render(scene,camera);
}
requestAnimationFrame(animate);

addEventListener("resize",()=>{
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
});