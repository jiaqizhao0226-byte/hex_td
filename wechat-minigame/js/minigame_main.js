// ============================================================================
// minigame_main.js — 微信小游戏局内战斗入口
// 说明：第一阶段先迁移 Canvas 局内战斗，不迁 DOM 大厅/卡牌页。
// ============================================================================
(function () {
  const wxApi = typeof wx !== "undefined" ? wx : null;
  const canvas = wxApi && wxApi.createCanvas ? wxApi.createCanvas() : (typeof document !== "undefined" ? document.createElement("canvas") : null);
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const sys = wxApi && wxApi.getSystemInfoSync ? wxApi.getSystemInfoSync() : {
    windowWidth: 375,
    windowHeight: 667,
    pixelRatio: 1,
  };

  let screenW = sys.windowWidth || 375;
  let screenH = sys.windowHeight || 667;
  let dpr = Math.min(sys.pixelRatio || 1, 2);
  let gameState = null;
  let lastTime = Date.now();
  let dragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let camStartX = 0;
  let camStartY = 0;
  let toastText = "";
  let toastTimer = 0;
  let inBattleMode = false;
  let safeTop = 0;
  const DRAG_THRESHOLD = 6;

  function resizeCanvas() {
    screenW = sys.windowWidth || screenW;
    screenH = sys.windowHeight || screenH;
    dpr = Math.min(sys.pixelRatio || dpr || 1, 2);
    canvas.width = Math.floor(screenW * dpr);
    canvas.height = Math.floor(screenH * dpr);
    if (canvas.style) {
      canvas.style.width = screenW + "px";
      canvas.style.height = screenH + "px";
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    safeTop = computeSafeTop();
    if (typeof CanvasUI !== "undefined") CanvasUI.setSafeArea(safeTop);
  }

  function computeSafeTop() {
    let top = 0;
    if (sys && typeof sys.statusBarHeight === "number") top = Math.max(top, sys.statusBarHeight + 6);
    if (wxApi && wxApi.getMenuButtonBoundingClientRect) {
      try {
        const menu = wxApi.getMenuButtonBoundingClientRect();
        if (menu && typeof menu.bottom === "number") top = Math.max(top, menu.bottom + 6);
      } catch (e) {}
    }
    if (sys && sys.safeArea && typeof sys.safeArea.top === "number") top = Math.max(top, sys.safeArea.top + 6);
    return Math.min(72, Math.max(0, Math.floor(top)));
  }

  function computeFitHexSize(state, sw, sh) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const key in state.map.tiles) {
      const t = state.map.tiles[key];
      const px = 1.5 * t.q;
      const py = (Math.sqrt(3) / 2 * t.q + Math.sqrt(3) * t.r) * HexGrid.PERSPECTIVE_Y;
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (py < minY) minY = py; if (py > maxY) maxY = py;
    }
    const rawW = (maxX - minX) + 2.4;
    const rawH = (maxY - minY) + 2.4;
    // 与 H5 保持一致：视角再拉近，地图明显大于屏幕，通过拖动查看完整地图。
    const sizeByW = (sw * 1.32) / rawW;
    const sizeByH = (sh * 1.20) / rawH;
    return Math.max(28, Math.floor(Math.min(sizeByW, sizeByH)));
  }

  function startBattle() {
    resizeCanvas();
    gameState = GameState.New();
    const hexSize = computeFitHexSize(gameState, screenW, screenH);
    HexGrid.Init(hexSize);
    Renderer.Init(screenW, screenH, gameState);
    AI.thinkTimer = 2.0;
    inBattleMode = true;
    if (typeof CanvasUI !== "undefined") CanvasUI.screen = "battle";
  }

  function showToast(text) {
    toastText = text;
    toastTimer = 1.2;
    if (typeof CanvasUI !== "undefined") CanvasUI.showToast(text);
  }

  function update(dt) {
    if (typeof CanvasUI !== "undefined") {
      const action = CanvasUI.update(dt);
      if (action === "startBattle") startBattle();
    }
    if (!inBattleMode || !gameState || gameState.gameOver) return;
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
    if (toastTimer > 0) toastTimer -= dt;
  }

  function drawHudLegacy() {
    if (!gameState) return;
    ctx.save();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = "12px sans-serif";
    ctx.fillStyle = "rgba(0,0,0,0.58)";
    roundRect(ctx, 8, 12, 92, 46, 8); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillText(gameState.player.name, 16, 24);
    ctx.fillStyle = "#ffd84c"; ctx.fillText("🪙 " + gameState.player.gold, 16, 40);
    ctx.fillStyle = "#cfd8dc"; ctx.fillText("👥 " + gameState.player.population + "/" + gameState.player.maxPopulation, 16, 54);

    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(0,0,0,0.58)";
    roundRect(ctx, screenW - 100, 12, 92, 46, 8); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillText(gameState.enemy.name, screenW - 16, 24);
    ctx.fillStyle = "#ffd84c"; ctx.fillText("🪙 " + gameState.enemy.gold, screenW - 16, 40);
    ctx.fillStyle = "#cfd8dc"; ctx.fillText("👥 " + gameState.enemy.population + "/" + gameState.enemy.maxPopulation, screenW - 16, 54);

    const m = Math.floor(gameState.timer / 60);
    const s = Math.floor(gameState.timer % 60);
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(0,0,0,0.68)";
    roundRect(ctx, screenW / 2 - 35, 14, 70, 30, 8); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "18px sans-serif";
    ctx.fillText(m + ":" + (s < 10 ? "0" : "") + s, screenW / 2, 30);

    ctx.textAlign = "left";
    ctx.font = "13px sans-serif";
    ctx.fillStyle = "rgba(0,0,0,0.62)";
    roundRect(ctx, 12, screenH - 46, 92, 32, 15); ctx.fill();
    ctx.fillStyle = "#ffd84c";
    ctx.fillText("🪙 " + gameState.player.gold, 28, screenH - 30);

    if (toastTimer > 0 && toastText) {
      ctx.textAlign = "center";
      ctx.font = "13px sans-serif";
      const w = Math.min(260, ctx.measureText(toastText).width + 30);
      ctx.fillStyle = "rgba(0,0,0,0.75)";
      roundRect(ctx, screenW / 2 - w / 2, 70, w, 28, 14); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillText(toastText, screenW / 2, 84);
    }

    if (gameState.gameOver) {
      ctx.fillStyle = "rgba(0,0,0,0.62)";
      ctx.fillRect(0, 0, screenW, screenH);
      ctx.textAlign = "center";
      ctx.font = "28px sans-serif";
      ctx.fillStyle = gameState.winner === "player" ? "#ffd84c" : "#ff6b6b";
      ctx.fillText(gameState.winner === "player" ? "VICTORY" : gameState.winner === "enemy" ? "DEFEAT" : "DRAW", screenW / 2, screenH / 2 - 10);
      ctx.font = "14px sans-serif";
      ctx.fillStyle = "#fff";
      ctx.fillText("点击屏幕重新开始", screenW / 2, screenH / 2 + 24);
    }
    ctx.restore();
  }

  function loop() {
    const now = Date.now();
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    update(dt);
    if (inBattleMode && gameState) Renderer.Draw(ctx, gameState, screenW, screenH);
    else ctx.clearRect(0, 0, screenW, screenH);
    if (typeof CanvasUI !== "undefined") CanvasUI.draw(ctx, { screenW, screenH, gameState, safeTop });
    else drawHudLegacy();
    const raf = wxApi && wxApi.requestAnimationFrame ? wxApi.requestAnimationFrame : requestAnimationFrame;
    raf(loop);
  }

  function handleTap(x, y) {
    if (typeof CanvasUI !== "undefined") {
      const action = CanvasUI.handleTap(x, y, { screenW, screenH, gameState });
      if (action === "startBattle") startBattle();
      if (action === "restartToLobby") { gameState = null; inBattleMode = false; }
      if (action !== "battleTap") return;
    }
    if (!inBattleMode || !gameState || gameState.gameOver) return;
    const qr = Renderer.ScreenToAxial(x, y);
    const key = HexGrid.Key(qr[0], qr[1]);
    const node = gameState.map.nodes[key];
    if (node && node.owner === MapData.OWNER.NONE && node.cost) {
      const ok = GameState.TryPurchaseNode(gameState, key, "player");
      if (!ok) showToast("无法购买：金币不足或未解锁");
    }
  }

  function beginDrag(x, y) {
    dragging = true;
    dragMoved = false;
    dragStartX = x;
    dragStartY = y;
    camStartX = Renderer.cameraX;
    camStartY = Renderer.cameraY;
  }

  function moveDrag(x, y) {
    if (!dragging) return;
    const dx = x - dragStartX;
    const dy = y - dragStartY;
    if (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD) dragMoved = true;
    if (inBattleMode && gameState) Renderer.SetCamera(camStartX + dx, camStartY + dy, screenW, screenH);
  }

  function endDrag(x, y) {
    if (!dragging) return;
    dragging = false;
    if (!dragMoved) handleTap(x, y);
  }

  function getTouchPoint(e) {
    const t = e && (e.touches && e.touches[0] || e.changedTouches && e.changedTouches[0]);
    if (!t) return null;
    return { x: t.clientX, y: t.clientY };
  }

  if (wxApi) {
    wxApi.onTouchStart(e => { const p = getTouchPoint(e); if (p) beginDrag(p.x, p.y); });
    wxApi.onTouchMove(e => { const p = getTouchPoint(e); if (p) moveDrag(p.x, p.y); });
    wxApi.onTouchEnd(e => { const p = getTouchPoint(e); if (p) endDrag(p.x, p.y); else dragging = false; });
  } else if (canvas.addEventListener) {
    document.body.appendChild(canvas);
    canvas.addEventListener("mousedown", e => beginDrag(e.clientX, e.clientY));
    canvas.addEventListener("mousemove", e => moveDrag(e.clientX, e.clientY));
    window.addEventListener("mouseup", e => endDrag(e.clientX, e.clientY));
  }

  function roundRect(c, x, y, w, h, r) {
    if (w < 2 * r) r = w / 2;
    if (h < 2 * r) r = h / 2;
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  resizeCanvas();
  if (typeof CanvasUI !== "undefined") CanvasUI.init();
  loop();
})();

if (typeof module !== "undefined") module.exports = {};
