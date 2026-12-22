import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// ------------------------------------------------------------
// BUS SIMULATOR UZ | Android optimized test build
// ------------------------------------------------------------
const $ = id => document.getElementById(id);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9c8d8);
scene.fog = new THREE.Fog(0xa9c8d8, 100, 240);

const camera = new THREE.PerspectiveCamera(76, innerWidth / innerHeight, 0.08, 500);
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: false,
  powerPreference: "high-performance"
});
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.style.position = "fixed";
renderer.domElement.style.inset = "0";
renderer.domElement.style.zIndex = "0";
document.body.prepend(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x66705d, 1.8));
const sun = new THREE.DirectionalLight(0xfff4df, 2.1);
sun.position.set(-30, 55, 28);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -35;
sun.shadow.camera.right = 35;
sun.shadow.camera.top = 35;
sun.shadow.camera.bottom = -35;
scene.add(sun);

// 100 x 100 m Samarkand-style test road
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(100, 100),
  new THREE.MeshStandardMaterial({ color: 0x858d88, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const road = new THREE.Mesh(
  new THREE.PlaneGeometry(12, 100),
  new THREE.MeshStandardMaterial({ color: 0x30363b, roughness: 1 })
);
road.rotation.x = -Math.PI / 2;
road.position.y = 0.012;
road.receiveShadow = true;
scene.add(road);

const lineMaterial = new THREE.MeshBasicMaterial({ color: 0xe9dfbd });
for (let z = -48; z < 50; z += 8) {
  const line = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 4), lineMaterial);
  line.rotation.x = -Math.PI / 2;
  line.position.set(0, 0.025, z);
  scene.add(line);
}

// Loading screen: existing approved layout and 0-100% behavior preserved.
const loading = $("loading");
const loadFill = $("loadFill");
const loadPercent = $("loadPercent");
const status = $("status");
const errorBox = $("error");

function setProgress(value) {
  const p = Math.max(0, Math.min(100, Math.round(value)));
  loadFill.style.width = p + "%";
  loadPercent.textContent = p + "%";
}
function showError(message) {
  errorBox.style.display = "block";
  errorBox.textContent = message;
  status.textContent = "Yuklash xatosi";
  $("loadText").textContent = "Model yuklanmadi";
}

let bus = null;
let busBounds = null;
let wheelNodes = { front: [], rear: [] };
let cameraMode = "TPP";
let orbitYaw = 0;
let orbitPitch = 0.12;
let dragging = false;
let lastX = 0;
let lastY = 0;

let speed = 0;
let engineRPM = 800;
let steer = 0;
let steerTarget = 0;
let gear = "N";
let throttle = 0;
let brake = 0;
let clutch = 0;
let busHeading = 0;

const MAX_STEER = THREE.MathUtils.degToRad(32);
const gearRatios = { 1: 5.10, 2: 2.90, 3: 1.75, 4: 1.22, 5: 0.88, R: 4.65, N: 0 };
const finalDrive = 4.55;
const wheelRadius = 0.48;
const vehicleMass = 10500;
const wheelAxis = new THREE.Vector3(1, 0, 0);

const manager = new THREE.LoadingManager();
manager.setURLModifier(url => {
  const filename = decodeURIComponent(url.split(/[\\/]/).pop().split("?")[0]);
  if (/\.(png|jpe?g|webp)$/i.test(filename)) {
    return new URL("./assets/textures/" + filename, location.href).href;
  }
  return url;
});
manager.onProgress = (url, loaded, total) => {
  setProgress(total ? Math.min(94, loaded / total * 90) : 8);
};
manager.onError = url => console.warn("Resurs topilmadi:", url);

function findWheels(root) {
  const addUnique = (list, node) => {
    if (node && !list.includes(node)) list.push(node);
  };
  root.traverse(node => {
    const name = (node.name || "").toLowerCase().replace(/[ -]/g, "_");
    if (!/wheel|balon|gildirak|g'ildirak/.test(name)) return;
    if (/wheel_lf|wheel_rf|front|old|_lf|_rf/.test(name)) addUnique(wheelNodes.front, node);
    else if (/wheel_lb|wheel_rb|rear|back|orqa|_lb|_rb/.test(name)) addUnique(wheelNodes.rear, node);
  });
  ["wheel_lf", "wheel_rf"].forEach(name => addUnique(wheelNodes.front, root.getObjectByName(name)));
  ["wheel_lb", "wheel_rb"].forEach(name => addUnique(wheelNodes.rear, root.getObjectByName(name)));
}

function applyBusMaterials(root) {
  root.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    const materialList = Array.isArray(node.material) ? node.material : [node.material];
    const label = ((node.name || "") + " " + materialList.map(m => m?.name || "").join(" ")).toLowerCase();
    const interiorOrDetail = /tire|tyre|wheel|balon|glass|window|oyna|light|lamp|seat|salon|interior|dashboard|torpedo|rul|rubber|shina|mirror/.test(label);
    const likelyBody = /body|kuzov|exterior|shell|door|eshik|panel|main|bus/.test(label);
    if (likelyBody && !interiorOrDetail) {
      materialList.forEach(material => {
        if (!material || !material.color) return;
        material.color.set(0xf0eee5);
        material.roughness = Math.max(material.roughness ?? 0.5, 0.48);
        material.needsUpdate = true;
      });
    }
  });
}

// Position camera in world-space offsets. Do not feed already-scaled bounds
// through bus.localToWorld(), which would apply the model scale twice.
function rotateOffset(x, y, z) {
  return new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), busHeading);
}
function updateCamera() {
  if (!bus || !busBounds) return;

  if (cameraMode === "FPP") {
    // Driver eye: high in the front half of the cabin, on the left side.
    const eyeOffset = rotateOffset(
      -busBounds.width * 0.20,
      busBounds.height * 0.88,
      -busBounds.length * 0.27
    );
    const eye = bus.position.clone().add(eyeOffset);
    camera.position.copy(eye);

    const direction = new THREE.Vector3(0, 0, -1)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), busHeading + orbitYaw)
      .applyAxisAngle(new THREE.Vector3(1, 0, 0), -orbitPitch * 0.45);
    camera.lookAt(eye.clone().add(direction.multiplyScalar(25)));
    camera.fov = 78;
  } else {
    // TPP is locked behind the rear of the bus by default.
    // Dragging the screen rotates the view around the vehicle.
    const distance = Math.max(6.8, busBounds.length * 1.35);
    const horizontal = Math.cos(orbitPitch) * distance;
    const localOffset = new THREE.Vector3(
      Math.sin(orbitYaw) * horizontal,
      Math.sin(orbitPitch) * distance + busBounds.height * 0.48,
      Math.cos(orbitYaw) * horizontal
    );
    const offset = localOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), busHeading);
    camera.position.copy(bus.position).add(offset);
    camera.lookAt(
      bus.position.x,
      bus.position.y + busBounds.height * 0.48,
      bus.position.z
    );
    camera.fov = 68;
  }
  camera.updateProjectionMatrix();
}

const loader = new GLTFLoader(manager);
loader.load(
  "./assets/Untitled.glb",
  gltf => {
    bus = gltf.scene;
    const originalBox = new THREE.Box3().setFromObject(bus);
    const originalSize = originalBox.getSize(new THREE.Vector3());
    const originalCenter = originalBox.getCenter(new THREE.Vector3());
    const maxDimension = Math.max(originalSize.x, originalSize.y, originalSize.z);

    if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
      showError("Model o‘lchami noto‘g‘ri.");
      return;
    }

    const scale = 5.5 / maxDimension;
    bus.scale.setScalar(scale);
    bus.position.set(
      -originalCenter.x * scale,
      -originalBox.min.y * scale,
      -originalCenter.z * scale
    );
    scene.add(bus);

    busBounds = {
      width: originalSize.x * scale,
      height: originalSize.y * scale,
      length: originalSize.z * scale
    };

    findWheels(bus);
    applyBusMaterials(bus);

    setProgress(100);
    status.textContent = "Avtobus tayyor";
    $("loadText").textContent = "Tayyor";
    setTimeout(() => { loading.style.display = "none"; }, 450);
    updateCamera();
  },
  xhr => {
    if (xhr.total) setProgress(Math.min(94, xhr.loaded / xhr.total * 90));
  },
  error => {
    console.error(error);
    showError("assets/Untitled.glb yoki teksturalar yuklanmadi. Fayl nomlari va manzillarini tekshiring.");
  }
);

// Hold-to-use touch controls
function bindHold(id, setter) {
  const element = $(id);
  if (!element) return;
  const down = event => {
    event.preventDefault();
    setter(true);
  };
  const up = event => {
    event.preventDefault();
    setter(false);
  };
  element.addEventListener("pointerdown", down);
  ["pointerup", "pointercancel", "pointerleave"].forEach(type => {
    element.addEventListener(type, up);
  });
}
bindHold("gasBtn", value => { throttle = value ? 1 : 0; });
bindHold("brakeBtn", value => { brake = value ? 1 : 0; });
bindHold("clutchBtn", value => { clutch = value ? 1 : 0; });
bindHold("leftBtn", value => { steerTarget = value ? -1 : 0; });
bindHold("rightBtn", value => { steerTarget = value ? 1 : 0; });

document.querySelectorAll("[data-gear]").forEach(button => {
  button.addEventListener("click", () => {
    const nextGear = button.dataset.gear;
    if (Math.abs(speed) > 0.8 && clutch < 0.5 && nextGear !== gear && nextGear !== "N") return;
    if (nextGear === "R" && speed > 0.8) return;
    if (["1", "2", "3", "4", "5"].includes(nextGear) && speed < -0.8) return;

    gear = nextGear;
    $("gearDisplay").textContent = gear;
    document.querySelectorAll("[data-gear]").forEach(item => {
      item.classList.toggle("active", item.dataset.gear === gear);
    });
  });
});

$("cameraBtn").addEventListener("click", () => {
  cameraMode = cameraMode === "TPP" ? "FPP" : "TPP";
  $("cameraLabel").textContent = cameraMode;
  updateCamera();
});

// Drag on the game view to look around in either camera mode.
renderer.domElement.addEventListener("pointerdown", event => {
  dragging = true;
  lastX = event.clientX;
  lastY = event.clientY;
});
addEventListener("pointerup", () => { dragging = false; });
addEventListener("pointercancel", () => { dragging = false; });
addEventListener("pointermove", event => {
  if (!dragging) return;
  const dx = event.clientX - lastX;
  const dy = event.clientY - lastY;
  orbitYaw -= dx * 0.006;
  orbitPitch = THREE.MathUtils.clamp(orbitPitch + dy * 0.004, -0.12, 0.48);
  lastX = event.clientX;
  lastY = event.clientY;
});

// Simplified manual-transmission driving model
function simulate(deltaTime) {
  if (!bus || !busBounds) return;

  steerTarget = THREE.MathUtils.clamp(steerTarget, -1, 1);
  steer = THREE.MathUtils.damp(steer, steerTarget, 5.5, deltaTime);

  const ratio = gearRatios[gear] || 0;
  const inGear = ratio !== 0 && clutch < 0.5;
  const direction = gear === "R" ? -1 : 1;
  const wheelRPM = Math.abs(speed) / wheelRadius * 60 / (2 * Math.PI);
  const coupledRPM = wheelRPM * Math.abs(ratio) * finalDrive;
  const freeRPM = 800 + throttle * 1050;

  engineRPM = inGear
    ? THREE.MathUtils.clamp(Math.max(800, coupledRPM + throttle * 260), 800, 2400)
    : freeRPM;

  const rpmFactor = THREE.MathUtils.clamp(
    1 - Math.max(0, engineRPM - 1900) / 1100,
    0.35,
    1
  );
  const driveForce = inGear && throttle > 0
    ? 950 * ratio * finalDrive * 0.82 / wheelRadius * throttle * rpmFactor * direction
    : 0;

  const brakeForce = brake * vehicleMass * 5.5;
  let acceleration = driveForce / vehicleMass;
  if (Math.abs(speed) > 0.02) {
    acceleration -= Math.sign(speed) * (brakeForce / vehicleMass + 0.16 + Math.abs(speed) * 0.018);
  }
  if (brake > 0 && Math.abs(speed) < 0.18) speed = 0;

  speed += acceleration * deltaTime;
  speed = THREE.MathUtils.clamp(speed, -9, 27);
  if (!inGear && Math.abs(speed) < 0.04) speed = 0;

  const steeringAngle = steer * MAX_STEER;
  wheelNodes.front.forEach(wheel => {
    wheel.rotation.y = steeringAngle;
  });

  const wheelDelta = (speed / wheelRadius) * deltaTime;
  [...wheelNodes.front, ...wheelNodes.rear].forEach(wheel => {
    wheel.rotation.x -= wheelDelta;
  });

  const wheelBase = Math.max(2.8, busBounds.length * 0.48);
  if (Math.abs(speed) > 0.05) {
    busHeading += Math.tan(steeringAngle) / wheelBase * speed * deltaTime;
  }

  bus.rotation.y = busHeading;
  bus.position.x += -Math.sin(busHeading) * speed * deltaTime;
  bus.position.z += -Math.cos(busHeading) * speed * deltaTime;

  $("speed").textContent = Math.round(Math.abs(speed) * 3.6) + " km/h";
  $("rpm").textContent = Math.round(engineRPM) + " RPM";
}

let previousFrame = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const deltaTime = Math.min(0.04, (now - previousFrame) / 1000 || 0);
  previousFrame = now;
  simulate(deltaTime);
  updateCamera();
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
});
