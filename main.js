<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<title>3D Крестики-Нолики 5x5 с ИИ</title>
<style>
  body { margin: 0; background: #0a0a1a; overflow: hidden; font-family: 'Segoe UI', sans-serif; color: white; user-select: none; }
  #ui { position: absolute; top: 20px; left: 0; right: 0; text-align: center; z-index: 10; pointer-events: none; }
  #status { font-size: 24px; font-weight: bold; text-shadow: 0 0 10px rgba(255,255,255,0.3); transition: color 0.3s; }
  #resetBtn { 
    pointer-events: auto; margin-top: 15px; padding: 10px 24px; font-size: 16px; font-weight: bold;
    background: rgba(255, 255, 255, 0.1); border: 1px solid rgba(255, 255, 255, 0.2); color: white;
    border-radius: 8px; cursor: pointer; transition: all 0.2s; backdrop-filter: blur(5px);
  }
  #resetBtn:hover { background: rgba(255, 255, 255, 0.2); transform: scale(1.05); }
</style>
</head>
<body>

<div id="ui">
  <div id="status">Твой ход (✘)</div>
  <button id="resetBtn" onclick="resetGame()">🔄 Начать заново</button>
</div>

<script type="importmap">
{
  "imports": {
    "three": "https://unpkg.com/three@0.160.0/build/three.module.js",
    "three/addons/": "https://unpkg.com/three@0.160.0/examples/jsm/"
  }
}
</script>

<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// === НАСТРОЙКИ СЦЕНЫ ===
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0a1a);
// Добавим легкий туман для глубины
scene.fog = new THREE.Fog(0x0a0a1a, 10, 25);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0, 8, 8);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2.2; // Не даем камере уйти под поле

// === ОСВЕЩЕНИЕ ===
const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
dirLight.position.set(5, 10, 5);
dirLight.castShadow = true;
scene.add(dirLight);

const pointLight = new THREE.PointLight(0x4444ff, 0.5, 20);
pointLight.position.set(0, 5, 0);
scene.add(pointLight);

// === СОЗДАНИЕ ПОЛЯ ===
const cells = [];
const cellSize = 1;
const gap = 0.15;
const totalSize = 5 * cellSize + 4 * gap;
const offset = totalSize / 2 - cellSize / 2;

const cellGeometry = new THREE.BoxGeometry(cellSize, 0.1, cellSize);
const cellMaterial = new THREE.MeshStandardMaterial({ 
  color: 0x1a1a2e, roughness: 0.4, metalness: 0.6 
});

for (let x = 0; x < 5; x++) {
  cells[x] = [];
  for (let z = 0; z < 5; z++) {
    const mesh = new THREE.Mesh(cellGeometry, cellMaterial.clone());
    mesh.position.set(x * (cellSize + gap) - offset, 0, z * (cellSize + gap) - offset);
    mesh.receiveShadow = true;
    mesh.userData = { isCell: true, x, z, player: null };
    scene.add(mesh);
    cells[x][z] = mesh;
  }
}

// === СОЗДАНИЕ ФИГУР (ПРИКЛЕЕННЫЕ К ПОВЕРХНОСТИ) ===
// Поверхность клетки находится на Y = 0.05 (так как высота 0.1, центр в 0)
// Мы размещаем фигуры на Y = 0.07, чтобы они лежали ровно сверху.

function createX(parent) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ 
    color: 0xff5252, emissive: 0xff5252, emissiveIntensity: 0.6, roughness: 0.2, metalness: 0.8 
  });
  // Тонкие полоски, чтобы не протыкать клетку
  const barGeo = new THREE.BoxGeometry(0.7, 0.04, 0.1); 
  
  const bar1 = new THREE.Mesh(barGeo, mat);
  const bar2 = new THREE.Mesh(barGeo, mat);
  
  bar1.rotation.y = Math.PI / 4;
  bar2.rotation.y = -Math.PI / 4;
  
  // Приклеиваем к поверхности (0.05 + половина толщины 0.02 = 0.07)
  bar1.position.y = 0.07;
  bar2.position.y = 0.07;
  
  bar1.castShadow = true;
  bar2.castShadow = true;
  
  group.add(bar1, bar2);
  parent.add(group);
}

function createO(parent) {
  const mat = new THREE.MeshStandardMaterial({ 
    color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 0.6, roughness: 0.2, metalness: 0.8 
  });
  // Torus по умолчанию лежит в плоскости XY. Поворачиваем его, чтобы лежал плоско на XZ.
  const torusGeo = new THREE.TorusGeometry(0.3, 0.05, 16, 32);
  const torus = new THREE.Mesh(torusGeo, mat);
  
  torus.rotation.x = -Math.PI / 2;
  torus.position.y = 0.07;
  torus.castShadow = true;
  
  parent.add(torus);
}

// === ЛОГИКА ИГРЫ И ИИ ===
let currentPlayer = 'X'; // Игрок всегда X
let gameActive = true;
let isAIThinking = false;
const WIN_LENGTH = 4;

function checkWin(player) {
  // Горизонтали
  for (let r = 0; r < 5; r++)
    for (let c = 0; c <= 5 - WIN_LENGTH; c++)
      if ([0,1,2,3].every(i => cells[r][c+i].userData.player === player)) return true;
  // Вертикали
  for (let c = 0; c < 5; c++)
    for (let r = 0; r <= 5 - WIN_LENGTH; r++)
      if ([0,1,2,3].every(i => cells[r+i][c].userData.player === player)) return true;
  // Диагонали (\)
  for (let r = 0; r <= 5 - WIN_LENGTH; r++)
    for (let c = 0; c <= 5 - WIN_LENGTH; c++)
      if ([0,1,2,3].every(i => cells[r+i][c+i].userData.player === player)) return true;
  // Диагонали (/)
  for (let r = WIN_LENGTH - 1; r < 5; r++)
    for (let c = 0; c <= 5 - WIN_LENGTH; c++)
      if ([0,1,2,3].every(i => cells[r-i][c+i].userData.player === player)) return true;
  return false;
}

function isBoardFull() {
  for (let x = 0; x < 5; x++)
    for (let z = 0; z < 5; z++)
      if (cells[x][z].userData.player === null) return false;
  return true;
}

// --- УМНЫЙ ИИ ---
function getBestMove() {
  let bestScore = -Infinity;
  let bestMoves = [];

  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      if (cells[r][c].userData.player !== null) continue;

      let score = 0;
      
      // 1. Проверяем, может ли ИИ выиграть этим ходом
      cells[r][c].userData.player = 'O';
      if (checkWin('O')) score = 10000;
      else {
        // 2. Проверяем, нужно ли блокировать победу игрока
        cells[r][c].userData.player = 'X';
        if (checkWin('X')) {
          score = 5000;
        } else {
          // 3. Эвристическая оценка позиции
          cells[r][c].userData.player = 'O';
          score += evaluatePosition(r, c, 'O');
        }
      }
      // Сброс
      cells[r][c].userData.player = null;

      if (score > bestScore) {
        bestScore = score;
        bestMoves = [{r, c}];
      } else if (score === bestScore) {
        bestMoves.push({r, c});
      }
    }
  }

  // Если есть несколько равноценных ходов, предпочитаем центр и добавляем элемент случайности
  bestMoves.sort((a, b) => {
    const distA = Math.abs(a.r - 2) + Math.abs(a.c - 2);
    const distB = Math.abs(b.r - 2) + Math.abs(b.c - 2);
    return distA - distB;
  });

  const pickIndex = Math.floor(Math.random() * Math.min(3, bestMoves.length));
  return bestMoves[pickIndex];
}

function evaluatePosition(r, c, player) {
  let score = 0;
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]]; // Гор, Верт, Диаг \, Диаг /

  for (const [dr, dc] of dirs) {
    for (let offset = 0; offset < 4; offset++) {
      const startR = r - offset * dr;
      const startC = c - offset * dc;
      
      let valid = true, pCount = 0;
      for (let i = 0; i < 4; i++) {
        const cr = startR + i * dr;
        const cc = startC + i * dc;
        if (cr < 0 || cr >= 5 || cc < 0 || cc >= 5) { valid = false; break; }
        const p = cells[cr][cc].userData.player;
        if (p === player) pCount++;
        else if (p !== null) { valid = false; break; } // Блокировано противником
      }
      
      if (valid) {
        if (pCount === 3) score += 100;  // Почти победа
        else if (pCount === 2) score += 10; // Хорошая позиция
        else if (pCount === 1) score += 1;  // Начало линии
      }
    }
  }
  // Бонус за контроль центра
  score += (2 - Math.abs(r - 2)) + (2 - Math.abs(c - 2));
  return score;
}

function makeAIMove() {
  if (!gameActive) return;
  
  updateStatus("Компьютер думает...", "#aaaaaa");
  isAIThinking = true;

  setTimeout(() => {
    const move = getBestMove();
    if (!move) return;

    const { r, c } = move;
    cells[r][c].userData.player = 'O';
    createO(cells[r][c]);

    if (checkWin('O')) {
      gameActive = false;
      updateStatus("💻 Компьютер победил!", "#00e5ff");
    } else if (isBoardFull()) {
      gameActive = false;
      updateStatus("🤝 Ничья!", "#ffd700");
    } else {
      currentPlayer = 'X';
      updateStatus("Твой ход (✘)", "#ff5252");
    }
    isAIThinking = false;
  }, 600); // Задержка для реалистичности
}

// === УПРАВЛЕНИЕ ===
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

renderer.domElement.addEventListener('click', (e) => {
  if (!gameActive || isAIThinking || currentPlayer !== 'X') return;

  mouse.x = (e.clientX / innerWidth) * 2 - 1;
  mouse.y = -(e.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);
  
  const hits = raycaster.intersectObjects(scene.children);
  const hit = hits.find(h => h.object.userData.isCell);
  
  if (!hit) return;
  const mesh = hit.object;
  if (mesh.userData.player !== null) return;

  // Ход игрока
  mesh.userData.player = 'X';
  createX(mesh);

  if (checkWin('X')) {
    gameActive = false;
    updateStatus("🎉 Ты победил!", "#ff5252");
  } else if (isBoardFull()) {
    gameActive = false;
    updateStatus("🤝 Ничья!", "#ffd700");
  } else {
    currentPlayer = 'O';
    makeAIMove();
  }
});

function updateStatus(text, color) {
  const el = document.getElementById('status');
  el.textContent = text;
  el.style.color = color;
}

window.resetGame = function() {
  for (let x = 0; x < 5; x++) {
    for (let z = 0; z < 5; z++) {
      // Удаляем дочерние объекты (крестики/нолики)
      while(cells[x][z].children.length > 0){ 
        cells[x][z].remove(cells[x][z].children[0]); 
      }
      cells[x][z].userData.player = null;
    }
  }
  currentPlayer = 'X';
  gameActive = true;
  isAIThinking = false;
  updateStatus("Твой ход (✘)", "#ff5252");
};

// === АНИМАЦИЯ ===
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  
  // Легкая анимация парения для всех фигур
  const time = Date.now() * 0.002;
  scene.traverse((child) => {
    if (child.isMesh && child.parent && child.parent.userData.player) {
      // Небольшое пульсирование свечения
      child.material.emissiveIntensity = 0.6 + Math.sin(time + child.position.x) * 0.2;
    }
  });

  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
</script>
</body>
</html>
