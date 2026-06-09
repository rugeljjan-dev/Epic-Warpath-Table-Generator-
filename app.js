// State and Configurations
let rows = 24;
let cols = 24;
const tileSize = 48; // flat-to-flat distance of hex in pixels (2 inches, 24px = 1 inch)
const hexRadius = tileSize / Math.sqrt(3); // distance from center to pointy vertex
const H = 1.5 * hexRadius; // vertical distance between adjacent rows
const W = tileSize;       // horizontal distance between adjacent columns

// Board Data
let tileGrid = []; // 2D array of { type, subType }
let obstacles = {}; // Dictionary of "r1,c1_r2,c2": obstacleType ('linear' | null)

// Viewport Zoom and Pan
let viewport = {
  x: 0,
  y: 0,
  zoom: 1.0
};

// UI and Interactivity State
let activeBrush = 'select'; // 'select', 'open', 'difficult', 'impassable', 'building', 'ruin', 'linear', 'eraser'
let hoveredCell = { r: -1, c: -1 };
let hoveredEdge = null; // { key, r1, c1, r2, c2 }
let activeTheme = 'industrial'; // 'industrial', 'ruins', 'alien', 'rural'
let selectedDeployment = 'none'; // 'none', 'battleline', 'spearhead', 'search_destroy', 'refused_flank'
let densities = {
  difficult: 0.20,
  impassable: 0.08,
  buildings: 0.06,
  linear: 0.15
};

// Touch / Mouse dragging state
let dragState = {
  isDragging: false,
  startX: 0,
  startY: 0,
  viewX: 0,
  viewY: 0,
  hasDragged: false,
  isPainting: false
};

// Selected Feature Info for Rules HUD
let selectedFeature = null; // { type: 'tile'|'edge', value: string, r, c, r2, c2, key }

// Canvas DOM references
let canvas, ctx, container;

// Theme Visual Styling Definitions
const THEMES = {
  industrial: {
    name: "Industrial Wasteland",
    bg: "#0c0e12",
    grid: "rgba(0, 242, 254, 0.12)",
    gridActive: "rgba(0, 242, 254, 0.4)",
    open: { fill: "#11151d", stroke: "#18202d" },
    difficult: { fill: "#1c222e", stroke: "#2b3648", accent: "#fbbf24", label: "Industrial Scrap / Pipes" },
    impassable: { fill: "#271b1e", stroke: "#3f252a", accent: "#ef4444", label: "Smelting Vat / Generator" },
    building: { fill: "#1b253c", stroke: "#31456c", accent: "#00f2fe", label: "Armored Command Outpost" },
    ruin: { fill: "#151b26", stroke: "#26354d", accent: "#0284c7", label: "Shattered Platform Ruins" },
    linear: { color: "#f97316", style: "pipe", label: "Conduit Pipes" }
  },
  ruins: {
    name: "Ruined City Grid",
    bg: "#0d0d0d",
    grid: "rgba(255, 255, 255, 0.08)",
    gridActive: "rgba(255, 255, 255, 0.3)",
    open: { fill: "#151515", stroke: "#222" },
    difficult: { fill: "#242424", stroke: "#333", accent: "#94a3b8", label: "Debris Field / Craters" },
    impassable: { fill: "#1c1214", stroke: "#31181c", accent: "#f43f5e", label: "Collapsed Highrise Core" },
    building: { fill: "#1b212c", stroke: "#2d374a", accent: "#38bdf8", label: "Intact Concrete Blockhouse" },
    ruin: { fill: "#1a1a1a", stroke: "#2e2e2e", accent: "#64748b", label: "Crumbling Wall Footprints" },
    linear: { color: "#a1a1aa", style: "wall", label: "Barricades / Razorwire" }
  },
  alien: {
    name: "Xenos Shardworld",
    bg: "#0a0712",
    grid: "rgba(0, 255, 135, 0.12)",
    gridActive: "rgba(0, 255, 135, 0.4)",
    open: { fill: "#120d20", stroke: "#1c1430" },
    difficult: { fill: "#1d1233", stroke: "#321d59", accent: "#a855f7", label: "Spore Woods / Crystal Shards" },
    impassable: { fill: "#08201a", stroke: "#0f3e33", accent: "#10b981", label: "Acid Pools / Giant Spire" },
    building: { fill: "#200b2c", stroke: "#3f1456", accent: "#f43f5e", label: "Xenos Monolith / Spire" },
    ruin: { fill: "#141026", stroke: "#261f47", accent: "#8b5cf6", label: "Ancient Obelisk Rubble" },
    linear: { color: "#00ff87", style: "laser", label: "Plasma Force Walls" }
  },
  rural: {
    name: "Rural Outskirts",
    bg: "#080f08",
    grid: "rgba(101, 163, 13, 0.1)",
    gridActive: "rgba(101, 163, 13, 0.35)",
    open: { fill: "#111c0f", stroke: "#192a16" },
    difficult: { fill: "#182c16", stroke: "#274824", accent: "#22c55e", label: "Dense Copse of Trees / Marsh" },
    impassable: { fill: "#22221b", stroke: "#38382c", accent: "#a1a1aa", label: "Rocky Cliffs / Deep Water" },
    building: { fill: "#1a2c3a", stroke: "#2c485e", accent: "#f59e0b", label: "Fortified Bunker / Cottage" },
    ruin: { fill: "#172016", stroke: "#2a3928", accent: "#4b5563", label: "Shattered Stone Walls" },
    linear: { color: "#eab308", style: "fence", label: "Drystone Walls / Hedges" }
  }
};

// Rules database matching Epic Warpath rules
const RULES_DATA = {
  tile: {
    open: {
      title: "Open Terrain",
      text: "The default state of the battlefield. <strong>No movement caps</strong> apply. Units can advance and sprint at full rated speed.",
      cover: "Cover: None. Units targeted in open ground receive no protection bonus."
    },
    difficult: {
      title: "Difficult Terrain (e.g. Woods, Slag, Rubble)",
      text: "Movement is restricted. Even when sprinting, units passing through, starting, or ending their movement in Difficult Terrain are <strong>capped at their Advance Speed</strong> (cannot use Sprint speed).",
      cover: "Cover: Provides Light Cover. Attacks targeting units inside have a -1 modifier to hit."
    },
    impassable: {
      title: "Impassable Terrain (e.g. Cliffs, Liquid Vats, Spires)",
      text: "Units <strong>cannot enter or pass through</strong> Impassable Terrain under any circumstances. Blocks movement completely.",
      cover: "Cover: Blocks Line of Sight if the structure is taller than the models."
    },
    building: {
      title: "Occupied Building / Fortification",
      text: "Units can enter and occupy buildings to gain strong defense points. <strong>Infantry only</strong> (vehicles cannot occupy). Entering or exiting counts as movement.",
      cover: "Cover: Heavy Cover. Occupied units gain <strong>+1 to Armour Saves</strong>. Enemy units attempting to Assault an occupied building are <strong>Hindered</strong> (combat penalties)."
    },
    ruin: {
      title: "Shattered Ruins",
      text: "Count as <strong>Difficult Terrain</strong> for movement. Accessible to both infantry and vehicles, though vehicles must tread carefully.",
      cover: "Cover: Provides Light Cover (-1 to hit) to all units, and heavy cover if completely hidden behind standing masonry."
    }
  },
  edge: {
    none: {
      title: "Clean Boundary",
      text: "An open border between hexes. Units pass through freely with no penalty.",
      cover: "Cover: None."
    },
    linear: {
      title: "Linear Obstacle (e.g. Barricades, Pipes, Stone Walls)",
      text: "Defensive lines running along the boundaries of hexes. Units can cross them, but doing so during a charge/assault makes the unit <strong>Hindered</strong>.",
      cover: "Cover: Provides Light Cover (-1 to hit) to units defending immediately behind it (within 1\" of the obstacle) against shots passing through the obstacle."
    }
  }
};

// Offset direction lists for finding neighbors in a pointy-topped staggered grid (odd-r offset)
const DIR_OFFSETS_EVEN = [
  { dr: 0, dc: 1 },   // 0: East
  { dr: 1, dc: 0 },   // 1: Southeast
  { dr: 1, dc: -1 },  // 2: Southwest
  { dr: 0, dc: -1 },  // 3: West
  { dr: -1, dc: -1 }, // 4: Northwest
  { dr: -1, dc: 0 }   // 5: Northeast
];
const DIR_OFFSETS_ODD = [
  { dr: 0, dc: 1 },   // 0: East
  { dr: 1, dc: 1 },   // 1: Southeast
  { dr: 1, dc: 0 },   // 2: Southwest
  { dr: 0, dc: -1 },  // 3: West
  { dr: -1, dc: 0 },  // 4: Northwest
  { dr: -1, dc: 1 }   // 5: Northeast
];

// Initialize App
window.addEventListener('DOMContentLoaded', () => {
  initDOM();
  initBoard();
  centerViewport();
  generateBoard();
  
  // Render loop
  requestAnimationFrame(render);
});

// Setup DOM event listeners
function initDOM() {
  canvas = document.getElementById('board-canvas');
  ctx = canvas.getContext('2d');
  container = document.getElementById('canvas-container');

  // Resize canvas to fill container
  resizeCanvas();
  window.addEventListener('resize', () => {
    resizeCanvas();
    render();
  });

  // Welcome Modal Start
  document.getElementById('btn-welcome-start').addEventListener('click', () => {
    document.getElementById('welcome-modal').classList.remove('open');
  });
  document.getElementById('welcome-close').addEventListener('click', () => {
    document.getElementById('welcome-modal').classList.remove('open');
  });

  // Zoom / View HUD Controls
  document.getElementById('hud-zoom-in').addEventListener('click', () => zoom(1.2));
  document.getElementById('hud-zoom-out').addEventListener('click', () => zoom(0.8));
  document.getElementById('hud-reset-view').addEventListener('click', () => {
    centerViewport();
    render();
  });
  document.getElementById('hud-toggle-rules').addEventListener('click', () => {
    const rules = document.getElementById('rules-overlay');
    rules.classList.toggle('hidden');
  });
  document.getElementById('rules-close').addEventListener('click', () => {
    document.getElementById('rules-overlay').classList.add('hidden');
  });

  // Brush Selector Buttons
  const brushButtons = document.querySelectorAll('#brush-selector .btn-brush');
  brushButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      brushButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeBrush = btn.dataset.brush;
      
      // Update canvas cursor hint
      if (activeBrush === 'select') {
        container.className = 'canvas-container';
      } else {
        container.className = 'canvas-container drawing-tile';
      }
    });
  });

  // Slider inputs
  setupSlider('density-difficult', 'val-difficult', '%');
  setupSlider('density-impassable', 'val-impassable', '%');
  setupSlider('density-buildings', 'val-buildings', '%');
  setupSlider('density-linear', 'val-linear', '%');

  // Theme Switchers
  const themeButtons = document.querySelectorAll('#theme-options .btn-option');
  themeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      themeButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeTheme = btn.dataset.theme;
      updateHUD();
      render();
    });
  });

  // Board Size Switchers
  const sizeButtons = document.querySelectorAll('#board-size-options .btn-option');
  sizeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const size = btn.dataset.size;
      if (size === 'custom') {
        document.getElementById('custom-modal').classList.add('open');
        updateCustomInchesPreview();
      } else {
        sizeButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        setBoardSizePreset(size);
      }
    });
  });

  // Custom size modal inputs
  document.getElementById('custom-width').addEventListener('input', updateCustomInchesPreview);
  document.getElementById('custom-height').addEventListener('input', updateCustomInchesPreview);
  document.getElementById('custom-close').addEventListener('click', () => {
    document.getElementById('custom-modal').classList.remove('open');
  });
  document.getElementById('btn-custom-cancel').addEventListener('click', () => {
    document.getElementById('custom-modal').classList.remove('open');
  });
  document.getElementById('btn-custom-apply').addEventListener('click', () => {
    const w = parseInt(document.getElementById('custom-width').value) || 24;
    const h = parseInt(document.getElementById('custom-height').value) || 24;
    
    // Clamp values to sane bounds
    rows = Math.max(4, Math.min(60, h));
    cols = Math.max(4, Math.min(60, w));
    
    // Highlight custom button as active
    sizeButtons.forEach(b => b.classList.remove('active'));
    document.querySelector('[data-size="custom"]').classList.add('active');
    
    document.getElementById('custom-modal').classList.remove('open');
    initBoard();
    centerViewport();
    generateBoard();
    updateHUD();
    render();
  });

  // Generate Button
  document.getElementById('btn-generate').addEventListener('click', () => {
    generateBoard();
    render();
  });

  // Deployment selector
  document.getElementById('deployment-select').addEventListener('change', (e) => {
    selectedDeployment = e.target.value;
    render();
  });

  // File Operations
  document.getElementById('btn-save').addEventListener('click', saveBoardToFile);
  document.getElementById('btn-load').addEventListener('click', () => {
    document.getElementById('file-input').click();
  });
  document.getElementById('file-input').addEventListener('change', loadBoardFromFile);
  document.getElementById('btn-export').addEventListener('click', exportBoardToPNG);

  // Mouse / Touch Interaction with Canvas
  container.addEventListener('mousedown', handleMouseDown);
  container.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('mouseup', handleMouseUp);
  container.addEventListener('wheel', handleWheel, { passive: false });

  // Touch support
  container.addEventListener('touchstart', handleTouchStart, { passive: false });
  container.addEventListener('touchmove', handleTouchMove, { passive: false });
  container.addEventListener('touchend', handleTouchEnd);
}

// Set slider state and hook up labels
function setupSlider(sliderId, valueId, suffix) {
  const slider = document.getElementById(sliderId);
  const valueDisp = document.getElementById(valueId);
  
  // Set initial text
  valueDisp.textContent = slider.value + suffix;
  
  // Update state on input
  slider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value);
    valueDisp.textContent = val + suffix;
    
    // Update active configuration
    const type = sliderId.split('-')[1];
    densities[type] = val / 100;
  });
}

function updateCustomInchesPreview() {
  const w = parseInt(document.getElementById('custom-width').value) || 24;
  const h = parseInt(document.getElementById('custom-height').value) || 24;
  
  // Staggered dimensions estimation (width has 0.5 offset column, height is H * rows)
  const inchesW = Math.round((w + 0.5) * 2);
  const inchesH = Math.round(((h - 1) * 1.5 * hexRadius + 2 * hexRadius) * 2 / 24); 
  // Let's keep it simple for the user text display
  const dispW = w * 2;
  const dispH = Math.round((h * 1.5 + 0.5) * 2 / Math.sqrt(3)); // approximate physical flat-to-flat coverage
  
  document.getElementById('custom-inches-preview').textContent = 
    `Preview: ~${dispW}" x ${dispH}"`;
}

function setBoardSizePreset(preset) {
  if (preset === 'small') {
    rows = 18; // 36" depth
    cols = 18; // 36" width
  } else if (preset === 'medium') {
    rows = 24; // 48" depth
    cols = 24; // 48" width
  } else if (preset === 'large') {
    rows = 24; // 48" depth
    cols = 36; // 72" width
  }
  
  initBoard();
  centerViewport();
  generateBoard();
  updateHUD();
  render();
}

function updateHUD() {
  // Compute flat-to-flat physical dimension approximations in inches
  const wInches = cols * 2;
  const hInches = Math.round((rows * 1.5 + 0.5) * 2 / Math.sqrt(3));
  
  document.getElementById('hud-board-info').innerHTML = 
    `Board: <span>${wInches}" x ${hInches}"</span> | Theme: <span>${THEMES[activeTheme].name}</span>`;
  document.getElementById('footer-dimensions').textContent = `Hex Grid: ${cols} x ${rows}`;
}

function resizeCanvas() {
  canvas.width = container.clientWidth;
  canvas.height = container.clientHeight;
}

// Center viewport inside canvas
function centerViewport() {
  // Hex grid dimensions
  const worldW = (cols + 0.5) * W;
  const worldH = (rows - 1) * H + 2 * hexRadius;
  
  // Compute fitting zoom factor
  const margin = 40;
  const zoomW = (canvas.width - margin * 2) / worldW;
  const zoomH = (canvas.height - margin * 2) / worldH;
  viewport.zoom = Math.min(zoomW, zoomH, 1.5); 
  viewport.zoom = Math.max(viewport.zoom, 0.4); 
  
  // Center grid
  viewport.x = (canvas.width - worldW * viewport.zoom) / 2;
  viewport.y = (canvas.height - worldH * viewport.zoom) / 2;
}

// Zoom helper
function zoom(factor) {
  const centerSX = canvas.width / 2;
  const centerSY = canvas.height / 2;
  
  const worldX = (centerSX - viewport.x) / viewport.zoom;
  const worldY = (centerSY - viewport.y) / viewport.zoom;
  
  viewport.zoom = Math.max(0.25, Math.min(4.0, viewport.zoom * factor));
  
  viewport.x = centerSX - worldX * viewport.zoom;
  viewport.y = centerSY - worldY * viewport.zoom;
  
  render();
}

// Initialize Board arrays
function initBoard() {
  tileGrid = [];
  for (let r = 0; r < rows; r++) {
    const rowArr = [];
    for (let c = 0; c < cols; c++) {
      rowArr.push({
        type: 'open',
        subType: Math.floor(Math.random() * 4)
      });
    }
    tileGrid.push(rowArr);
  }

  // Clear obstacles dictionary
  obstacles = {};
}

// Get center coordinates of hex (r, c) - shifted to remain positive
function getHexCenter(r, c) {
  const cx = (c + (r % 2 === 0 ? 0.5 : 1.0)) * W;
  const cy = r * H + hexRadius;
  return { cx, cy };
}

// Draw a hexagon path onto context
function drawHexPath(context, cx, cy, R) {
  context.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    const x = cx + R * Math.cos(angle);
    const y = cy + R * Math.sin(angle);
    if (i === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
}

// Hex coordinates lookup math
function hexRound(fracQ, fracR) {
  let fracS = -fracQ - fracR;
  let q = Math.round(fracQ);
  let r = Math.round(fracR);
  let s = Math.round(fracS);

  const qDiff = Math.abs(q - fracQ);
  const rDiff = Math.abs(r - fracR);
  const sDiff = Math.abs(s - fracS);

  if (qDiff > rDiff && qDiff > sDiff) {
    q = -r - s;
  } else if (rDiff > sDiff) {
    r = -q - s;
  }
  return { q, r };
}

// Screen/World pixel to Hex cell grid index
function pixelToHex(wx, wy) {
  // Convert shifted pixel coordinates to standard coordinates where (0,0) is center of (r=0, c=0)
  const wxStd = wx - 0.5 * W;
  const wyStd = wy - hexRadius;

  const q = (Math.sqrt(3)/3 * wxStd - 1/3 * wyStd) / hexRadius;
  const r = (2/3 * wyStd) / hexRadius;
  
  const rounded = hexRound(q, r);
  
  const col = rounded.q + Math.floor(rounded.r / 2);
  const row = rounded.r;
  
  return { r: row, c: col };
}

// Sort coords to generate unified shared edge identifier
function getEdgeKey(r1, c1, r2, c2) {
  const id1 = `${r1},${c1}`;
  const id2 = `${r2},${c2}`;
  return id1 < id2 ? `${id1}_${id2}` : `${id2}_${id1}`;
}

// Get the coordinates of adjacent neighbors of cell (r, c)
function getNeighbors(r, c) {
  const list = [];
  const offsets = (r % 2 === 0) ? DIR_OFFSETS_EVEN : DIR_OFFSETS_ODD;
  
  for (let i = 0; i < 6; i++) {
    const nr = r + offsets[i].dr;
    const nc = c + offsets[i].dc;
    list.push({ r: nr, c: nc, edgeIndex: i });
  }
  return list;
}

// Detect edge proximity and retrieve edge context
function getEdgeProximity(wx, wy) {
  const { r, c } = pixelToHex(wx, wy);
  if (r < 0 || r >= rows || c < 0 || c >= cols) return null;
  
  const { cx, cy } = getHexCenter(r, c);
  const dist = Math.hypot(wx - cx, wy - cy);
  
  // Boundary threshold is 65% of the radius
  const threshold = hexRadius * 0.65;
  
  if (dist > threshold) {
    let angle = Math.atan2(wy - cy, wx - cx);
    if (angle < 0) angle += Math.PI * 2;
    
    // Divide full circle into 6 chunks
    const edgeIndex = Math.round(angle / (Math.PI / 3)) % 6;
    
    // Query offset lists for adjacent neighbor
    const offsets = (r % 2 === 0) ? DIR_OFFSETS_EVEN : DIR_OFFSETS_ODD;
    const nr = r + offsets[edgeIndex].dr;
    const nc = c + offsets[edgeIndex].dc;
    
    const key = getEdgeKey(r, c, nr, nc);
    
    return {
      key,
      r1: r,
      c1: c,
      r2: nr,
      c2: nc,
      edgeIndex
    };
  }
  
  return null;
}

// Procedural generation using cellular automata clustering on hex grid
function generateBoard() {
  initBoard();

  const totalCells = rows * cols;
  const numClusters = Math.max(3, Math.floor(totalCells / 35)); 
  
  // Seed random centers
  const centers = [];
  for (let i = 0; i < numClusters; i++) {
    const r = Math.floor(Math.random() * (rows - 2)) + 1;
    const c = Math.floor(Math.random() * (cols - 2)) + 1;
    
    const roll = Math.random();
    let clusterType = 'difficult';
    if (roll > 0.85) clusterType = 'building';
    else if (roll > 0.70) clusterType = 'ruin';
    else if (roll > 0.50) clusterType = 'impassable';
    
    centers.push({ r, c, type: clusterType });
  }

  // Grow clusters based on cell distances
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let minDist = 9999;
      let closestCenter = null;
      
      centers.forEach(center => {
        // Simple hex distance calculation
        const dist = getHexDistance(r, c, center.r, center.c);
        if (dist < minDist) {
          minDist = dist;
          closestCenter = center;
        }
      });

      if (closestCenter && minDist <= 3) {
        let prob = 0.0;
        if (minDist === 0) prob = 1.0;
        else if (minDist === 1) prob = 0.75;
        else if (minDist === 2) prob = 0.35;
        else if (minDist === 3) prob = 0.1;

        if (Math.random() < prob) {
          if (closestCenter.type === 'building') {
            if (minDist === 0) {
              tileGrid[r][c].type = 'building';
            } else {
              tileGrid[r][c].type = 'ruin'; // ruins surround buildings
            }
          } else {
            tileGrid[r][c].type = closestCenter.type;
          }
        }
      }
    }
  }

  // Cellular Automata smoothing step
  for (let step = 0; step < 2; step++) {
    const tempGrid = JSON.parse(JSON.stringify(tileGrid));
    
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        // Query surrounding hex neighbors (max 6)
        const neighborsList = getNeighbors(r, c);
        const counts = { open: 0, difficult: 0, impassable: 0, building: 0, ruin: 0 };
        
        neighborsList.forEach(n => {
          if (n.r >= 0 && n.r < rows && n.c >= 0 && n.c < cols) {
            const t = tempGrid[n.r][n.c].type;
            counts[t] = (counts[t] || 0) + 1;
          }
        });

        const currentType = tempGrid[r][c].type;
        
        if (counts.difficult >= 3) {
          tileGrid[r][c].type = 'difficult';
        } else if (counts.impassable >= 3) {
          tileGrid[r][c].type = 'impassable';
        } else if (counts.ruin >= 3) {
          tileGrid[r][c].type = 'ruin';
        } else if (counts.open >= 4 && currentType !== 'building') {
          tileGrid[r][c].type = 'open'; 
        }
      }
    }
  }

  // Density slider overrides
  adjustDensity('difficult', densities.difficult);
  adjustDensity('impassable', densities.impassable);
  adjustDensity('building', densities.buildings);

  // Generate Hex perimeter and pathway obstacles
  generateLinearObstacles();
  
  updateHUD();
}

// Hex distance calculation helper
function getHexDistance(r1, c1, r2, c2) {
  // Convert offset to axial
  const q1 = c1 - Math.floor(r1 / 2);
  const rOffset1 = r1;
  const s1 = -q1 - rOffset1;

  const q2 = c2 - Math.floor(r2 / 2);
  const rOffset2 = r2;
  const s2 = -q2 - rOffset2;
  
  return Math.max(Math.abs(q1 - q2), Math.abs(rOffset1 - rOffset2), Math.abs(s1 - s2));
}

function adjustDensity(type, targetRatio) {
  let count = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (tileGrid[r][c].type === type) count++;
    }
  }
  
  const total = rows * cols;
  const currentRatio = count / total;
  const targetCount = Math.floor(total * targetRatio);
  const diff = targetCount - count;

  if (diff > 0) {
    let added = 0;
    let attempts = 0;
    while (added < diff && attempts < 1000) {
      attempts++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (tileGrid[r][c].type === 'open') {
        let hasNeighbor = false;
        const neighborsList = getNeighbors(r, c);
        neighborsList.forEach(n => {
          if (n.r >= 0 && n.r < rows && n.c >= 0 && n.c < cols) {
            if (tileGrid[n.r][n.c].type === type) hasNeighbor = true;
          }
        });
        
        if (hasNeighbor || Math.random() < 0.05) {
          tileGrid[r][c].type = type;
          added++;
        }
      }
    }
  } else if (diff < 0) {
    let removed = 0;
    let attempts = 0;
    const toRemove = Math.abs(diff);
    while (removed < toRemove && attempts < 1000) {
      attempts++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (tileGrid[r][c].type === type) {
        tileGrid[r][c].type = 'open';
        removed++;
      }
    }
  }
}

// Generate border walls procedurally
function generateLinearObstacles() {
  obstacles = {};

  // 1. Spawns perimeter barricades along the edges of buildings/ruins
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const current = tileGrid[r][c].type;
      
      if (current === 'ruin' || current === 'building') {
        const wallChance = current === 'building' ? 0.35 : 0.25;
        const neighborsList = getNeighbors(r, c);
        
        neighborsList.forEach(n => {
          // If neighbor is open ground, seed linear wall
          if (n.r >= 0 && n.r < rows && n.c >= 0 && n.c < cols) {
            if (tileGrid[n.r][n.c].type === 'open' && Math.random() < wallChance) {
              const key = getEdgeKey(r, c, n.r, n.c);
              obstacles[key] = 'linear';
            }
          }
        });
      }
    }
  }

  // 2. Generate linear defensive segments (winding fences/trench lines)
  const numPaths = Math.max(1, Math.floor((rows * cols) * densities.linear / 15));
  
  for (let p = 0; p < numPaths; p++) {
    let r = Math.floor(Math.random() * (rows - 4)) + 2;
    let c = Math.floor(Math.random() * (cols - 4)) + 2;
    let currentDir = Math.floor(Math.random() * 6);
    
    const len = Math.floor(Math.random() * 3) + 3; // 3 to 5 hex edges long
    
    let curR = r;
    let curC = c;
    
    for (let i = 0; i < len; i++) {
      // Get neighbor in current directory path
      const offsets = (curR % 2 === 0) ? DIR_OFFSETS_EVEN : DIR_OFFSETS_ODD;
      const nr = curR + offsets[currentDir].dr;
      const nc = curC + offsets[currentDir].dc;
      
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        const key = getEdgeKey(curR, curC, nr, nc);
        obstacles[key] = 'linear';
        
        // Step onto next hex and slightly alter direction to create winding fences
        curR = nr;
        curC = nc;
        if (Math.random() < 0.4) {
          currentDir = (currentDir + (Math.random() > 0.5 ? 1 : -1) + 6) % 6;
        }
      } else {
        break;
      }
    }
  }
}

// Main Rendering Logic
function render() {
  ctx.fillStyle = THEMES[activeTheme].bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(viewport.x, viewport.y);
  ctx.scale(viewport.zoom, viewport.zoom);

  // 1. Draw Staggered Hexes
  drawHexBoard();

  // 2. Draw Deployment overlays (under the obstacles)
  drawDeploymentZones();

  // 3. Draw Shared Border Obstacles
  drawObstacles();

  // 4. Draw Cursor Previews
  drawHoverIndicator();

  // 5. Draw Active Selection Outline
  drawSelectedHighlight();

  ctx.restore();
}

function drawHexBoard() {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = tileGrid[r][c];
      const { cx, cy } = getHexCenter(r, c);
      
      // Draw background cell color
      ctx.fillStyle = THEMES[activeTheme][tile.type].fill;
      drawHexPath(ctx, cx, cy, hexRadius);
      ctx.fill();

      // Draw thin grid border
      ctx.strokeStyle = THEMES[activeTheme].grid;
      ctx.lineWidth = 1;
      drawHexPath(ctx, cx, cy, hexRadius);
      ctx.stroke();

      // Draw visual detailed assets
      ctx.save();
      ctx.translate(cx, cy);
      drawHexGraphic(tile.type, tile.subType);
      ctx.restore();
    }
  }

  // Draw thick outer boundary frame
  ctx.strokeStyle = THEMES[activeTheme].gridActive;
  ctx.lineWidth = 3;
  ctx.beginPath();
  // Simply trace border bounding box for clean bounding lines
  const wWidth = (cols + 0.5) * W;
  const wHeight = (rows - 1) * H + 2 * hexRadius;
  ctx.strokeRect(0, 0, wWidth, wHeight);
}

// Procedural vector drawer for hex tiles
function drawHexGraphic(type, subType) {
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';

  const size = hexRadius * 1.1; // size boundary
  
  if (type === 'difficult') {
    ctx.fillStyle = THEMES[activeTheme].difficult.accent;
    ctx.globalAlpha = 0.65;
    
    if (activeTheme === 'industrial') {
      // Pipes or scrap mesh inside
      ctx.strokeStyle = THEMES[activeTheme].difficult.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      // Draw inner circular hatch
      ctx.arc(0, 0, hexRadius * 0.4, 0, Math.PI*2);
      ctx.stroke();
      if (subType % 2 === 0) {
        ctx.beginPath();
        ctx.moveTo(-10, -10); ctx.lineTo(10, 10);
        ctx.moveTo(-10, 10); ctx.lineTo(10, -10);
        ctx.stroke();
      } else {
        // hazard lines inside
        ctx.strokeStyle = THEMES[activeTheme].difficult.accent;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-12, -6); ctx.lineTo(-6, -12);
        ctx.moveTo(-4, 2); ctx.lineTo(2, -4);
        ctx.stroke();
      }
    } 
    else if (activeTheme === 'ruins') {
      // Rubble debris pieces
      ctx.beginPath();
      ctx.arc(-5, -3, 3, 0, Math.PI*2);
      ctx.arc(6, 4, 2, 0, Math.PI*2);
      ctx.arc(-2, 7, 4, 0, Math.PI*2);
      ctx.fill();
      // Crumbling concrete shard
      ctx.fillStyle = THEMES[activeTheme].difficult.stroke;
      ctx.beginPath();
      ctx.moveTo(3, -12); ctx.lineTo(12, -6); ctx.lineTo(5, -2);
      ctx.closePath();
      ctx.fill();
    } 
    else if (activeTheme === 'alien') {
      // Spike crystals
      ctx.beginPath();
      ctx.moveTo(0, -hexRadius * 0.7);
      ctx.lineTo(hexRadius * 0.4, 0);
      ctx.lineTo(0, hexRadius * 0.7);
      ctx.lineTo(-hexRadius * 0.4, 0);
      ctx.closePath();
      ctx.fill();
      // Glowing core
      ctx.shadowColor = THEMES[activeTheme].difficult.accent;
      ctx.shadowBlur = 8;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI*2);
      ctx.fill();
    } 
    else if (activeTheme === 'rural') {
      // Copse of trees (canopy circles)
      ctx.beginPath();
      ctx.arc(0, -6, 11, 0, Math.PI*2);
      ctx.arc(-8, 5, 9, 0, Math.PI*2);
      ctx.arc(8, 5, 9, 0, Math.PI*2);
      ctx.closePath();
      ctx.fill();
      
      ctx.fillStyle = "#451a03"; // trunks
      ctx.fillRect(-2, -2, 4, 4);
    }
    
    ctx.globalAlpha = 1.0;
  } 
  
  else if (type === 'impassable') {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    
    ctx.fillStyle = THEMES[activeTheme].impassable.accent;
    ctx.strokeStyle = THEMES[activeTheme].impassable.stroke;
    ctx.lineWidth = 2;
    
    if (activeTheme === 'industrial') {
      // Large container/generator
      ctx.beginPath();
      ctx.arc(0, 0, hexRadius * 0.6, 0, Math.PI*2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ff6b00"; // heater core
      ctx.beginPath();
      ctx.arc(0, 0, hexRadius * 0.3, 0, Math.PI*2);
      ctx.fill();
    } 
    else if (activeTheme === 'ruins') {
      // Large monolithic structural wall blocks
      ctx.fillRect(-12, -12, 24, 24);
      ctx.strokeRect(-12, -12, 24, 24);
      ctx.fillStyle = "#222";
      ctx.fillRect(-6, -6, 12, 12);
    } 
    else if (activeTheme === 'alien') {
      // Spire monolith
      ctx.beginPath();
      ctx.moveTo(0, -hexRadius * 0.8);
      ctx.lineTo(hexRadius * 0.5, hexRadius * 0.4);
      ctx.lineTo(0, hexRadius * 0.6);
      ctx.lineTo(-hexRadius * 0.5, hexRadius * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } 
    else if (activeTheme === 'rural') {
      // Rock formation
      ctx.beginPath();
      ctx.moveTo(-14, 8);
      ctx.lineTo(-16, -10);
      ctx.lineTo(4, -16);
      ctx.lineTo(14, -4);
      ctx.lineTo(5, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } 
  
  else if (type === 'building') {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;
    
    ctx.fillStyle = THEMES[activeTheme].building.fill;
    ctx.strokeStyle = THEMES[activeTheme].building.accent;
    ctx.lineWidth = 3;
    
    // Draw robust bunker structure inside hex bounds
    ctx.beginPath();
    ctx.arc(0, 0, hexRadius * 0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    
    // Roof detailing
    ctx.strokeStyle = "rgba(255,255,255,0.15)";
    ctx.lineWidth = 1;
    ctx.strokeRect(-8, -8, 16, 16);
    
    ctx.fillStyle = THEMES[activeTheme].building.accent;
    ctx.fillRect(-4, -4, 8, 8);
  } 
  
  else if (type === 'ruin') {
    // Ruin corner walls inside the hex
    ctx.strokeStyle = THEMES[activeTheme].ruin.accent;
    ctx.lineWidth = 2.5;
    
    ctx.beginPath();
    if (subType % 2 === 0) {
      // V-shaped walls matching hex angles
      ctx.moveTo(-hexRadius * 0.5, -hexRadius * 0.2);
      ctx.lineTo(0, hexRadius * 0.5);
      ctx.lineTo(hexRadius * 0.5, -hexRadius * 0.2);
    } else {
      ctx.moveTo(-hexRadius * 0.5, hexRadius * 0.2);
      ctx.lineTo(0, -hexRadius * 0.5);
      ctx.lineTo(hexRadius * 0.5, hexRadius * 0.2);
    }
    ctx.stroke();
    
    // Crumbling details
    ctx.fillStyle = THEMES[activeTheme].ruin.accent;
    ctx.globalAlpha = 0.5;
    ctx.fillRect(-2, -2, 4, 4);
    ctx.fillRect(8, -8, 3, 3);
    ctx.globalAlpha = 1.0;
  }
}

// Draw shared boundary linear obstacles
function drawObstacles() {
  const obsTheme = THEMES[activeTheme].linear;
  ctx.strokeStyle = obsTheme.color;
  
  if (obsTheme.style === 'laser') {
    ctx.shadowColor = obsTheme.color;
    ctx.shadowBlur = 8;
  } else {
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
  }

  // Loop through obstacles dictionary keys
  for (const key in obstacles) {
    if (obstacles[key] === 'linear') {
      // Parse coordinates
      const parts = key.split('_');
      const [r1, c1] = parts[0].split(',').map(Number);
      const [r2, c2] = parts[1].split(',').map(Number);
      
      // Compute hex centers (even if out of bounds, the formula returns aligned projection centers)
      const c1Center = getHexCenter(r1, c1);
      const c2Center = getHexCenter(r2, c2);
      
      // Vector Math to find endpoints
      const mx = (c1Center.cx + c2Center.cx) / 2;
      const my = (c1Center.cy + c2Center.cy) / 2;
      
      const dx = c2Center.cx - c1Center.cx;
      const dy = c2Center.cy - c1Center.cy;
      
      // Perpendicular normal vector
      const len = Math.hypot(dx, dy);
      const px = -dy / len;
      const py = dx / len;
      
      // Hex edge length is hexRadius
      // Endpoints of the shared boundary are at distance R/2 from the midpoint
      const x1 = mx + px * (hexRadius / 2);
      const y1 = my + py * (hexRadius / 2);
      const x2 = mx - px * (hexRadius / 2);
      const y2 = my - py * (hexRadius / 2);
      
      drawSingleObstacleLine(x1, y1, x2, y2, obsTheme.style);
    }
  }

  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
}

function drawSingleObstacleLine(x1, y1, x2, y2, style) {
  ctx.beginPath();
  
  if (style === 'pipe') {
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 6;
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.stroke();
    
    ctx.beginPath();
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 2.5;
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.stroke();
  } 
  else if (style === 'wall') {
    ctx.strokeStyle = "#71717a";
    ctx.lineWidth = 5;
    ctx.setLineDash([6, 3]);
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
  } 
  else if (style === 'laser') {
    ctx.strokeStyle = "#00ff87";
    ctx.lineWidth = 3;
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.stroke();
  } 
  else if (style === 'fence') {
    ctx.strokeStyle = "#854d0e";
    ctx.lineWidth = 3.5;
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.stroke();
    
    ctx.fillStyle = "#eab308";
    const dx = x2 - x1;
    const dy = y2 - y1;
    const steps = 2; // small stones along wall
    for (let i = 0; i <= steps; i++) {
      const px = x1 + dx * (i / steps);
      const py = y1 + dy * (i / steps);
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI*2);
      ctx.fill();
    }
  }
}

// Draw Deployment Zones (highlighting cell selections transparently)
function drawDeploymentZones() {
  if (selectedDeployment === 'none') return;
  
  ctx.save();
  ctx.globalAlpha = 0.18;
  
  const wWidth = (cols + 0.5) * W;
  const wHeight = (rows - 1) * H + 2 * hexRadius;
  
  // Staggered cells highlights
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const { cx, cy } = getHexCenter(r, c);
      let isPlayerA = false;
      let isPlayerB = false;
      
      if (selectedDeployment === 'battleline') {
        // Top 6 rows vs Bottom 6 rows
        if (r < 6) isPlayerA = true;
        else if (r >= rows - 6) isPlayerB = true;
      } 
      
      else if (selectedDeployment === 'spearhead') {
        // Diagonal corner sectors (based on cell center coordinates)
        if (cx + cy < 11 * tileSize) isPlayerA = true;
        else if ((wWidth - cx) + (wHeight - cy) < 11 * tileSize) isPlayerB = true;
      } 
      
      else if (selectedDeployment === 'search_destroy') {
        // Quarter splits leaving 6" (3 rows/columns) buffer
        const hHalf = wWidth / 2;
        const vHalf = wHeight / 2;
        const bufferX = 3 * W;
        const bufferY = 3 * H;
        
        if (cx < hHalf - bufferX && cy < vHalf - bufferY) isPlayerA = true;
        else if (cx > hHalf + bufferX && cy > vHalf + bufferY) isPlayerB = true;
      } 
      
      else if (selectedDeployment === 'refused_flank') {
        // Left side vs Right side
        if (cx < 6 * W) isPlayerA = true;
        else if (cx > wWidth - 6 * W) isPlayerB = true;
      }
      
      if (isPlayerA) {
        ctx.fillStyle = "#ff3366";
        drawHexPath(ctx, cx, cy, hexRadius);
        ctx.fill();
      } else if (isPlayerB) {
        ctx.fillStyle = "#00f2fe";
        drawHexPath(ctx, cx, cy, hexRadius);
        ctx.fill();
      }
    }
  }

  // Draw overlay label texts
  ctx.restore();
  ctx.save();
  ctx.font = "bold 20px 'Rajdhani', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.globalAlpha = 0.55;
  
  if (selectedDeployment === 'battleline') {
    ctx.fillStyle = "#ff3366";
    ctx.fillText("PLAYER A DEPLOYMENT ZONE", wWidth/2, 2.5 * H);
    ctx.fillStyle = "#00f2fe";
    ctx.fillText("PLAYER B DEPLOYMENT ZONE", wWidth/2, wHeight - 2.5 * H);
  } else if (selectedDeployment === 'spearhead') {
    ctx.fillStyle = "#ff3366";
    ctx.fillText("SPEARHEAD ZONE A", 4 * W, 3 * H);
    ctx.fillStyle = "#00f2fe";
    ctx.fillText("SPEARHEAD ZONE B", wWidth - 4 * W, wHeight - 3 * H);
  } else if (selectedDeployment === 'search_destroy') {
    ctx.fillStyle = "#ff3366";
    ctx.fillText("DEPLOYMENT ZONE A", wWidth / 4, wHeight / 4);
    ctx.fillStyle = "#00f2fe";
    ctx.fillText("DEPLOYMENT ZONE B", wWidth * 0.75, wHeight * 0.75);
  } else if (selectedDeployment === 'refused_flank') {
    ctx.fillStyle = "#ff3366";
    ctx.fillText("FLANK DEPLOYMENT A", 3 * W, wHeight / 2);
    ctx.fillStyle = "#00f2fe";
    ctx.fillText("FLANK DEPLOYMENT B", wWidth - 3 * W, wHeight / 2);
  }
  ctx.restore();
}

// Draw temporary brush hover indicators (cell/borders)
function drawHoverIndicator() {
  if (activeBrush === 'select' && hoveredCell.r >= 0 && hoveredCell.c >= 0) {
    const { cx, cy } = getHexCenter(hoveredCell.r, hoveredCell.c);
    ctx.fillStyle = "rgba(0, 242, 254, 0.08)";
    drawHexPath(ctx, cx, cy, hexRadius);
    ctx.fill();
    return;
  }
  
  if (activeBrush === 'linear') {
    if (hoveredEdge) {
      // Highlight the hovered shared edge
      const c1Center = getHexCenter(hoveredEdge.r1, hoveredEdge.c1);
      const c2Center = getHexCenter(hoveredEdge.r2, hoveredEdge.c2);
      
      const mx = (c1Center.cx + c2Center.cx) / 2;
      const my = (c1Center.cy + c2Center.cy) / 2;
      const dx = c2Center.cx - c1Center.cx;
      const dy = c2Center.cy - c1Center.cy;
      
      const len = Math.hypot(dx, dy);
      const px = -dy / len;
      const py = dx / len;
      
      const x1 = mx + px * (hexRadius / 2);
      const y1 = my + py * (hexRadius / 2);
      const x2 = mx - px * (hexRadius / 2);
      const y2 = my - py * (hexRadius / 2);
      
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  } 
  else if (activeBrush !== 'select') {
    if (hoveredCell.r >= 0 && hoveredCell.c >= 0) {
      const { cx, cy } = getHexCenter(hoveredCell.r, hoveredCell.c);
      
      if (activeBrush === 'eraser') {
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 4]);
        drawHexPath(ctx, cx, cy, hexRadius - 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = THEMES[activeTheme][activeBrush].fill;
        ctx.globalAlpha = 0.5;
        drawHexPath(ctx, cx, cy, hexRadius);
        ctx.fill();
        ctx.globalAlpha = 1.0;
        
        ctx.strokeStyle = THEMES[activeTheme][activeBrush].accent || "#00f2fe";
        ctx.lineWidth = 2;
        drawHexPath(ctx, cx, cy, hexRadius - 1);
        ctx.stroke();
      }
    }
  }
}

// Highlight the selected item (for the HUD card detail inspector)
function drawSelectedHighlight() {
  if (!selectedFeature) return;

  if (selectedFeature.type === 'tile') {
    const { cx, cy } = getHexCenter(selectedFeature.r, selectedFeature.c);
    ctx.strokeStyle = "#ff7e47";
    ctx.lineWidth = 3;
    drawHexPath(ctx, cx, cy, hexRadius + 1);
    ctx.stroke();
  } 
  else if (selectedFeature.type === 'edge') {
    const c1Center = getHexCenter(selectedFeature.r1, selectedFeature.c1);
    const c2Center = getHexCenter(selectedFeature.r2, selectedFeature.c2);
    
    const mx = (c1Center.cx + c2Center.cx) / 2;
    const my = (c1Center.cy + c2Center.cy) / 2;
    const dx = c2Center.cx - c1Center.cx;
    const dy = c2Center.cy - c1Center.cy;
    
    const len = Math.hypot(dx, dy);
    const px = -dy / len;
    const py = dx / len;
    
    const x1 = mx + px * (hexRadius / 2);
    const y1 = my + py * (hexRadius / 2);
    const x2 = mx - px * (hexRadius / 2);
    const y2 = my - py * (hexRadius / 2);
    
    ctx.strokeStyle = "#ff7e47";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
}

// Coordinate utilities
function getEventCoordinates(e) {
  const rect = canvas.getBoundingClientRect();
  let clientX, clientY;
  
  if (e.touches && e.touches.length > 0) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else {
    clientX = e.clientX;
    clientY = e.clientY;
  }
  
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  
  const wx = (sx - viewport.x) / viewport.zoom;
  const wy = (sy - viewport.y) / viewport.zoom;
  
  return { sx, sy, wx, wy };
}

// Mouse / Touch Event Handlers
function handleMouseDown(e) {
  if (e.button === 2) return; 
  
  const coords = getEventCoordinates(e);
  
  if (activeBrush === 'select' || e.shiftKey || e.button === 1) {
    dragState.isDragging = true;
    dragState.startX = coords.sx;
    dragState.startY = coords.sy;
    dragState.viewX = viewport.x;
    dragState.viewY = viewport.y;
    dragState.hasDragged = false;
  } else {
    dragState.isPainting = true;
    applyPaint(coords.wx, coords.wy);
  }
}

function handleMouseMove(e) {
  const coords = getEventCoordinates(e);
  
  // 1. Update Hovered Cell coordinates
  const { r, c } = pixelToHex(coords.wx, coords.wy);
  if (r >= 0 && r < rows && c >= 0 && c < cols) {
    hoveredCell = { r, c };
  } else {
    hoveredCell = { r: -1, c: -1 };
  }

  // 2. Update Hovered Edge coordinates
  hoveredEdge = getEdgeProximity(coords.wx, coords.wy);

  // 3. Process Drag panning
  if (dragState.isDragging) {
    const dx = coords.sx - dragState.startX;
    const dy = coords.sy - dragState.startY;
    
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      dragState.hasDragged = true;
    }
    
    viewport.x = dragState.viewX + dx;
    viewport.y = dragState.viewY + dy;
    render();
  }
  
  // 4. Process continuous paint drag
  else if (dragState.isPainting) {
    applyPaint(coords.wx, coords.wy);
  } else {
    render();
  }
}

function handleMouseUp(e) {
  if (dragState.isDragging) {
    if (!dragState.hasDragged && activeBrush === 'select') {
      const coords = getEventCoordinates(e);
      inspectLocation(coords.wx, coords.wy);
    }
    dragState.isDragging = false;
  }
  
  dragState.isPainting = false;
  render();
}

function handleWheel(e) {
  e.preventDefault();
  
  const rect = canvas.getBoundingClientRect();
  const mouseSX = e.clientX - rect.left;
  const mouseSY = e.clientY - rect.top;
  
  const mouseWX = (mouseSX - viewport.x) / viewport.zoom;
  const mouseWY = (mouseSY - viewport.y) / viewport.zoom;
  
  const factor = e.deltaY < 0 ? 1.1 : 0.9;
  
  viewport.zoom = Math.max(0.25, Math.min(4.0, viewport.zoom * factor));
  
  viewport.x = mouseSX - mouseWX * viewport.zoom;
  viewport.y = mouseSY - mouseWY * viewport.zoom;
  
  render();
}

// Touch support
function handleTouchStart(e) {
  if (e.touches.length === 1) {
    const coords = getEventCoordinates(e);
    
    if (activeBrush === 'select') {
      dragState.isDragging = true;
      dragState.startX = coords.sx;
      dragState.startY = coords.sy;
      dragState.viewX = viewport.x;
      dragState.viewY = viewport.y;
      dragState.hasDragged = false;
    } else {
      dragState.isPainting = true;
      applyPaint(coords.wx, coords.wy);
    }
  } else if (e.touches.length === 2) {
    dragState.isDragging = false;
    dragState.isPainting = false;
    
    const t1 = e.touches[0];
    const t2 = e.touches[1];
    dragState.pinchStartDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    dragState.pinchStartZoom = viewport.zoom;
    
    const rect = canvas.getBoundingClientRect();
    dragState.pinchMidSX = ((t1.clientX + t2.clientX) / 2) - rect.left;
    dragState.pinchMidSY = ((t1.clientY + t2.clientY) / 2) - rect.top;
    dragState.pinchMidWX = (dragState.pinchMidSX - viewport.x) / viewport.zoom;
    dragState.pinchMidWY = (dragState.pinchMidSY - viewport.y) / viewport.zoom;
  }
}

function handleTouchMove(e) {
  e.preventDefault();
  
  if (e.touches.length === 1) {
    const coords = getEventCoordinates(e);
    
    if (dragState.isDragging) {
      const dx = coords.sx - dragState.startX;
      const dy = coords.sy - dragState.startY;
      
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        dragState.hasDragged = true;
      }
      
      viewport.x = dragState.viewX + dx;
      viewport.y = dragState.viewY + dy;
      render();
    } else if (dragState.isPainting) {
      applyPaint(coords.wx, coords.wy);
    }
  } else if (e.touches.length === 2 && dragState.pinchStartDist) {
    const t1 = e.touches[0];
    const t2 = e.touches[1];
    const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    const scale = dist / dragState.pinchStartDist;
    
    viewport.zoom = Math.max(0.25, Math.min(4.0, dragState.pinchStartZoom * scale));
    viewport.x = dragState.pinchMidSX - dragState.pinchMidWX * viewport.zoom;
    viewport.y = dragState.pinchMidSY - dragState.pinchMidWY * viewport.zoom;
    render();
  }
}

function handleTouchEnd(e) {
  if (dragState.isDragging && !dragState.hasDragged) {
    const rect = canvas.getBoundingClientRect();
    const sx = dragState.startX;
    const sy = dragState.startY;
    const wx = (sx - viewport.x) / viewport.zoom;
    const wy = (sy - viewport.y) / viewport.zoom;
    inspectLocation(wx, wy);
  }
  
  dragState.isDragging = false;
  dragState.isPainting = false;
  dragState.pinchStartDist = 0;
  render();
}

// Paint logic
function applyPaint(wx, wy) {
  const edge = getEdgeProximity(wx, wy);
  
  if (activeBrush === 'linear' || (activeBrush === 'eraser' && edge)) {
    if (edge) {
      if (activeBrush === 'linear') {
        obstacles[edge.key] = 'linear';
      } else {
        delete obstacles[edge.key];
      }
      render();
    }
  } 
  else if (activeBrush !== 'select') {
    const { r, c } = pixelToHex(wx, wy);
    
    if (r >= 0 && r < rows && c >= 0 && c < cols) {
      const targetType = activeBrush === 'eraser' ? 'open' : activeBrush;
      
      if (tileGrid[r][c].type !== targetType) {
        tileGrid[r][c].type = targetType;
        tileGrid[r][c].subType = Math.floor(Math.random() * 4);
        render();
      }
    }
  }
}

// Click inspection
function inspectLocation(wx, wy) {
  const edge = getEdgeProximity(wx, wy);
  
  if (edge) {
    const obstacleVal = obstacles[edge.key];
    selectedFeature = {
      type: 'edge',
      r1: edge.r1,
      c1: edge.c1,
      r2: edge.r2,
      c2: edge.c2,
      key: edge.key,
      value: obstacleVal || 'none'
    };
    
    showRulesHUD('edge', obstacleVal || 'none');
  } 
  else {
    const { r, c } = pixelToHex(wx, wy);
    
    if (r >= 0 && r < rows && c >= 0 && c < cols) {
      const tile = tileGrid[r][c];
      selectedFeature = {
        type: 'tile',
        r,
        c,
        value: tile.type
      };
      
      showRulesHUD('tile', tile.type);
    } else {
      selectedFeature = null;
      document.getElementById('rules-overlay').classList.add('hidden');
    }
  }
  render();
}

function showRulesHUD(category, type) {
  const overlay = document.getElementById('rules-overlay');
  const titleDisp = document.getElementById('rules-header-title');
  const bodyDisp = document.getElementById('rules-body');
  
  const data = RULES_DATA[category][type];
  if (data) {
    titleDisp.textContent = data.title;
    bodyDisp.innerHTML = `${data.text}<br><br><span>${data.cover}</span>`;
    overlay.classList.remove('hidden');
  } else {
    overlay.classList.add('hidden');
  }
}

// Save Board State as JSON
function saveBoardToFile() {
  const boardState = {
    rows,
    cols,
    theme: activeTheme,
    deployment: selectedDeployment,
    tileGrid,
    obstacles
  };
  
  const blob = new Blob([JSON.stringify(boardState, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = `epic-warpath-hex-board-${cols}x${rows}-${activeTheme}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Load Board State from JSON
function loadBoardFromFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  
  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const data = JSON.parse(evt.target.result);
      
      rows = data.rows || 24;
      cols = data.cols || 24;
      activeTheme = data.theme || 'industrial';
      selectedDeployment = data.deployment || 'none';
      tileGrid = data.tileGrid;
      
      // Fallback for obstacles loading (handles old coordinate schemas if necessary)
      obstacles = data.obstacles || {};
      
      // Update UI panels to match loaded state
      document.getElementById('deployment-select').value = selectedDeployment;
      
      document.querySelectorAll('#theme-options .btn-option').forEach(btn => {
        if (btn.dataset.theme === activeTheme) btn.classList.add('active');
        else btn.classList.remove('active');
      });

      document.querySelectorAll('#board-size-options .btn-option').forEach(btn => {
        const sz = btn.dataset.size;
        let isMatching = false;
        if (sz === 'small' && rows === 18 && cols === 18) isMatching = true;
        else if (sz === 'medium' && rows === 24 && cols === 24) isMatching = true;
        else if (sz === 'large' && rows === 24 && cols === 36) isMatching = true;
        else if (sz === 'custom' && !(rows === 18 && cols === 18) && !(rows === 24 && cols === 24) && !(rows === 24 && cols === 36)) isMatching = true;
        
        if (isMatching) btn.classList.add('active');
        else btn.classList.remove('active');
      });
      
      selectedFeature = null;
      document.getElementById('rules-overlay').classList.add('hidden');
      
      centerViewport();
      updateHUD();
      render();
    } catch (err) {
      alert("Failed to parse board file. Ensure it is a valid saved Board JSON.");
    }
  };
  reader.readAsText(file);
}

// Export Board rendering to PNG
function exportBoardToPNG() {
  const exportCanvas = document.createElement('canvas');
  const exCtx = exportCanvas.getContext('2d');
  
  const wWidth = (cols + 0.5) * W;
  const wHeight = (rows - 1) * H + 2 * hexRadius;
  
  exportCanvas.width = wWidth;
  exportCanvas.height = wHeight;
  
  // 1. Draw clean backdrop
  exCtx.fillStyle = THEMES[activeTheme].bg;
  exCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  
  // 2. Draw tiles on offscreen context
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = tileGrid[r][c];
      const { cx, cy } = getHexCenter(r, c);
      
      exCtx.fillStyle = THEMES[activeTheme][tile.type].fill;
      drawHexPath(exCtx, cx, cy, hexRadius);
      exCtx.fill();
      
      exCtx.strokeStyle = THEMES[activeTheme].grid;
      exCtx.lineWidth = 1;
      drawHexPath(exCtx, cx, cy, hexRadius);
      exCtx.stroke();
      
      exCtx.save();
      exCtx.translate(cx, cy);
      drawHexGraphicOnContext(exCtx, tile.type, tile.subType);
      exCtx.restore();
    }
  }
  
  // 3. Draw outer boundary frame
  exCtx.strokeStyle = THEMES[activeTheme].gridActive;
  exCtx.lineWidth = 3;
  exCtx.strokeRect(0, 0, wWidth, wHeight);
  
  // 4. Draw linear obstacles
  const obsTheme = THEMES[activeTheme].linear;
  exCtx.strokeStyle = obsTheme.color;
  if (obsTheme.style === 'laser') {
    exCtx.shadowColor = obsTheme.color;
    exCtx.shadowBlur = 8;
  }
  
  for (const key in obstacles) {
    if (obstacles[key] === 'linear') {
      const parts = key.split('_');
      const [r1, c1] = parts[0].split(',').map(Number);
      const [r2, c2] = parts[1].split(',').map(Number);
      
      const c1Center = getHexCenter(r1, c1);
      const c2Center = getHexCenter(r2, c2);
      
      const mx = (c1Center.cx + c2Center.cx) / 2;
      const my = (c1Center.cy + c2Center.cy) / 2;
      const dx = c2Center.cx - c1Center.cx;
      const dy = c2Center.cy - c1Center.cy;
      
      const len = Math.hypot(dx, dy);
      const px = -dy / len;
      const py = dx / len;
      
      const x1 = mx + px * (hexRadius / 2);
      const y1 = my + py * (hexRadius / 2);
      const x2 = mx - px * (hexRadius / 2);
      const y2 = my - py * (hexRadius / 2);
      
      drawSingleObstacleLineOnContext(exCtx, x1, y1, x2, y2, obsTheme.style);
    }
  }
  
  const url = exportCanvas.toDataURL("image/png");
  const a = document.createElement('a');
  a.href = url;
  a.download = `epic-warpath-hex-battlefield-${cols}x${rows}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

// Duplicate graphic drawers for offscreen contexts
function drawHexGraphicOnContext(targetCtx, type, subType) {
  targetCtx.shadowBlur = 0;
  targetCtx.shadowColor = 'transparent';

  if (type === 'difficult') {
    targetCtx.fillStyle = THEMES[activeTheme].difficult.accent;
    targetCtx.globalAlpha = 0.65;
    
    if (activeTheme === 'industrial') {
      targetCtx.strokeStyle = THEMES[activeTheme].difficult.accent;
      targetCtx.lineWidth = 1.5;
      targetCtx.beginPath();
      targetCtx.arc(0, 0, hexRadius * 0.4, 0, Math.PI*2);
      targetCtx.stroke();
      if (subType % 2 === 0) {
        targetCtx.beginPath();
        targetCtx.moveTo(-10, -10); targetCtx.lineTo(10, 10);
        targetCtx.moveTo(-10, 10); targetCtx.lineTo(10, -10);
        targetCtx.stroke();
      } else {
        targetCtx.strokeStyle = THEMES[activeTheme].difficult.accent;
        targetCtx.lineWidth = 3;
        targetCtx.beginPath();
        targetCtx.moveTo(-12, -6); targetCtx.lineTo(-6, -12);
        targetCtx.moveTo(-4, 2); targetCtx.lineTo(2, -4);
        targetCtx.stroke();
      }
    } 
    else if (activeTheme === 'ruins') {
      targetCtx.beginPath();
      targetCtx.arc(-5, -3, 3, 0, Math.PI*2);
      targetCtx.arc(6, 4, 2, 0, Math.PI*2);
      targetCtx.arc(-2, 7, 4, 0, Math.PI*2);
      targetCtx.fill();
      
      targetCtx.fillStyle = THEMES[activeTheme].difficult.stroke;
      targetCtx.beginPath();
      targetCtx.moveTo(3, -12); targetCtx.lineTo(12, -6); targetCtx.lineTo(5, -2);
      targetCtx.closePath();
      targetCtx.fill();
    } 
    else if (activeTheme === 'alien') {
      targetCtx.beginPath();
      targetCtx.moveTo(0, -hexRadius * 0.7);
      targetCtx.lineTo(hexRadius * 0.4, 0);
      targetCtx.lineTo(0, hexRadius * 0.7);
      targetCtx.lineTo(-hexRadius * 0.4, 0);
      targetCtx.closePath();
      targetCtx.fill();
      
      targetCtx.shadowColor = THEMES[activeTheme].difficult.accent;
      targetCtx.shadowBlur = 8;
      targetCtx.fillStyle = "#fff";
      targetCtx.beginPath();
      targetCtx.arc(0, 0, 3, 0, Math.PI*2);
      targetCtx.fill();
    } 
    else if (activeTheme === 'rural') {
      targetCtx.beginPath();
      targetCtx.arc(0, -6, 11, 0, Math.PI*2);
      targetCtx.arc(-8, 5, 9, 0, Math.PI*2);
      targetCtx.arc(8, 5, 9, 0, Math.PI*2);
      targetCtx.closePath();
      targetCtx.fill();
      
      targetCtx.fillStyle = "#451a03";
      targetCtx.fillRect(-2, -2, 4, 4);
    }
    targetCtx.globalAlpha = 1.0;
  } 
  else if (type === 'impassable') {
    targetCtx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    targetCtx.shadowBlur = 6;
    targetCtx.shadowOffsetY = 3;
    
    targetCtx.fillStyle = THEMES[activeTheme].impassable.accent;
    targetCtx.strokeStyle = THEMES[activeTheme].impassable.stroke;
    targetCtx.lineWidth = 2;
    
    if (activeTheme === 'industrial') {
      targetCtx.beginPath();
      targetCtx.arc(0, 0, hexRadius * 0.6, 0, Math.PI*2);
      targetCtx.fill();
      targetCtx.stroke();
      targetCtx.fillStyle = "#ff6b00";
      targetCtx.beginPath();
      targetCtx.arc(0, 0, hexRadius * 0.3, 0, Math.PI*2);
      targetCtx.fill();
    } 
    else if (activeTheme === 'ruins') {
      targetCtx.fillRect(-12, -12, 24, 24);
      targetCtx.strokeRect(-12, -12, 24, 24);
      targetCtx.fillStyle = "#222";
      targetCtx.fillRect(-6, -6, 12, 12);
    } 
    else if (activeTheme === 'alien') {
      targetCtx.beginPath();
      targetCtx.moveTo(0, -hexRadius * 0.8);
      targetCtx.lineTo(hexRadius * 0.5, hexRadius * 0.4);
      targetCtx.lineTo(0, hexRadius * 0.6);
      targetCtx.lineTo(-hexRadius * 0.5, hexRadius * 0.4);
      targetCtx.closePath();
      targetCtx.fill();
      targetCtx.stroke();
    } 
    else if (activeTheme === 'rural') {
      targetCtx.beginPath();
      targetCtx.moveTo(-14, 8);
      targetCtx.lineTo(-16, -10);
      targetCtx.lineTo(4, -16);
      targetCtx.lineTo(14, -4);
      targetCtx.lineTo(5, 14);
      targetCtx.closePath();
      targetCtx.fill();
      targetCtx.stroke();
    }
  } 
  else if (type === 'building') {
    targetCtx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    targetCtx.shadowBlur = 8;
    targetCtx.shadowOffsetY = 4;
    
    targetCtx.fillStyle = THEMES[activeTheme].building.fill;
    targetCtx.strokeStyle = THEMES[activeTheme].building.accent;
    targetCtx.lineWidth = 3;
    
    targetCtx.beginPath();
    targetCtx.arc(0, 0, hexRadius * 0.65, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.stroke();
    
    targetCtx.strokeStyle = "rgba(255,255,255,0.15)";
    targetCtx.lineWidth = 1;
    targetCtx.strokeRect(-8, -8, 16, 16);
    
    targetCtx.fillStyle = THEMES[activeTheme].building.accent;
    targetCtx.fillRect(-4, -4, 8, 8);
  } 
  else if (type === 'ruin') {
    targetCtx.strokeStyle = THEMES[activeTheme].ruin.accent;
    targetCtx.lineWidth = 2.5;
    
    targetCtx.beginPath();
    if (subType % 2 === 0) {
      targetCtx.moveTo(-hexRadius * 0.5, -hexRadius * 0.2);
      targetCtx.lineTo(0, hexRadius * 0.5);
      targetCtx.lineTo(hexRadius * 0.5, -hexRadius * 0.2);
    } else {
      targetCtx.moveTo(-hexRadius * 0.5, hexRadius * 0.2);
      targetCtx.lineTo(0, -hexRadius * 0.5);
      targetCtx.lineTo(hexRadius * 0.5, hexRadius * 0.2);
    }
    targetCtx.stroke();
    
    targetCtx.fillStyle = THEMES[activeTheme].ruin.accent;
    targetCtx.globalAlpha = 0.5;
    targetCtx.fillRect(-2, -2, 4, 4);
    targetCtx.fillRect(8, -8, 3, 3);
    targetCtx.globalAlpha = 1.0;
  }
}

function drawSingleObstacleLineOnContext(targetCtx, x1, y1, x2, y2, style) {
  targetCtx.beginPath();
  
  if (style === 'pipe') {
    targetCtx.strokeStyle = "#475569";
    targetCtx.lineWidth = 6;
    targetCtx.moveTo(x1, y1); targetCtx.lineTo(x2, y2);
    targetCtx.stroke();
    
    targetCtx.beginPath();
    targetCtx.strokeStyle = "#f97316";
    targetCtx.lineWidth = 2.5;
    targetCtx.moveTo(x1, y1); targetCtx.lineTo(x2, y2);
    targetCtx.stroke();
  } 
  else if (style === 'wall') {
    targetCtx.strokeStyle = "#71717a";
    targetCtx.lineWidth = 5;
    targetCtx.setLineDash([6, 3]);
    targetCtx.moveTo(x1, y1); targetCtx.lineTo(x2, y2);
    targetCtx.stroke();
    targetCtx.setLineDash([]);
  } 
  else if (style === 'laser') {
    targetCtx.strokeStyle = "#00ff87";
    targetCtx.lineWidth = 3;
    targetCtx.moveTo(x1, y1); targetCtx.lineTo(x2, y2);
    targetCtx.stroke();
  } 
  else if (style === 'fence') {
    targetCtx.strokeStyle = "#854d0e";
    targetCtx.lineWidth = 3.5;
    targetCtx.moveTo(x1, y1); targetCtx.lineTo(x2, y2);
    targetCtx.stroke();
    
    targetCtx.fillStyle = "#eab308";
    const dx = x2 - x1;
    const dy = y2 - y1;
    const steps = 2;
    for (let i = 0; i <= steps; i++) {
      const px = x1 + dx * (i / steps);
      const py = y1 + dy * (i / steps);
      targetCtx.beginPath();
      targetCtx.arc(px, py, 2.5, 0, Math.PI*2);
      targetCtx.fill();
    }
  }
}
