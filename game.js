const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const overlay = document.getElementById('gameOverlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayEyebrow = document.getElementById('overlayEyebrow');
const overlayMessage = document.getElementById('overlayMessage');
const startButton = document.getElementById('startButton');
const resetButton = document.getElementById('resetButton');

const TILE = 48;
const COLS = 15;
const ROWS = 10;
const maps = [
  [
    '###############',
    '#P............#',
    '#.###.........#',
    '#...#....F....#',
    '#...#.#.####..#',
    '#K..#.#.......#',
    '#....#.....O..#',
    '#......F......#',
    '#....E........#',
    '###############',
  ],
  [
    '###############',
    '#P..O.S..F....#',
    '#.###.#####.X.#',
    '#...#K....G.###',
    '###.#.###.O...#',
    '#F..#...#S....#',
    '#.######.###..#',
    '#G...F....K.X.#',
    '#.###.##O.E...#',
    '###############',
  ],
];

let level = 0;
let grid = [];
let player = { x: 1, y: 1, px: 72, py: 72, speed: 175 };
let keys = [];
let encryptedFiles = [];
let obstacles = [];
let guards = [];
let switches = [];
let gates = [];
let exitCell = { x: 9, y: 9 };
let collected = 0;
let collectedFiles = 0;
let lives = 3;
let score = 0;
let puzzleScore = 0;
let puzzleStreak = 0;
let puzzleAttempts = 0;
const PUZZLE_MAX_ATTEMPTS = 3;
let running = false;
const LEVEL_TIME_SECONDS = 300;
const LEVEL_TWO_TIME_SECONDS = 240;
let timeRemainingSeconds = LEVEL_TIME_SECONDS;
let timerExpired = false;
let pulse = 0;
let invulnerable = 0;
let lastTime = 0;
let guardTick = 0;
const movementKeys = new Set();
const PLAYER_RADIUS = 11;
let activeCipherFile = null;

const cipherPuzzles = [
  { mode: 'decrypt', shift: 3, plaintext: 'HELLO', value: 'KHOOR' },
  { mode: 'decrypt', shift: 3, plaintext: 'VAULT', value: 'YDXOW' },
  { mode: 'decrypt', shift: 5, plaintext: 'SHIELD', value: 'XMNJQI' },
  { mode: 'encrypt', shift: 7, plaintext: 'CIPHER', value: 'JPWOLY' },
  { mode: 'encrypt', shift: 5, plaintext: 'ACCESS', value: 'FHHJXX' },
];

function caesarCipher(text, shift, direction) {
  const normalizedShift = ((direction * shift) % 26 + 26) % 26;
  return text.toUpperCase().replace(/[A-Z]/g, (character) => {
    const alphabetIndex = character.charCodeAt(0) - 65;
    return String.fromCharCode(((alphabetIndex + normalizedShift) % 26) + 65);
  });
}

function normalizeCipherAnswer(value) {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

function getCipherExpectedAnswer(puzzle) {
  if (puzzle.mode === 'decrypt') return normalizeCipherAnswer(puzzle.plaintext);
  return normalizeCipherAnswer(caesarCipher(puzzle.plaintext, puzzle.shift, 1));
}

function updatePuzzleAttemptDisplay(file = activeCipherFile) {
  const attemptsUsed = file?.attemptsUsed || 0;
  const remaining = Math.max(0, PUZZLE_MAX_ATTEMPTS - attemptsUsed);
  const value = document.getElementById('puzzleAttemptsValue');
  const pips = document.getElementById('attemptPips');
  if (value) value.textContent = `${remaining} / ${PUZZLE_MAX_ATTEMPTS}`;
  if (!pips) return;
  pips.innerHTML = '';
  for (let index = 0; index < PUZZLE_MAX_ATTEMPTS; index += 1) {
    const pip = document.createElement('i');
    if (index >= remaining) pip.className = 'used';
    pips.appendChild(pip);
  }
}

function scoreSolvedPuzzle(puzzle) {
  puzzleAttempts = 0;
  puzzleStreak += 1;
  const basePoints = puzzle.mode === 'decrypt' ? 500 : 600;
  const streakBonus = Math.min((puzzleStreak - 1) * 100, 300);
  const points = basePoints + streakBonus;
  puzzleScore += points;
  score += points;
  return { points, streakBonus };
}

function loadLevel() {
  movementKeys.clear();
  grid = maps[level].map((row) => row.split(''));
  keys = [];
  encryptedFiles = [];
  obstacles = [];
  guards = [];
  switches = [];
  gates = [];
  collected = 0;
  collectedFiles = 0;
  pulse = 0;
  invulnerable = 0;

  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (grid[y][x] === 'P') {
        player = { x, y };
        player.px = x * TILE + TILE / 2;
        player.py = y * TILE + TILE / 2;
        player.speed = 175;
        grid[y][x] = '.';
      } else if (grid[y][x] === 'K') {
        keys.push({ x, y });
        grid[y][x] = '.';
      } else if (grid[y][x] === 'F') {
        const availablePuzzles = level === 0
          ? cipherPuzzles.slice(0, 2)
          : cipherPuzzles.slice(2);
        encryptedFiles.push({
          x,
          y,
          puzzle: availablePuzzles[encryptedFiles.length % availablePuzzles.length],
          solved: false,
          attemptsUsed: 0,
          locked: false,
        });
        grid[y][x] = '.';
      } else if (grid[y][x] === 'O') {
        obstacles.push({ x, y });
        grid[y][x] = '#';
      } else if (grid[y][x] === 'G') {
        guards.push({ x, y, dx: 1, dy: 0, phase: 0 });
      } else if (grid[y][x] === 'S' && level === 1) {
        switches.push({ x, y, active: false });
        grid[y][x] = '.';
      } else if (grid[y][x] === 'X' && level === 1) {
        gates.push({ x, y, open: false });
        grid[y][x] = 'X';
      } else if (grid[y][x] === 'E') {
        exitCell = { x, y };
      }
    }
  }
  updateHud();
}

function resetGame(fullReset = true) {
  level = 0;
  if (fullReset) {
    lives = 3;
    score = 0;
    puzzleScore = 0;
    puzzleStreak = 0;
    puzzleAttempts = 0;
  }
  activeCipherFile = null;
  pulse = 0;
  invulnerable = 0;
  lastTime = 0;
  guardTick = 0;
  movementKeys.clear();
  collected = 0;
  collectedFiles = 0;
  timerExpired = false;
  document.getElementById('cipherPanel').hidden = true;
  document.getElementById('cipherAnswer').disabled = false;
  document.getElementById('cipherAnswer').value = '';
  document.getElementById('warningText').textContent = 'GUIDED ROUTE ACTIVE';
  resetTimer();
  loadLevel();
  running = false;
  showOverlay('GUIDED LEVEL // EASY MODE', 'ENTER THE VAULT', 'Follow the cyan route, collect the key, solve two Caesar puzzles, then reach the exit.', 'START GAME');
  draw();
}

function showOverlay(eyebrow, title, message, button) {
  overlayEyebrow.textContent = eyebrow;
  overlayTitle.textContent = title;
  overlayMessage.textContent = message;
  startButton.textContent = button;
  overlay.setAttribute('aria-live', 'assertive');
  const instructions = document.getElementById('instructionPanel');
  const introControls = document.querySelector('.intro-controls');
  const isIntro = title === 'ENTER THE VAULT';
  instructions.classList.toggle('hidden', !isIntro);
  introControls.classList.toggle('hidden', !isIntro);
  document.getElementById('cipherPanel').hidden = true;
  startButton.hidden = false;
  overlay.classList.remove('hidden');
}

function showCipherPuzzle(file) {
  if (file.locked) return;
  activeCipherFile = file;
  running = false;
  movementKeys.clear();

  overlayEyebrow.textContent = 'ENCRYPTED FILE DETECTED';
  overlayTitle.textContent = 'CAESAR CIPHER';
  overlayMessage.textContent =
    file.puzzle.mode === 'decrypt'
      ? 'Decrypt the ciphertext by reversing the Caesar shift.'
      : 'Encrypt the plaintext using the Caesar shift.';

  const cipherPanel = document.getElementById('cipherPanel');
  document.getElementById('cipherMode').textContent =
    file.puzzle.mode === 'decrypt' ? 'DECRYPTION PUZZLE' : 'ENCRYPTION PUZZLE';
  document.getElementById('cipherShift').textContent = `SHIFT +${file.puzzle.shift}`;
  document.getElementById('cipherValue').textContent =
    file.puzzle.mode === 'decrypt'
      ? file.puzzle.value
      : file.puzzle.plaintext;
  document.getElementById('cipherAnswer').value = '';
  document.getElementById('cipherFeedback').textContent =
    file.puzzle.mode === 'decrypt'
      ? `Ciphertext: ${file.puzzle.value}`
      : `Plaintext: ${file.puzzle.plaintext}`;
  document.getElementById('cipherFeedback').className = 'cipher-feedback';

  const instructions = document.getElementById('instructionPanel');
  const introControls = document.querySelector('.intro-controls');
  instructions.classList.add('hidden');
  introControls.classList.add('hidden');
  cipherPanel.hidden = false;
  startButton.hidden = true;
  overlay.classList.remove('hidden');
  updatePuzzleAttemptDisplay(file);
  document.getElementById('cipherAnswer').focus();
}

function startGame() {
  overlay.classList.add('hidden');
  movementKeys.clear();
  if (timerExpired) resetTimer();
  running = true;
  canvas.focus();
  lastTime = performance.now();
  requestAnimationFrame(loop);
}

function triggerLevelWin(eyebrow, title, message, button) {
  running = false;
  movementKeys.clear();
  timerExpired = false;
  updateHud();
  showOverlay(eyebrow, title, message, button);
}

function triggerGameWin(eyebrow, title, message, button) {
  running = false;
  movementKeys.clear();
  timerExpired = false;
  updateHud();
  showOverlay(eyebrow, title, message, button);
}

function triggerGameLoss(eyebrow, title, message) {
  running = false;
  movementKeys.clear();
  lives = 0;
  updateHud();
  showOverlay(eyebrow, title, message, 'RETRY');
}

function updateHud() {
  document.getElementById('levelValue').textContent = String(level + 1).padStart(2, '0');
  document.getElementById('scoreValue').textContent = String(score).padStart(4, '0');
  document.getElementById('livesValue').textContent = String(lives);
  const uplinksRemaining = document.getElementById('uplinksRemainingValue');
  if (uplinksRemaining) uplinksRemaining.textContent = String(lives);
  const filesRemaining = document.getElementById('filesRemainingValue');
  if (filesRemaining) filesRemaining.textContent =
    String(Math.max(0, encryptedFiles.length - collectedFiles));
  updatePuzzleAttemptDisplay();
  document.getElementById('puzzleScoreValue').textContent = String(puzzleScore).padStart(4, '0');
  updateTimerDisplay();
  document.getElementById('keyCount').textContent = `${collected}/${keys.length}`;
  document.getElementById('objectiveText').textContent =
    level === 0
      ? `GUIDED: ${encryptedFiles.length - collectedFiles} FILES · ${keys.length - collected} KEY`
      : `HARD: ${encryptedFiles.length - collectedFiles} FILES · ${keys.length - collected} KEYS`;
  const slots = document.getElementById('keySlots');
  slots.innerHTML = '';
  for (let i = 0; i < keys.length; i += 1) {
    const slot = document.createElement('div');
    slot.className = `key-slot${i < collected ? ' active' : ''}`;
    slot.textContent = i < collected ? '✓' : '◆';
    slots.appendChild(slot);
  }
  document.getElementById('statusText').textContent = running ? 'SYSTEM ACTIVE' : 'SYSTEM STANDBY';
}

function resetTimer() {
  timeRemainingSeconds = level === 1
    ? LEVEL_TWO_TIME_SECONDS
    : LEVEL_TIME_SECONDS;
  timerExpired = false;
  updateTimerDisplay();
}

function updateTimerDisplay() {
  const timerValue = document.getElementById('timerValue');
  const timerStat = document.getElementById('timerStat');
  if (!timerValue || !timerStat) return;
  const safeSeconds = Math.max(0, Math.ceil(timeRemainingSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  timerValue.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  timerStat.classList.toggle('critical', safeSeconds <= 30);
}

function expireTimer() {
  if (timerExpired) return;
  timerExpired = true;
  running = false;
  movementKeys.clear();
  lives = 0;
  updateHud();
  showOverlay(
    'MISSION FAILED',
    'TIME EXPIRED',
    `The vault security window closed. Final score: ${score}.`,
    'RETRY',
  );
}

function isOpen(x, y) {
  return y >= 0 && y < ROWS && x >= 0 && x < COLS &&
    grid[y][x] !== '#' && grid[y][x] !== 'X';
}

function activateNearbySwitch() {
  if (level !== 1) return false;
  for (const switchNode of switches) {
    const switchX = switchNode.x * TILE + TILE / 2;
    const switchY = switchNode.y * TILE + TILE / 2;
    if (Math.hypot(player.px - switchX, player.py - switchY) <= 58) {
      if (switchNode.active) {
        document.getElementById('warningText').textContent = 'GATE SWITCH ALREADY ACTIVE';
        return true;
      }
      switchNode.active = true;
      for (const gate of gates) {
        gate.open = true;
        grid[gate.y][gate.x] = '.';
      }
      document.getElementById('warningText').textContent = 'GATE SWITCHES ACTIVATED';
      score += 300;
      updateHud();
      return true;
    }
  }
  return false;
}

function circleHitsSolidTile(px, py, tileX, tileY) {
  const left = tileX * TILE;
  const top = tileY * TILE;
  const right = left + TILE;
  const bottom = top + TILE;
  const closestX = Math.max(left, Math.min(px, right));
  const closestY = Math.max(top, Math.min(py, bottom));
  const deltaX = px - closestX;
  const deltaY = py - closestY;
  return deltaX * deltaX + deltaY * deltaY < PLAYER_RADIUS * PLAYER_RADIUS;
}

function canOccupy(px, py) {
  const minTileX = Math.floor((px - PLAYER_RADIUS) / TILE);
  const maxTileX = Math.floor((px + PLAYER_RADIUS) / TILE);
  const minTileY = Math.floor((py - PLAYER_RADIUS) / TILE);
  const maxTileY = Math.floor((py + PLAYER_RADIUS) / TILE);

  for (let tileY = minTileY; tileY <= maxTileY; tileY += 1) {
    for (let tileX = minTileX; tileX <= maxTileX; tileX += 1) {
      if (!isOpen(tileX, tileY)) {
        if (circleHitsSolidTile(px, py, tileX, tileY)) return false;
      }
    }
  }
  return true;
}

function updatePlayer(deltaSeconds) {
  if (!running) return;

  let dx = 0;
  let dy = 0;
  if (movementKeys.has('left')) dx -= 1;
  if (movementKeys.has('right')) dx += 1;
  if (movementKeys.has('up')) dy -= 1;
  if (movementKeys.has('down')) dy += 1;

  if (dx === 0 && dy === 0) return;
  if (dx !== 0 && dy !== 0) {
    dx *= Math.SQRT1_2;
    dy *= Math.SQRT1_2;
  }

  const distance = player.speed * deltaSeconds;
  const stepCount = Math.max(1, Math.ceil(distance / (PLAYER_RADIUS * 0.5)));
  const stepDistance = distance / stepCount;

  for (let step = 0; step < stepCount; step += 1) {
    const nextX = player.px + dx * stepDistance;
    if (canOccupy(nextX, player.py)) player.px = nextX;
    else break;
  }

  for (let step = 0; step < stepCount; step += 1) {
    const nextY = player.py + dy * stepDistance;
    if (canOccupy(player.px, nextY)) player.py = nextY;
    else break;
  }

  collectEncryptedFile();

  const nextTileX = Math.floor(player.px / TILE);
  const nextTileY = Math.floor(player.py / TILE);
  if (player.x !== nextTileX || player.y !== nextTileY) {
    player.x = nextTileX;
    player.y = nextTileY;
    collectKey();
    collectEncryptedFile();
    checkHazards();
    checkExit();
  }
}

function collectKey() {
  const keyIndex = keys.findIndex((key) => key.x === player.x && key.y === player.y && !key.collected);
  if (keyIndex >= 0) {
    keys[keyIndex].collected = true;
    collected += 1;
    score += 250;
    updateHud();
  }
}

function collectEncryptedFile() {
  const fileIndex = encryptedFiles.findIndex((file) => {
    if (file.collected || file.locked) return false;
    const fileX = file.x * TILE + TILE / 2;
    const fileY = file.y * TILE + TILE / 2;
    const deltaX = player.px - fileX;
    const deltaY = player.py - fileY;
    return Math.hypot(deltaX, deltaY) <= 58;
  });
  if (fileIndex >= 0) {
    showCipherPuzzle(encryptedFiles[fileIndex]);
  }
}

function checkHazards() {
  if (invulnerable > 0) return;
  if (guards.some((guard) => guard.x === player.x && guard.y === player.y)) {
    lives -= 1;
    invulnerable = 1800;
    score = Math.max(0, score - 100);
    updateHud();
    if (lives <= 0) {
      triggerGameLoss(
        'CONNECTION LOST',
        'UPLINK FAILED',
        `Security terminated the final uplink. Final score: ${score}.`,
      );
    } else {
      loadLevel();
      updateHud();
    }
  }
}

function checkExit() {
  if (player.x !== exitCell.x || player.y !== exitCell.y) return;
  if (collected < keys.length || collectedFiles < encryptedFiles.length) {
    document.getElementById('warningText').textContent = 'CORE LOCKED: DATA INCOMPLETE';
    return;
  }
  score += 1000 + lives * 200;
  running = false;
  updateHud();
  if (level === 0) {
    triggerLevelWin(
      'LEVEL 1 COMPLETE',
      'VAULT SECURED',
      `Guided level complete. Total score: ${score}.`,
      'ENTER LEVEL 2',
    );
  } else {
    triggerGameWin(
      'ALL VAULTS SECURED',
      'MISSION COMPLETE',
      `Level 2 complete. Final score: ${score}.`,
      'PLAY AGAIN',
    );
  }
}

function moveGuards() {
  guardTick += 1;
  const guardInterval = level === 1 ? 5 : 7;
  if (guardTick % guardInterval !== 0) return;
  for (const guard of guards) {
    let nx = guard.x + guard.dx;
    let ny = guard.y + guard.dy;
    if (!isOpen(nx, ny)) {
      if (guard.dx !== 0) {
        guard.dx = 0;
        guard.dy = guard.phase % 2 === 0 ? 1 : -1;
      } else {
        guard.dy = 0;
        guard.dx = guard.phase % 2 === 0 ? 1 : -1;
      }
      guard.phase += 1;
      nx = guard.x + guard.dx;
      ny = guard.y + guard.dy;
    }
    if (isOpen(nx, ny)) {
      guard.x = nx;
      guard.y = ny;
    }
  }
  checkHazards();
  draw();
}

function loop(time) {
  if (!running) return;
  const delta = time - lastTime;
  lastTime = time;
  timeRemainingSeconds -= delta / 1000;
  if (timeRemainingSeconds <= 0) {
    timeRemainingSeconds = 0;
    updateTimerDisplay();
    expireTimer();
    return;
  }
  updateTimerDisplay();
  if (invulnerable > 0) invulnerable -= delta;
  if (pulse > 0) pulse -= delta;
  updatePlayer(delta / 1000);
  moveGuards();
  draw();
  requestAnimationFrame(loop);
}

function drawFloor(x, y) {
  ctx.fillStyle = (x + y) % 2 ? '#0b2025' : '#0d252a';
  ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
  ctx.strokeStyle = 'rgba(102, 244, 255, 0.07)';
  ctx.strokeRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#071216';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (grid[y][x] === '#') {
        ctx.fillStyle = '#10272c';
        ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        ctx.strokeStyle = 'rgba(102, 244, 255, 0.16)';
        ctx.strokeRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
        ctx.fillStyle = 'rgba(102, 244, 255, 0.09)';
        ctx.fillRect(x * TILE + 7, y * TILE + 7, TILE - 14, 3);
      } else {
        drawFloor(x, y);
      }
    }
  }

  drawExit();

  for (const key of keys) {
    if (!key.collected) drawKey(key.x, key.y);
  }
  for (const switchNode of switches) drawSwitch(switchNode);
  for (const gate of gates) drawGate(gate);
  for (const file of encryptedFiles) {
    if (!file.collected) drawEncryptedFile(file.x, file.y);
  }
  drawCipherProximityHint();
  drawGuidedRoute();
  for (const obstacle of obstacles) drawObstacle(obstacle.x, obstacle.y);
  for (const guard of guards) drawGuard(guard.x, guard.y);
  drawPlayer();

  if (pulse > 0) {
    ctx.beginPath();
    ctx.arc(player.px, player.py, 8 + (500 - pulse) / 8, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(102, 244, 255, ${pulse / 500})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawExit() {
  const cx = exitCell.x * TILE + TILE / 2;
  const cy = exitCell.y * TILE + TILE / 2;
  const locked = collected < keys.length;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = locked ? '#ff9e62' : '#66f4ff';
  ctx.fillStyle = locked ? 'rgba(255, 158, 98, 0.12)' : 'rgba(102, 244, 255, 0.12)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-9, 2); ctx.lineTo(9, 2);
  ctx.moveTo(0, 2); ctx.lineTo(0, 12);
  ctx.stroke();
  ctx.restore();
}

function drawKey(x, y) {
  const cx = x * TILE + TILE / 2;
  const cy = y * TILE + TILE / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.shadowColor = '#66f4ff';
  ctx.shadowBlur = 12;
  ctx.strokeStyle = '#66f4ff';
  ctx.fillStyle = '#66f4ff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(-5, -3, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillRect(1, -5, 13, 4);
  ctx.fillRect(8, -5, 4, 10);
  ctx.restore();
}

function drawEncryptedFile(x, y) {
  const cx = x * TILE + TILE / 2;
  const cy = y * TILE + TILE / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.shadowColor = '#65ffbe';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#07161a';
  ctx.strokeStyle = '#65ffbe';
  ctx.lineWidth = 2;
  ctx.fillRect(-11, -14, 22, 28);
  ctx.strokeRect(-11, -14, 22, 28);
  ctx.fillStyle = '#65ffbe';
  ctx.fillRect(-6, -8, 12, 2);
  ctx.fillRect(-6, -3, 8, 2);
  ctx.fillRect(-6, 2, 12, 2);
  ctx.restore();
}

function drawCipherProximityHint() {
  for (const file of encryptedFiles) {
    if (file.collected) continue;
    const fileX = file.x * TILE + TILE / 2;
    const fileY = file.y * TILE + TILE / 2;
    const distance = Math.hypot(player.px - fileX, player.py - fileY);
    if (distance > 58) continue;

    ctx.save();
    ctx.beginPath();
    ctx.arc(fileX, fileY, 30, 0, Math.PI * 2);
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(101, 255, 190, 0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}

function drawGuidedRoute() {
  let target = null;
  const remainingKey = keys.find((key) => !key.collected);
  const remainingFile = encryptedFiles.find((file) => !file.collected);

  if (remainingKey) target = remainingKey;
  else if (remainingFile) target = remainingFile;
  else target = exitCell;

  const targetX = target.x * TILE + TILE / 2;
  const targetY = target.y * TILE + TILE / 2;
  ctx.save();
  ctx.beginPath();
  ctx.setLineDash([8, 10]);
  ctx.moveTo(player.px, player.py);
  ctx.lineTo(targetX, targetY);
  ctx.strokeStyle = 'rgba(102, 244, 255, 0.42)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(targetX, targetY, 24, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(102, 244, 255, 0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawSwitch(switchNode) {
  const cx = switchNode.x * TILE + TILE / 2;
  const cy = switchNode.y * TILE + TILE / 2;
  const nearby = level === 1 &&
    Math.hypot(player.px - cx, player.py - cy) <= 58;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = switchNode.active ? '#65ffbe' : '#ffb45c';
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = nearby ? 18 : 8;
  ctx.beginPath();
  ctx.arc(0, 0, nearby ? 13 : 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#07161a';
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (nearby) drawInteractionPrompt(cx, cy - 28, 'PRESS E');
}

function drawGate(gate) {
  if (gate.open) return;
  const cx = gate.x * TILE;
  const cy = gate.y * TILE;
  ctx.save();
  ctx.fillStyle = '#4a2030';
  ctx.fillRect(cx + 4, cy + 3, TILE - 8, TILE - 6);
  ctx.strokeStyle = '#ff6688';
  ctx.lineWidth = 3;
  ctx.strokeRect(cx + 8, cy + 7, TILE - 16, TILE - 14);
  ctx.beginPath();
  ctx.moveTo(cx + 10, cy + 10);
  ctx.lineTo(cx + TILE - 10, cy + TILE - 10);
  ctx.moveTo(cx + TILE - 10, cy + 10);
  ctx.lineTo(cx + 10, cy + TILE - 10);
  ctx.stroke();
  ctx.restore();
}

function drawInteractionPrompt(x, y, label) {
  ctx.save();
  ctx.font = '800 9px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(label).width + 14;
  ctx.fillStyle = 'rgba(4, 16, 19, 0.96)';
  ctx.fillRect(x - width / 2, y - 10, width, 20);
  ctx.strokeStyle = '#65ffbe';
  ctx.strokeRect(x - width / 2, y - 10, width, 20);
  ctx.fillStyle = '#d8fcff';
  ctx.fillText(label, x, y);
  ctx.restore();
}

function drawObstacle(x, y) {
  const cx = x * TILE;
  const cy = y * TILE;
  ctx.save();
  ctx.fillStyle = '#1a363b';
  ctx.fillRect(cx + 5, cy + 5, TILE - 10, TILE - 10);
  ctx.strokeStyle = '#ff9e62';
  ctx.lineWidth = 2;
  ctx.strokeRect(cx + 9, cy + 9, TILE - 18, TILE - 18);
  ctx.beginPath();
  ctx.moveTo(cx + 10, cy + 10);
  ctx.lineTo(cx + TILE - 10, cy + TILE - 10);
  ctx.moveTo(cx + TILE - 10, cy + 10);
  ctx.lineTo(cx + 10, cy + TILE - 10);
  ctx.stroke();
  ctx.restore();
}

function drawGuard(x, y) {
  const cx = x * TILE + TILE / 2;
  const cy = y * TILE + TILE / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.shadowColor = '#ff9e62';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#ff9e62';
  ctx.beginPath();
  ctx.moveTo(0, -16); ctx.lineTo(13, -5); ctx.lineTo(10, 14); ctx.lineTo(-10, 14); ctx.lineTo(-13, -5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#4b2819';
  ctx.fillRect(-7, -5, 14, 5);
  ctx.restore();
}

function drawPlayer() {
  const cx = player.px;
  const cy = player.py;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = invulnerable > 0 && Math.floor(invulnerable / 150) % 2 ? 0.35 : 1;
  ctx.shadowColor = '#66f4ff';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#d5fdff';
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#087b96';
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const keyDirections = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  w: [0, -1],
  s: [0, 1],
  a: [-1, 0],
  d: [1, 0],
};

window.addEventListener('keydown', (event) => {
  const target = event.target;
  const isTyping =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target?.isContentEditable;

  if (isTyping) {
    movementKeys.clear();
    return;
  }

  if (!running) {
    movementKeys.clear();
  }

  if (!running) return;

  if (event.key.toLowerCase() === 'e') {
    event.preventDefault();
    activateNearbySwitch();
  }
  const key = event.key.toLowerCase();
  const direction = keyDirections[key] || keyDirections[event.key];
  if (direction) {
    event.preventDefault();
    const action = direction[0] < 0 ? 'left' : direction[0] > 0 ? 'right' : direction[1] < 0 ? 'up' : 'down';
    movementKeys.add(action);
  }
  if (event.code === 'Space') {
    event.preventDefault();
    if (running) {
      pulse = 500;
      draw();
    }
  }
});

window.addEventListener('keyup', (event) => {
  const target = event.target;
  const isTyping =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target?.isContentEditable;

  if (isTyping) return;

  const key = event.key.toLowerCase();
  const direction = keyDirections[key] || keyDirections[event.key];
  if (!direction) return;
  event.preventDefault();
  const action = direction[0] < 0 ? 'left' : direction[0] > 0 ? 'right' : direction[1] < 0 ? 'up' : 'down';
  movementKeys.delete(action);
});

startButton.addEventListener('click', () => {
  if (overlayTitle.textContent === 'VAULT SECURED') {
    level = 1;
    lives = 3;
    resetTimer();
    loadLevel();
  } else if (overlayTitle.textContent === 'MISSION COMPLETE') {
    level = 0;
    lives = 3;
    score = 0;
    puzzleScore = 0;
    puzzleStreak = 0;
    puzzleAttempts = 0;
    resetTimer();
    loadLevel();
  } else if (overlayTitle.textContent === 'UPLINK FAILED') {
    lives = 3;
    score = 0;
    resetTimer();
    loadLevel();
  } else if (overlayTitle.textContent === 'TIME EXPIRED') {
    lives = 3;
    score = 0;
    puzzleScore = 0;
    puzzleStreak = 0;
    puzzleAttempts = 0;
    resetTimer();
    loadLevel();
  }
  startGame();
});

resetButton.addEventListener('click', () => resetGame(true));

document.getElementById('cipherPanel').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!activeCipherFile || activeCipherFile.solved) return;

  const answer = normalizeCipherAnswer(
    document.getElementById('cipherAnswer').value,
  );
  const puzzle = activeCipherFile.puzzle;
  const expected = getCipherExpectedAnswer(puzzle);

  const feedback = document.getElementById('cipherFeedback');
  if (answer !== expected) {
    puzzleAttempts += 1;
    activeCipherFile.attemptsUsed += 1;
    puzzleStreak = 0;
    const attemptsLeft = PUZZLE_MAX_ATTEMPTS - activeCipherFile.attemptsUsed;
    feedback.textContent = attemptsLeft > 0
      ? `ACCESS DENIED — ${attemptsLeft} ATTEMPT${attemptsLeft === 1 ? '' : 'S'} LEFT`
      : 'PUZZLE LOCKED — NO ATTEMPTS REMAIN';
    feedback.className = 'cipher-feedback error';
    updatePuzzleAttemptDisplay(activeCipherFile);
    if (attemptsLeft <= 0) {
      activeCipherFile.locked = true;
      lives = Math.max(0, lives - 1);
      updateHud();
      document.getElementById('cipherAnswer').disabled = true;
      setTimeout(() => {
        document.getElementById('cipherPanel').hidden = true;
        startButton.hidden = false;
        overlay.classList.add('hidden');
        document.getElementById('cipherAnswer').disabled = false;
        document.getElementById('cipherAnswer').blur();
        activeCipherFile = null;
        if (lives <= 0) {
          triggerGameLoss(
            'CONNECTION LOST',
            'UPLINK FAILED',
            `No uplinks remain after repeated puzzle failures. Final score: ${score}.`,
          );
        } else {
          running = true;
          movementKeys.clear();
          canvas.focus();
          lastTime = performance.now();
          requestAnimationFrame(loop);
        }
      }, 900);
      return;
    }
    document.getElementById('cipherAnswer').select();
    return;
  }

  const reward = scoreSolvedPuzzle(puzzle);
  const streakText = puzzleStreak > 1 ? ` | STREAK x${puzzleStreak}` : '';
  feedback.textContent =
    `KEY ACCEPTED — +${reward.points} PTS${reward.streakBonus ? ` (+${reward.streakBonus} BONUS)` : ''}${streakText}`;
  feedback.className = 'cipher-feedback success';
  activeCipherFile.solved = true;
  activeCipherFile.collected = true;
  collectedFiles += 1;
  updateHud();

  document.getElementById('cipherPanel').hidden = true;
  startButton.hidden = false;
  overlay.classList.add('hidden');
  document.getElementById('cipherAnswer').blur();
  activeCipherFile = null;
  running = true;
  movementKeys.clear();
  canvas.focus();
  lastTime = performance.now();
  requestAnimationFrame(loop);
});

document.querySelectorAll('[data-direction]').forEach((button) => {
  const action = button.dataset.direction;
  const stop = (event) => {
    event.preventDefault();
    movementKeys.delete(action);
  };
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    movementKeys.add(action);
  });
  button.addEventListener('pointerup', stop);
  button.addEventListener('pointercancel', stop);
  button.addEventListener('pointerleave', stop);
});

document.getElementById('pulseButton').addEventListener('click', () => {
  if (!running) return;
  pulse = 500;
  draw();
});

loadLevel();
draw();

if (window.location.hostname === '127.0.0.1') {
  let observedResetNonce = 0;
  setInterval(async () => {
    try {
      const response = await fetch('./api/status', { cache: 'no-store' });
      if (!response.ok) return;
      const status = await response.json();
      if (status.resetNonce !== observedResetNonce) {
        observedResetNonce = status.resetNonce;
        if (observedResetNonce > 0) resetGame(true);
      }
    } catch {
      // The canvas reset endpoint is optional outside the Copilot runtime.
    }
  }, 500);
}
