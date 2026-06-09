// ============================================================================
// main.js — 对应 scripts/main.lua
// 生命周期 / HUD 同步 / 主循环 / 输入
// ============================================================================
let canvas, ctx;
let gameState = null;
let screenW = 0, screenH = 0;
let dpr = 1.0;
let lastTime = 0;

let inBattleMode = false; // 是否已经处于局内对战模式
let matchTimerInterval = null;
let matchSeconds = 0;

function Start() {
  canvas = document.getElementById("game-canvas");
  ctx = canvas.getContext("2d");
  Resize();

  // 绑定交互输入
  canvas.addEventListener("mousedown", onPointerDown);
  canvas.addEventListener("mousemove", onPointerMove);
  window.addEventListener("mouseup", onPointerUp);
  canvas.addEventListener("touchstart", onTouchStart, { passive: false });
  canvas.addEventListener("touchmove", onTouchMove, { passive: false });
  canvas.addEventListener("touchend", onTouchEnd, { passive: false });
  window.addEventListener("resize", Resize);
  RenderCardsPage();
  if (typeof CanvasUI !== "undefined") {
    CanvasUI.init();
    CanvasUI.setSafeArea(0);
  }
  document.getElementById("game-canvas").style.display = "block";
  document.getElementById("lobby-panel").style.display = "none";
  document.getElementById("cards-panel").style.display = "none";
  document.getElementById("match-overlay").style.display = "none";

  lastTime = performance.now();
  requestAnimationFrame(Loop);
}

// 计算让整张地图刚好一屏装下的格子半径
// AxialToPixel 对 size 线性，故先用 size=1 求地图原始范围，再按屏幕缩放
function ComputeFitHexSize(state, sw, sh) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const key in state.map.tiles) {
    const t = state.map.tiles[key];
    const px = 1.5 * t.q;
    const py = (Math.sqrt(3) / 2 * t.q + Math.sqrt(3) * t.r) * HexGrid.PERSPECTIVE_Y;
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (py < minY) minY = py; if (py > maxY) maxY = py;
  }
  const rawW = (maxX - minX) + 2.4; // +2.4 ≈ 两侧各 1.2*size 的留白
  const rawH = (maxY - minY) + 2.4;
  // 视角再拉近：地图明显大于屏幕，通过拖动查看完整地图。
  const sizeByW = (sw * 1.32) / rawW;
  const sizeByH = (sh * 1.20) / rawH; // 允许地图超出屏幕，通过拖动查看左右/上下
  return Math.max(28, Math.floor(Math.min(sizeByW, sizeByH)));
}

function Resize() {
  const wrap = document.getElementById("game-container");
  screenW = wrap.clientWidth;
  screenH = wrap.clientHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = screenW * dpr;
  canvas.height = screenH * dpr;
  canvas.style.width = screenW + "px";
  canvas.style.height = screenH + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (gameState) {
    const hexSize = ComputeFitHexSize(gameState, screenW, screenH);
    HexGrid.Init(hexSize);
    Renderer.Init(screenW, screenH, gameState);
  }
}

let paused = false;

function Loop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  if (typeof CanvasUI !== "undefined") {
    const action = CanvasUI.update(dt);
    if (action === "startBattle") StartCanvasBattle();
  }
  if (inBattleMode && gameState && !gameState.gameOver && !paused) HandleUpdate(dt);
  if (inBattleMode && gameState) Renderer.Draw(ctx, gameState, screenW, screenH);
  else {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, screenW, screenH);
  }
  if (typeof CanvasUI !== "undefined") CanvasUI.draw(ctx, { screenW, screenH, gameState, safeTop: 0 });
  requestAnimationFrame(Loop);
}

function TogglePause() {
  paused = !paused;
  const btn = document.getElementById("pauseBtn");
  if (btn) btn.textContent = paused ? "▶ 继续" : "⏸ 暂停";
  Toast(paused ? "已暂停：所有自动行为停止" : "已继续");
}

function HandleUpdate(dt) {
  GameState.UpdateBaseGold(gameState, dt);
  GameState.UpdateTimer(gameState, dt);
  GameState.UpdateMines(gameState, dt);
  GameState.UpdateNodeFeedback(gameState, dt);
  Units.UpdateBarracks(gameState, dt);
  Units.UpdateUnits(gameState, dt);
  Units.UpdateTowers(gameState, dt);
  Units.UpdateBaseDefense(gameState, dt);
  Units.UpdateUnderAttackTimers(gameState, dt);
  GameState.RemoveDeadUnits(gameState);
  AI.Update(gameState, dt);
  GameState.CheckWinCondition(gameState);
  UpdateHUD();
  if (gameState.gameOver) ShowGameOver();
}

function UpdateHUD() {
  const m = Math.floor(gameState.timer / 60);
  const s = Math.floor(gameState.timer % 60);
  document.getElementById("timer").textContent = m + ":" + (s < 10 ? "0" : "") + s;
  document.getElementById("goldDisplay").textContent = gameState.player.gold;
  document.getElementById("playerGold").textContent = "🪙 " + gameState.player.gold;
  document.getElementById("playerPop").textContent = "👥 " + gameState.player.population + "/" + gameState.player.maxPopulation;
  document.getElementById("enemyGold").textContent = "🪙 " + gameState.enemy.gold;
  document.getElementById("enemyPop").textContent = "👥 " + gameState.enemy.population + "/" + gameState.enemy.maxPopulation;
}

let gameOverShown = false;
function ShowGameOver() {
  if (gameOverShown) return;
  gameOverShown = true;
  // 局内结算也改用 CanvasUI 绘制，和微信小游戏保持一致。
  if (typeof CanvasUI !== "undefined") return;
  const panel = document.getElementById("gameOverPanel");
  panel.style.display = "flex";
  const title = document.getElementById("gameOverTitle");
  const sub = document.getElementById("gameOverSub");
  if (gameState.winner === "player") { title.textContent = "VICTORY!"; title.style.color = "#ffd700"; sub.textContent = "Enemy base destroyed!"; }
  else if (gameState.winner === "enemy") { title.textContent = "DEFEAT"; title.style.color = "#ff6b6b"; sub.textContent = "Your base was destroyed..."; }
  else { title.textContent = "DRAW"; title.style.color = "#fff"; sub.textContent = "Time's up!"; }
}

function RestartGame() {
  inBattleMode = false;
  gameState = null;
  gameOverShown = false;
  paused = false;

  // 隐藏局内，显示大厅
  document.getElementById("game-canvas").style.display = "none";
  document.getElementById("top-hud").style.display = "none";
  document.getElementById("bottom-hud").style.display = "none";
  document.getElementById("pauseBtn").style.display = "none";
  document.getElementById("videoTag").style.display = "none";
  document.getElementById("help").style.display = "none";
  document.getElementById("gameOverPanel").style.display = "none";

  document.getElementById("lobby-panel").style.display = "flex";
  document.getElementById("lobby-panel").style.opacity = "1";
}

// ============================================================================
// 匹配与生命周期跳转控制
// ============================================================================
function StartMatching() {
  document.getElementById("match-overlay").style.display = "flex";
  document.getElementById("match-overlay").style.opacity = "1";
  
  // 复位敌方卡片到“匹配中...”状态
  document.getElementById("match-enemy-avatar").textContent = "?";
  document.getElementById("match-enemy-name").textContent = "匹配中...";
  document.getElementById("match-enemy-power").textContent = "战力 ???";
  document.getElementById("match-enemy-trophies").textContent = "🏆 ???";

  matchSeconds = 0;
  document.getElementById("matchTimer").textContent = "00:00";

  // 周期计时
  clearInterval(matchTimerInterval);
  matchTimerInterval = setInterval(() => {
    matchSeconds++;
    const m = Math.floor(matchSeconds / 60);
    const s = matchSeconds % 60;
    document.getElementById("matchTimer").textContent = (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;

    // 2.5 秒时匹配到对手并显示信息，3.5 秒时淡入局内
    if (matchSeconds === 2) {
      document.getElementById("match-enemy-avatar").textContent = "🐺";
      document.getElementById("match-enemy-name").textContent = "一路向西";
      document.getElementById("match-enemy-power").textContent = "战力 13950";
      document.getElementById("match-enemy-trophies").textContent = "🏆 90";
    } else if (matchSeconds >= 4) {
      clearInterval(matchTimerInterval);
      EnterBattleField();
    }
  }, 1000);
}

function CancelMatching() {
  clearInterval(matchTimerInterval);
  document.getElementById("match-overlay").style.display = "none";
}

function StartCanvasBattle() {
  gameState = GameState.New();
  const hexSize = ComputeFitHexSize(gameState, screenW, screenH);
  HexGrid.Init(hexSize);
  Renderer.Init(screenW, screenH, gameState);
  AI.thinkTimer = 2.0;
  gameOverShown = false;
  paused = false;
  inBattleMode = true;
  if (typeof CanvasUI !== "undefined") CanvasUI.screen = "battle";
}

function EnterBattleField() {
  // 隐藏大厅和匹配遮罩
  document.getElementById("match-overlay").style.display = "none";
  document.getElementById("lobby-panel").style.display = "none";

  // 初始化局内对战状态
  gameState = GameState.New();
  const hexSize = ComputeFitHexSize(gameState, screenW, screenH);
  HexGrid.Init(hexSize);
  Renderer.Init(screenW, screenH, gameState);

  // 显示局内对战 Canvas。局内 HUD 改用 CanvasUI 绘制，H5/微信小游戏保持一致。
  document.getElementById("game-canvas").style.display = "block";
  document.getElementById("top-hud").style.display = "none";
  document.getElementById("bottom-hud").style.display = "none";
  document.getElementById("pauseBtn").style.display = "none";
  document.getElementById("videoTag").style.display = "none";
  document.getElementById("help").style.display = "none";

  inBattleMode = true;
  AI.thinkTimer = 2.0;
  gameOverShown = false;
  paused = false;
  const pb = document.getElementById("pauseBtn");
  if (pb) pb.textContent = "⏸ 暂停";
}

// ============================================================================
// 卡牌 Meta UI
// ============================================================================
function ShowCardsPanel() {
  document.getElementById("lobby-panel").style.display = "none";
  document.getElementById("cards-panel").style.display = "flex";
  RenderCardsPage();
}

function ShowLobbyPanel() {
  document.getElementById("cards-panel").style.display = "none";
  document.getElementById("lobby-panel").style.display = "flex";
}

function RenderCardsPage() {
  if (typeof CardSystem === "undefined") return;
  const res = CardSystem.PLAYER_META.resources;
  const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
  set("metaCrystal", res.crystal);
  set("metaWood", res.wood);
  set("metaGold", res.gold);
  set("metaGem", res.gem);

  const tabs = document.getElementById("deckTabs");
  if (tabs) {
    tabs.innerHTML = CardSystem.PLAYER_META.decks.map(d => `<div class="deck-tab ${d.id===CardSystem.PLAYER_META.activeDeckId?'active':''}" onclick="SwitchDeck(${d.id})">${d.id}</div>`).join("");
  }

  const deckCards = CardSystem.getDeckCards(CardSystem.PLAYER_META.activeDeckId);
  const deckPower = deckCards.reduce((sum, c) => sum + CardSystem.getPower(c), 0);
  set("deckPower", deckPower);
  set("deckCount", deckCards.length + "/8");
  const roleCount = deckCards.reduce((acc,c)=>{ acc[c.role]=(acc[c.role]||0)+1; return acc; }, {});
  set("deckRoleSummary", `矿${roleCount.economy||0} 兵${roleCount.barracks||0} 塔${roleCount.defense||0}`);

  const deckGrid = document.getElementById("deckGrid");
  if (deckGrid) deckGrid.innerHTML = deckCards.map(c => CardTile(c)).join("");
  const allGrid = document.getElementById("allCardGrid");
  if (allGrid) allGrid.innerHTML = CardSystem.getAllCards().map(c => CardTile(c)).join("");
}

function CardTile(card) {
  const meta = CardSystem.getRarityMeta(card.rarity);
  const pct = Math.min(100, Math.round(card.shards / card.shardsRequired * 100));
  const up = CardSystem.canUpgrade(card) ? `<span class="upgrade-dot">↑</span>` : "";
  return `<div class="meta-card" style="--rarity:${meta.color}" onclick="OpenCardDetail('${card.id}')">
    <div class="card-level">Lv.${card.level}</div><div class="card-rarity-name">${meta.name}</div>
    <div class="card-icon">${card.icon}</div><div class="card-name">${card.name}</div>${up}
    <div class="shard-bar"><div class="shard-fill" style="width:${pct}%"></div><div class="shard-txt">${card.shards}/${card.shardsRequired}</div></div>
  </div>`;
}

function SwitchDeck(id) {
  CardSystem.PLAYER_META.activeDeckId = id;
  RenderCardsPage();
}

function OpenCardDetail(cardId) {
  const card = CardSystem.getCard(cardId);
  if (!card) return;
  const meta = CardSystem.getRarityMeta(card.rarity);
  const stats = CardSystem.getComputedStats(card);
  const power = CardSystem.getPower(card);
  const traits = CardSystem.getUnlockedTraits(card);
  const statRows = Object.entries(stats).map(([k,v]) => `<div class="stat-box"><div class="stat-label">${StatLabel(k)}</div><div class="stat-val">${v}</div></div>`).join("");
  const traitRows = traits.map(t => `<div class="trait-item ${t.enabled?'':'locked'}"><div class="trait-hex">${t.enabled?'✓':'锁'}</div><div><div class="trait-name">${t.name}</div><div class="trait-desc">${t.enabled?t.desc:'更高稀有度卡牌可激活更多被动 · '+t.desc}</div></div></div>`).join("");
  const canUp = CardSystem.canUpgrade(card);
  const detail = document.getElementById("cardDetail");
  detail.style.setProperty("--rarity", meta.color);
  detail.innerHTML = `<div class="detail-top"><div class="detail-icon">${card.icon}</div><div><div class="detail-name">${card.name}</div><div class="detail-sub">${meta.name} · ${RoleLabel(card.role)} · Lv.${card.level}</div><div class="detail-power">战力 ${power}</div><div class="detail-sub">碎片 ${card.shards}/${card.shardsRequired} · 升级 🪙${card.upgradeCost.gold||0}</div></div></div>
    <div class="detail-grid">${statRows}</div><div class="trait-list">${traitRows}</div>
    <div class="detail-actions"><button class="upgrade-btn" ${canUp?'':'disabled'} onclick="UpgradeCard('${card.id}')">${canUp?'升级':'碎片/金币不足'}</button><button class="close-detail" onclick="CloseCardDetail()">关闭</button></div>`;
  document.getElementById("cardDetailModal").style.display = "flex";
}

function CloseCardDetail() {
  document.getElementById("cardDetailModal").style.display = "none";
}

function UpgradeCard(cardId) {
  if (CardSystem.upgrade(cardId)) {
    RenderCardsPage();
    OpenCardDetail(cardId);
  }
}

function StatLabel(k) {
  return ({ buildingHp:"建筑血量", productionTime:"生产时间", goldPerCycle:"产金币", attack:"攻击力", unitHp:"单位血量", speed:"速度", range:"攻击范围", attackCooldown:"攻击间隔" })[k] || k;
}
function RoleLabel(role) {
  return ({ economy:"经济", barracks:"兵营", defense:"防御" })[role] || role;
}

// --- 输入：区分「点击购买」与「拖动平移摄像头」 ---
let dragging = false;
let dragMoved = false;
let dragStartX = 0, dragStartY = 0;
let camStartX = 0, camStartY = 0;
const DRAG_THRESHOLD = 6; // 像素，超过视为拖动而非点击

function onPointerDown(e) {
  const rect = canvas.getBoundingClientRect();
  beginDrag(e.clientX - rect.left, e.clientY - rect.top);
}
function onPointerMove(e) {
  if (!dragging) return;
  const rect = canvas.getBoundingClientRect();
  moveDrag(e.clientX - rect.left, e.clientY - rect.top);
}
function onPointerUp(e) {
  if (!dragging) return;
  const rect = canvas.getBoundingClientRect();
  endDrag(e.clientX - rect.left, e.clientY - rect.top);
}

function onTouchStart(e) {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const t = e.touches[0];
  beginDrag(t.clientX - rect.left, t.clientY - rect.top);
}
function onTouchMove(e) {
  e.preventDefault();
  if (!dragging) return;
  const rect = canvas.getBoundingClientRect();
  const t = e.touches[0];
  moveDrag(t.clientX - rect.left, t.clientY - rect.top);
}
function onTouchEnd(e) {
  e.preventDefault();
  if (!dragging) return;
  const rect = canvas.getBoundingClientRect();
  const t = (e.changedTouches && e.changedTouches[0]) || null;
  if (t) endDrag(t.clientX - rect.left, t.clientY - rect.top);
  else { dragging = false; }
}

function beginDrag(x, y) {
  dragging = true; dragMoved = false;
  dragStartX = x; dragStartY = y;
  camStartX = Renderer.cameraX; camStartY = Renderer.cameraY;
}
function moveDrag(x, y) {
  const dx = x - dragStartX, dy = y - dragStartY;
  if (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD) dragMoved = true;
  if (inBattleMode && gameState) Renderer.SetCamera(camStartX + dx, camStartY + dy, screenW, screenH);
}
function endDrag(x, y) {
  dragging = false;
  if (!dragMoved) HandleGameClick(x, y); // 没怎么移动 → 视为点击购买
}

function HandleGameClick(logicalX, logicalY) {
  if (typeof CanvasUI !== "undefined") {
    const action = CanvasUI.handleTap(logicalX, logicalY, { screenW, screenH, gameState });
    if (action === "startBattle") StartCanvasBattle();
    if (action === "restartToLobby") { gameState = null; inBattleMode = false; }
    if (action !== "battleTap") return;
  }
  if (!inBattleMode || !gameState || gameState.gameOver) return;
  const qr = Renderer.ScreenToAxial(logicalX, logicalY);
  const key = HexGrid.Key(qr[0], qr[1]);
  const node = gameState.map.nodes[key];
  if (node && node.owner === MapData.OWNER.NONE && node.cost) {
    const ok = GameState.TryPurchaseNode(gameState, key, "player");
    if (!ok) Toast("无法购买（金币不足或未解锁）");
  }
}

let toastT;
function Toast(msg) {
  if (inBattleMode && typeof CanvasUI !== "undefined") {
    CanvasUI.showToast(msg);
    return;
  }
  const el = document.getElementById("toast");
  el.textContent = msg; el.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("show"), 1400);
}

window.addEventListener("load", Start);
