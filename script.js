// Difficulty configurations controlling goals, pace, duration, and obstacle rate
const DIFFICULTY_MODES = {
  easy: {
    label: 'Easy',
    goal: 15,
    duration: 35,
    spawnRateMs: 1100,
    obstacleChance: 0.15
  },
  normal: {
    label: 'Normal',
    goal: 20,
    duration: 30,
    spawnRateMs: 900,
    obstacleChance: 0.25
  },
  hard: {
    label: 'Hard',
    goal: 25,
    duration: 25,
    spawnRateMs: 700,
    obstacleChance: 0.35
  }
};

const winningMessages = [
  'Amazing work! You brought clean water!',
  'Well done! You reached the goal!',
  'You did it! Water Quest complete!'
];

const losingMessages = [
  'Time is up. Try again!',
  'Not quite this time. Give it another shot!',
  'Keep going! You can reach the goal next round.'
];

const milestoneMessages = [
  { ratio: 0.25, message: 'Great start! Keep the water flowing!' },
  { ratio: 0.5, message: 'Halfway there!' },
  { ratio: 0.75, message: 'Almost there! Keep going!' },
  { ratio: 1, message: 'Goal reached! Keep collecting for a high score!' }
];

let currentDifficulty = 'normal';
let currentCans = 0;
let gameActive = false;
let spawnInterval;
let timerInterval;
let confettiTimeout;
const triggeredMilestones = new Set();

const SOUND_FILES = {
  collect: 'audio/collect.mp3',
  miss: 'audio/miss.mp3',
  click: 'audio/click.mp3',
  win: 'audio/win.mp3'
};

const soundBank = Object.fromEntries(
  Object.entries(SOUND_FILES).map(([key, src]) => {
    const audio = new Audio(src);
    audio.preload = 'auto';
    return [key, audio];
  })
);

const scoreDisplay = document.getElementById('current-cans');
const goalDisplay = document.getElementById('goal-cans');
const goalTargetText = document.getElementById('goal-target');
const durationTargetText = document.getElementById('duration-target');
const timerDisplay = document.getElementById('timer');
const achievementDisplay = document.getElementById('achievements');
const confettiContainer = document.getElementById('confetti');
const progressTrack = document.querySelector('.progress-track');
const progressFill = document.getElementById('progress-fill');
const startButton = document.getElementById('start-game');
const resetButton = document.getElementById('reset-game');
const difficultyButtons = document.querySelectorAll('.difficulty-btn');
const gameGrid = document.querySelector('.game-grid');

function getActiveMode() {
  return DIFFICULTY_MODES[currentDifficulty];
}

function playSound(key) {
  const baseAudio = soundBank[key];
  if (!baseAudio) return;
  try {
    if (key === 'win') {
      baseAudio.currentTime = 0;
      baseAudio.volume = 0.7;
      baseAudio.play().catch(() => {});
    } else {
      const instance = baseAudio.cloneNode();
      instance.volume = key === 'miss' ? 0.5 : 0.7;
      instance.play().catch(() => {});
    }
  } catch {
    // Ignore playback errors when blocked by browser autoplay policy
  }
}

function stopWinSound() {
  const winAudio = soundBank.win;
  if (!winAudio) return;
  winAudio.pause();
  winAudio.currentTime = 0;
}

// Creates the 3x3 game grid where items will appear
function createGrid() {
  gameGrid.innerHTML = '';
  for (let i = 0; i < 9; i++) {
    const cell = document.createElement('div');
    cell.className = 'grid-cell';
    gameGrid.appendChild(cell);
  }
}

function updateProgressUI() {
  const { goal } = getActiveMode();
  const pct = Math.min(100, Math.round((currentCans / goal) * 100));
  progressFill.style.width = `${pct}%`;
  progressFill.classList.toggle('is-complete', currentCans >= goal);
  progressTrack.setAttribute('aria-valuemax', String(goal));
  progressTrack.setAttribute('aria-valuenow', String(currentCans));
}

function syncModeUI() {
  const mode = getActiveMode();
  goalDisplay.textContent = mode.goal;
  goalTargetText.textContent = mode.goal;
  durationTargetText.textContent = mode.duration;
  timerDisplay.textContent = mode.duration;
  difficultyButtons.forEach(btn => {
    const isSelected = btn.dataset.difficulty === currentDifficulty;
    btn.classList.toggle('is-active', isSelected);
    btn.setAttribute('aria-pressed', String(isSelected));
  });
  updateProgressUI();
}

function setDifficulty(modeKey) {
  if (!DIFFICULTY_MODES[modeKey] || modeKey === currentDifficulty) return;
  currentDifficulty = modeKey;
  resetGame();
}

// Spawns a new item in a random grid cell
function spawnWaterCan() {
  if (!gameActive) return;
  const cells = gameGrid.querySelectorAll('.grid-cell');
  const { obstacleChance } = getActiveMode();

  const uncollectedCan = gameGrid.querySelector('.water-can-wrapper');
  if (uncollectedCan) {
    playSound('miss');
  }

  cells.forEach(cell => {
    const activeItem = cell.querySelector('.water-can-wrapper, .water-obstacle');
    if (activeItem) activeItem.remove();
  });

  const randomCell = cells[Math.floor(Math.random() * cells.length)];

  if (Math.random() < obstacleChance) {
    const obstacleBtn = document.createElement('button');
    obstacleBtn.type = 'button';
    obstacleBtn.className = 'water-obstacle';
    obstacleBtn.setAttribute('aria-label', 'Obstacle: lose 1 point');
    obstacleBtn.textContent = '!';
    randomCell.appendChild(obstacleBtn);
  } else {
    const wrapper = document.createElement('div');
    wrapper.className = 'water-can-wrapper';

    const canBtn = document.createElement('button');
    canBtn.type = 'button';
    canBtn.className = 'water-can';
    canBtn.setAttribute('aria-label', 'Collect water can (+1 point)');

    wrapper.appendChild(canBtn);
    randomCell.appendChild(wrapper);
  }
}

function startGame() {
  if (gameActive) return;
  const mode = getActiveMode();
  gameActive = true;
  currentCans = 0;
  triggeredMilestones.clear();
  scoreDisplay.textContent = currentCans;
  scoreDisplay.classList.remove('score-hit', 'score-pop');
  timerDisplay.textContent = mode.duration;
  achievementDisplay.textContent = '';
  achievementDisplay.classList.remove('win', 'loss', 'milestone', 'milestone-pop');
  startButton.disabled = true;
  startButton.textContent = 'Playing...';
  updateProgressUI();
  createGrid();

  spawnWaterCan();
  spawnInterval = setInterval(spawnWaterCan, mode.spawnRateMs);

  let timeLeft = mode.duration;
  timerInterval = setInterval(() => {
    timeLeft--;
    timerDisplay.textContent = timeLeft;
    if (timeLeft <= 0) endGame();
  }, 1000);
}

function endGame() {
  if (!gameActive) return;
  gameActive = false;
  clearInterval(spawnInterval);
  clearInterval(timerInterval);

  gameGrid.querySelectorAll('.water-can-wrapper, .water-obstacle').forEach(el => el.remove());

  const { goal, label } = getActiveMode();
  const hasWon = currentCans >= goal;
  const messages = hasWon ? winningMessages : losingMessages;
  const picked = messages[Math.floor(Math.random() * messages.length)];

  achievementDisplay.classList.remove('win', 'loss', 'milestone');
  achievementDisplay.textContent = `${picked} (${currentCans}/${goal} on ${label})`;
  achievementDisplay.classList.add(hasWon ? 'win' : 'loss');

  startButton.disabled = false;
  startButton.textContent = 'Play Again';

  if (hasWon) {
    playSound('win');
    showConfetti();
  }
}

function resetGame() {
  gameActive = false;
  clearInterval(spawnInterval);
  clearInterval(timerInterval);
  clearTimeout(confettiTimeout);
  stopWinSound();
  confettiContainer.innerHTML = '';
  currentCans = 0;
  triggeredMilestones.clear();
  scoreDisplay.textContent = currentCans;
  scoreDisplay.classList.remove('score-hit', 'score-pop');
  achievementDisplay.textContent = '';
  achievementDisplay.classList.remove('win', 'loss', 'milestone', 'milestone-pop');
  startButton.disabled = false;
  startButton.textContent = 'Start Game';
  syncModeUI();
  createGrid();
}

function showConfetti() {
  const colors = ['#FFC907', '#2E9DF7', '#8BD1CB', '#159A48'];
  confettiContainer.innerHTML = '';

  for (let index = 0; index < 48; index++) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.backgroundColor = colors[index % colors.length];
    piece.style.setProperty('--fall-delay', `${Math.random() * 0.6}s`);
    piece.style.setProperty('--fall-duration', `${2 + Math.random() * 1.2}s`);
    confettiContainer.appendChild(piece);
  }

  clearTimeout(confettiTimeout);
  confettiTimeout = setTimeout(() => {
    confettiContainer.innerHTML = '';
  }, 3500);
}

function showCellFeedback(cell, isGain) {
  const feedback = document.createElement('span');
  feedback.className = `cell-feedback ${isGain ? 'is-gain' : 'is-loss'}`;
  feedback.textContent = isGain ? '+1' : '-1';

  const stateClass = isGain ? 'cell-collected' : 'cell-hit';
  cell.classList.add(stateClass);
  cell.appendChild(feedback);

  setTimeout(() => {
    feedback.remove();
    cell.classList.remove(stateClass);
  }, 360);
}

function updateMilestoneMessage() {
  const { goal } = getActiveMode();

  for (let i = 0; i < milestoneMessages.length; i++) {
    const milestone = milestoneMessages[i];
    const targetScore = Math.round(goal * milestone.ratio);

    if (currentCans === targetScore && !triggeredMilestones.has(milestone.ratio)) {
      triggeredMilestones.add(milestone.ratio);
      achievementDisplay.classList.remove('win', 'loss', 'milestone-pop');
      void achievementDisplay.offsetWidth;
      achievementDisplay.classList.add('milestone', 'milestone-pop');
      achievementDisplay.textContent = milestone.message;
      break;
    }
  }
}

difficultyButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    playSound('click');
    setDifficulty(btn.dataset.difficulty);
  });
});

startButton.addEventListener('click', () => {
  playSound('click');
  startGame();
});

resetButton.addEventListener('click', () => {
  playSound('click');
  resetGame();
});

// Handle clicks on spawned cans, obstacles, and missed grid cells
gameGrid.addEventListener('click', event => {
  if (!gameActive) return;

  const waterCan = event.target.closest('.water-can');
  const obstacle = event.target.closest('.water-obstacle');
  const cell = event.target.closest('.grid-cell');

  if (!cell) return;

  if (!waterCan && !obstacle) {
    playSound('miss');
    cell.classList.add('cell-hit');
    setTimeout(() => cell.classList.remove('cell-hit'), 220);
    return;
  }

  const isGain = Boolean(waterCan);

  if (waterCan) {
    waterCan.closest('.water-can-wrapper').remove();
  } else {
    obstacle.remove();
  }

  currentCans = Math.max(0, currentCans + (isGain ? 1 : -1));
  scoreDisplay.textContent = currentCans;
  scoreDisplay.classList.remove('score-pop');
  scoreDisplay.classList.toggle('score-hit', !isGain);
  void scoreDisplay.offsetWidth;
  scoreDisplay.classList.add('score-pop');

  updateProgressUI();
  showCellFeedback(cell, isGain);
  playSound(isGain ? 'collect' : 'miss');
  if (isGain) updateMilestoneMessage();
});

// Initialize UI and grid on load
syncModeUI();
createGrid();
