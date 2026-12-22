import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/* BUS SIMULATOR UZ | Android optimized */
const $ = id => document.getElementById(id);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9c8d8);
scene.fog = new THREE.Fog(0xa9c8d8, 110, 260);

const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.08, 500);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x72776e, 2.2));
const sun = new THREE.DirectionalLight(0xfff4df, 2.6);
sun.position.set(-30, 55, 28);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -35;
sun.shadow.camera.right = 35;
sun.shadow.camera.top = 35;
sun.shadow.camera.bottom = -35;
scene.add(sun);

/* 100 x 100 metre Samarkand betonka sinov xaritasi */
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(100, 100),
  new THREE.MeshStandardMaterial({ color: 0x858b83, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const road = new THREE.Mesh(
  new THREE.PlaneGeometry(12, 100),
  new THREE.MeshStandardMaterial({ color: 0x30363a, roughness: 1 })
);
road.rotation.x = -Math.PI / 2;
road.position.y = 0.015;
road.receiveShadow = true;
scene.add(road);

const lineMaterial = new THREE.MeshBasicMaterial({ color: 0xe9e2c9 });
for (let z = -48; z < 50; z += 8) {
  const line = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 4), lineMaterial);
  line.rotation.x = -Math.PI / 2;
  line.position.set(0, 0.027, z);
  scene.add(line);
}

const loading = $("loading");
const fill = $("loadFill");
const percent = $("loadPercent");
const status = $("status");
const errorBox = $("error");

function setProgress(value) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  if (fill) fill.style.width = v + "%";
  if (percent) percent.textContent = v + "%";
}
function showError(message) {
  if (errorBox) {
    errorBox.style.display = "block";
    errorBox.textContent = message;
  }
  if (status) status.textContent = "Yuklash xatosi";
  const label = $("loadText");
  if (label) label.textContent = "Model yuklanmadi";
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
let steering = 0;
let steeringTarget = 0;
let gear = "N";
let throttle = 0;
let brake = 0;
let clutch = 0;
let busHeading = 0;

const maxSteering = THREE.MathUtils.degToRad(32);
const gearRatios = { "1": 5.10, "2": 2.90, "3": 1.75, "4": 1.22, "5": 0.88, R: 4.65, N: 0 };
const finalDrive = 4.55;
const wheelRadius = 0.48;
const vehicleMass = 10500;
const worldUp = new THREE.Vector3(0, 1, 0);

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
manager.onError = url => console.warn("Topilmagan resurs:", url);

function findWheels(root) {
  wheelNodes = { front: [], rear: [] };
  root.traverse(object => {
    const name = (object.name || "").toLowerCase().replace(/[ -]/g, "_");
    if (!/wheel|balon|gildirak|g'ildirak/.test(name)) return;
    if (/lf|rf|front|old|_f/.test(name)) wheelNodes.front.push(object);
    else if (/lb|rb|rear|back|orqa|_b/.test(name)) wheelNodes.rear.push(object);
  });

  ["wheel_lf", "wheel_rf"].forEach(name => {
    const object = root.getObjectByName(name);
    if (object && !wheelNodes.front.includes(object)) wheelNodes.front.push(object);
  });
  ["wheel_lb", "wheel_rb"].forEach(name => {
    const object = root.getObjectByName(name);
    if (object && !wheelNodes.rear.includes(object)) wheelNodes.rear.push(object);
  });

  [...wheelNodes.front, ...wheelNodes.rear].forEach(wheel => {
    wheel.userData.originalRotation = wheel.rotation.clone();
  });
}

function prepareBus(root) {
  root.traverse(object => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    const meshName = (object.name || "").toLowerCase();
    const materialList = Array.isArray(object.material) ? object.material : [object.material];

    materialList.forEach(material => {
      if (!material) return;
      const materialName = (material.name || "").toLowerCase();
      const combined = meshName + " " + materialName;
      const isWheelOrGlassOrInterior =
        /tire|tyre|wheel|balon|glass|window|oyna|light|lamp|seat|salon|interior|dashboard|torpedo|rul|rubber|shina|mirror/.test(combined);

      /* Tekstura saqlanadi. Faqat tashqi kuzov materiali och rangga keltiriladi. */
      const isBody = /body|kuzov|exterior|shell|door|eshik|panel|bus|karoser/.test(combined);
      if (isBody && !isWheelOrGlassOrInterior && material.color) {
        material.color.set(0xf4f1e8);
        material.roughness = 0.62;
      }
      material.needsUpdate = true;
    });
  });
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
      showError("Avtobus modeli o‘lchamini aniqlab bo‘lmadi.");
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
    prepareBus(bus);

    setProgress(100);
    if (status) status.textContent = "Avtobus tayyor";
    const loadText = $("loadText");
    if (loadText) loadText.textContent = "Tayyor";
    setTimeout(() => {
      if (loading) loading.style.display = "none";
    }, 450);
    updateCamera();
    console.info("Bus model yuklandi", busBounds, "g‘ildiraklar:", wheelNodes);
  },
  xhr => {
    if (xhr.total) setProgress(Math.min(94, xhr.loaded / xhr.total * 90));
  },
  error => {
    console.error(error);
    showError("assets/Untitled.glb yoki assets/textures ichidagi teksturalar yuklanmadi. GitHub fayl nomlarini tekshiring.");
  }
);

/* Kamera: FPP haydovchi o‘rni, TPP avtobusning orqa tomonidan */
function updateCamera() {
  if (!bus || !busBounds) return;

  if (cameraMode === "FPP") {
    /* Haydovchi tomoni: chap, old oyna orti, ko‘z balandligi */
    const eyeLocal = new THREE.Vector3(
      -busBounds.width * 0.22,
      busBounds.height * 0.79,
      -busBounds.length * 0.30
    );
    const eyeWorld = bus.localToWorld(eyeLocal);
    camera.position.copy(eyeWorld);

    const viewDirection = new THREE.Vector3(0, 0, -1)
      .applyAxisAngle(worldUp, busHeading + orbitYaw);
    viewDirection.y += -orbitPitch * 0.45;
    camera.lookAt(eyeWorld.clone().add(viewDirection.normalize().multiplyScalar(14)));
  } else {
    /* Musbat Z avtobusning orqa tomoni, chunki model oldinga -Z qaragan */
    const distance = Math.max(7.2, busBounds.length * 1.38);
    const localOffset = new THREE.Vector3(
      Math.sin(orbitYaw) * Math.cos(orbitPitch) * distance,
      1.8 + Math.sin(orbitPitch) * distance,
      Math.cos(orbitYaw) * distance
    );
    localOffset.applyAxisAngle(worldUp, busHeading);
    camera.position.copy(bus.position).add(localOffset);
    const target = bus.localToWorld(
      new THREE.Vector3(0, busBounds.height * 0.48, 0)
    );
    camera.lookAt(target);
  }
}

/* Tugmalarni bosib turish */
function holdButton(id, setter) {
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

holdButton("gasBtn", value => throttle = value ? 1 : 0);
holdButton("brakeBtn", value => brake = value ? 1 : 0);
holdButton("clutchBtn", value => clutch = value ? 1 : 0);
holdButton("leftBtn", value => steeringTarget = value ? -1 : 0);
holdButton("rightBtn", value => steeringTarget = value ? 1 : 0);

document.querySelectorAll("[data-gear]").forEach(button => {
  button.addEventListener("click", () => {
    const nextGear = button.dataset.gear;
    if (Math.abs(speed) > 0.8 && clutch < 0.5 && nextGear !== gear && nextGear !== "N") return;
    if (nextGear === "R" && speed > 0.8) return;
    if (["1", "2", "3", "4", "5"].includes(nextGear) && speed < -0.8) return;

    gear = nextGear;
    const gearDisplay = $("gearDisplay");
    if (gearDisplay) gearDisplay.textContent = gear;
    document.querySelectorAll("[data-gear]").forEach(item => {
      item.classList.toggle("active", item.dataset.gear === gear);
    });
  });
});

const cameraButton = $("cameraBtn");
if (cameraButton) {
  cameraButton.addEventListener("click", () => {
    cameraMode = cameraMode === "TPP" ? "FPP" : "TPP";
    const label = $("cameraLabel");
    if (label) label.textContent = cameraMode;
    updateCamera();
  });
}

/* Ekranni surib kamerani 360° aylantirish */
renderer.domElement.addEventListener("pointerdown", event => {
  dragging = true;
  lastX = event.clientX;
  lastY = event.clientY;
});
addEventListener("pointerup", () => dragging = false);
addEventListener("pointercancel", () => dragging = false);
addEventListener("pointermove", event => {
  if (!dragging) return;
  const dx = event.clientX - lastX;
  const dy = event.clientY - lastY;
  orbitYaw -= dx * 0.006;
  orbitPitch = THREE.MathUtils.clamp(orbitPitch + dy * 0.004, -0.18, 0.62);
  lastX = event.clientX;
  lastY = event.clientY;
});

/* Avtobus harakati */
function simulate(deltaTime) {
  if (!bus || !busBounds) return;

  steeringTarget = THREE.MathUtils.clamp(steeringTarget, -1, 1);
  steering = THREE.MathUtils.damp(steering, steeringTarget, 5.5, deltaTime);

  const ratio = gearRatios[gear] || 0;
  const inGear = ratio !== 0 && clutch < 0.5;
  const direction = gear === "R" ? -1 : 1;
  const idleRPM = 800;
  const redlineRPM = 2400;
  const wheelRPM = Math.abs(speed) / wheelRadius * 60 / (2 * Math.PI);
  const coupledRPM = wheelRPM * Math.abs(ratio) * finalDrive;
  const freeRPM = idleRPM + throttle * 1050;

  engineRPM = inGear
    ? THREE.MathUtils.clamp(Math.max(idleRPM, coupledRPM + throttle * 260), idleRPM, redlineRPM)
    : freeRPM;

  const torqueFactor = THREE.MathUtils.clamp(1 - Math.max(0, engineRPM - 1900) / 1100, 0.35, 1);
  let driveForce = 0;
  if (inGear && throttle > 0) {
    driveForce = 950 * ratio * finalDrive * 0.82 / wheelRadius * throttle * torqueFactor * direction;
  }

  const brakingForce = brake * vehicleMass * 5.5;
  let acceleration = driveForce / vehicleMass;
  if (Math.abs(speed) > 0.02) {
    acceleration -= Math.sign(speed) * (brakingForce / vehicleMass + 0.16 + Math.abs(speed) * 0.018);
  }
  if (brake > 0 && Math.abs(speed) < 0.18) speed = 0;

  speed += acceleration * deltaTime;
  speed = THREE.MathUtils.clamp(speed, -9, 27);
  if (!inGear && Math.abs(speed) < 0.04) speed = 0;

  const steeringAngle = steering * maxSteering;
  const wheelRotation = speed / wheelRadius * deltaTime;

  wheelNodes.front.forEach(wheel => {
    const base = wheel.userData.originalRotation;
    if (!base) return;
    wheel.rotation.set(base.x + wheelRotation, base.y + steeringAngle, base.z);
  });
  wheelNodes.rear.forEach(wheel => {
    const base = wheel.userData.originalRotation;
    if (!base) return;
    wheel.rotation.set(base.x + wheelRotation, base.y, base.z);
  });

  const wheelBase = Math.max(2.8, busBounds.length * 0.48);
  if (Math.abs(speed) > 0.05) {
    busHeading += Math.tan(steeringAngle) / wheelBase * speed * deltaTime;
  }
  bus.rotation.y = busHeading;
  bus.position.x += -Math.sin(busHeading) * speed * deltaTime;
  bus.position.z += -Math.cos(busHeading) * speed * deltaTime;

  const speedDisplay = $("speed");
  const rpmDisplay = $("rpm");
  if (speedDisplay) speedDisplay.textContent = Math.round(Math.abs(speed) * 3.6) + " km/h";
  if (rpmDisplay) rpmDisplay.textContent = Math.round(engineRPM) + " RPM";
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
