import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc5d8);
scene.fog = new THREE.Fog(0x9fc5d8, 75, 190);

const camera = new THREE.PerspectiveCamera(65, innerWidth/innerHeight, 0.1, 500);
camera.position.set(8, 5, 11);

const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:"high-performance"});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.prepend(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xe8f5ff, 0x65705b, 2.0));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-35, 55, 25);
sun.castShadow = true;
sun.shadow.mapSize.set(1024,1024);
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(100,100),
  new THREE.MeshStandardMaterial({color:0x777d78, roughness:1})
);
ground.rotation.x = -Math.PI/2;
ground.receiveShadow = true;
scene.add(ground);

const road = new THREE.Mesh(
  new THREE.PlaneGeometry(12,100),
  new THREE.MeshStandardMaterial({color:0x34383b, roughness:1})
);
road.rotation.x = -Math.PI/2;
road.position.y = 0.012;
road.receiveShadow = true;
scene.add(road);

const lineMat = new THREE.MeshBasicMaterial({color:0xe8dfb9});
for(let z=-47; z<50; z+=8){
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.16,4),lineMat);
  mark.rotation.x=-Math.PI/2;
  mark.position.set(0,0.025,z);
  scene.add(mark);
}

let bus=null, cameraMode="TPP", yaw=0, pitch=0.18, dragging=false, lastX=0,lastY=0;
const status=document.getElementById("status");
const errorBox=document.getElementById("error");
const fill=document.getElementById("loadFill");
const percent=document.getElementById("loadPercent");
const loading=document.getElementById("loading");

function setProgress(v){
  const p=Math.max(0,Math.min(100,Math.round(v)));
  fill.style.width=p+"%";
  percent.textContent=p+"%";
}
function showError(message){
  errorBox.style.display="block";
  errorBox.textContent=message;
  status.textContent="Yuklash xatosi";
  document.getElementById("loadText").textContent="Model yuklanmadi";
}

const manager=new THREE.LoadingManager();
manager.setURLModifier((url)=>{
  const name=decodeURIComponent(url.split(/[\\/]/).pop().split("?")[0]);
  if(/\.(png|jpe?g|webp)$/i.test(name)){
    return new URL("./assets/textures/"+name, location.href).href;
  }
  return url;
});
manager.onProgress=(url,loaded,total)=>setProgress(total?loaded/total*90:10);
manager.onError=(url)=>console.warn("Yuklanmagan resurs:",url);

const loader=new GLTFLoader(manager);
loader.load("./assets/Untitled.glb",(gltf)=>{
  bus=gltf.scene;
  bus.traverse(o=>{
    if(o.isMesh){
      o.castShadow=true;
      o.receiveShadow=true;
      if(o.material){
        const mats=Array.isArray(o.material)?o.material:[o.material];
        mats.forEach(m=>{m.needsUpdate=true;});
      }
    }
  });
  const box=new THREE.Box3().setFromObject(bus);
  const size=box.getSize(new THREE.Vector3());
  const center=box.getCenter(new THREE.Vector3());
  const maxDim=Math.max(size.x,size.y,size.z);
  if(!Number.isFinite(maxDim)||maxDim===0) throw new Error("Model o‘lchamini aniqlab bo‘lmadi");
  const scale=5.5/maxDim;
  bus.scale.setScalar(scale);
  bus.position.x=-center.x*scale;
  bus.position.z=-center.z*scale;
  bus.position.y=-box.min.y*scale;
  scene.add(bus);
  setProgress(100);
  status.textContent="Avtobus tayyor";
  document.getElementById("loadText").textContent="Tayyor";
  setTimeout(()=>loading.style.display="none",500);
},(e)=>{
  if(e.total)setProgress(Math.min(95,e.loaded/e.total*90));
},(err)=>{
  console.error(err);
  showError("GLB yoki tekstura yuklanmadi. GitHub fayl manzillarini tekshiring.");
});

function updateCamera(){
  if(!bus)return;
  const target=new THREE.Vector3();
  if(cameraMode==="TPP"){
    const distance=11;
    const horizontal=Math.cos(pitch)*distance;
    camera.position.set(
      bus.position.x+Math.sin(yaw)*horizontal,
      bus.position.y+2.8+Math.sin(pitch)*distance,
      bus.position.z+Math.cos(yaw)*horizontal
    );
    target.set(bus.position.x,bus.position.y+1.5,bus.position.z);
  }else{
    camera.position.set(bus.position.x,bus.position.y+2.2,bus.position.z-0.5);
    target.set(camera.position.x-Math.sin(yaw),camera.position.y+Math.sin(pitch),camera.position.z-Math.cos(yaw));
  }
  camera.lookAt(target);
}
document.getElementById("cameraBtn").addEventListener("click",()=>{
  cameraMode=cameraMode==="TPP"?"FPP":"TPP";
  document.getElementById("cameraLabel").textContent=cameraMode;
  updateCamera();
});
renderer.domElement.addEventListener("pointerdown",e=>{dragging=true;lastX=e.clientX;lastY=e.clientY;});
addEventListener("pointerup",()=>dragging=false);
addEventListener("pointermove",e=>{
  if(!dragging)return;
  yaw+=(e.clientX-lastX)*0.006;
  pitch=Math.max(-0.25,Math.min(0.75,pitch+(e.clientY-lastY)*0.004));
  lastX=e.clientX;lastY=e.clientY;
  updateCamera();
});
addEventListener("resize",()=>{
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
});
function animate(){
  requestAnimationFrame(animate);
  updateCamera();
  renderer.render(scene,camera);
}
animate();