// ============================================================================
// renderer.js — 视频还原版 Canvas 2D 绘制
// 目标：尽量贴近录屏里的橙/紫领地、悬浮购买气泡、建造进度、城堡外墙。
// Canvas 调用仍保持接近 NanoVG，后续方便回译。
// ============================================================================
const Renderer = {
  COLORS: {
    playerTile:  [216, 132,  52, 255],  // 视频中玩家侧偏橙/沙地
    enemyTile:   [116,  78, 174, 255],  // 视频中敌方侧偏紫
    waterTile:   [182, 219, 235, 255],
    neutralTile: [197, 205, 210, 255],
    ruinTile:    [125, 120, 112, 255],
    tileBorder:  [255, 255, 255, 105],
    wallDark:    [ 74,  78,  86, 255],
    wallMid:     [126, 130, 137, 255],
    wallLight:   [184, 188, 195, 255],
    bubbleBg:    [ 35,  39,  49, 225],
    bubbleRing:  [255, 255, 255, 225],
    nodePlayer:  [226, 145,  58, 255],
    nodeEnemy:   [127,  84, 190, 255],
    unitPlayer:  [ 70, 196, 104, 255],  // 视频里玩家兵偏绿色
    unitEnemy:   [230,  69,  83, 255],
    hpGreen:     [ 46, 204, 113, 255],
    hpRed:       [231,  76,  60, 255],
    hpBg:        [  0,   0,   0, 160],
    textWhite:   [255, 255, 255, 255],
    textGold:    [255, 220,  84, 255],
    background:  [109, 188, 223, 255],
  },
  cameraX: 0, cameraY: 0, scale: 1.0,
  ctx: null,
  mapMinX: 0, mapMaxX: 0, mapMinY: 0, mapMaxY: 0,

  ComputeBounds(state) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const margin = HexGrid.HEX_SIZE * 1.2;
    for (const key in state.map.tiles) {
      const t = state.map.tiles[key];
      const p = HexGrid.AxialToPixel(t.q, t.r);
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    this.mapMinX = minX - margin; this.mapMaxX = maxX + margin;
    this.mapMinY = minY - margin; this.mapMaxY = maxY + margin;
  },

  Init(screenW, screenH, state) {
    if (state) this.ComputeBounds(state);
    const centerQ = state && state.map ? state.map.playerBase[0] : 0;
    const centerR = state && state.map ? state.map.playerBase[1] - 6.2 : 9.5;
    const c = HexGrid.AxialToPixel(centerQ, centerR);
    this.cameraX = screenW / 2 - c[0];
    this.cameraY = screenH * 0.52 - c[1];
    this.ClampCamera(screenW, screenH);
  },

  SetCamera(x, y, screenW, screenH) {
    this.cameraX = x; this.cameraY = y;
    this.ClampCamera(screenW, screenH);
  },

  ClampCamera(screenW, screenH) {
    const minCamX = screenW - this.mapMaxX;
    const maxCamX = -this.mapMinX;
    if (this.cameraX < minCamX) this.cameraX = minCamX;
    if (this.cameraX > maxCamX) this.cameraX = maxCamX;

    const minCamY = screenH - this.mapMaxY;
    const maxCamY = -this.mapMinY;
    if (this.cameraY < minCamY) this.cameraY = minCamY;
    if (this.cameraY > maxCamY) this.cameraY = maxCamY;
  },

  _rgba(c) { return `rgba(${c[0]},${c[1]},${c[2]},${c[3] / 255})`; },

  Draw(ctx, state, screenW, screenH) {
    this.ctx = ctx;
    this.DrawBackground(ctx, screenW, screenH);
    ctx.save();
    ctx.translate(this.cameraX, this.cameraY);
    this.DrawTiles(ctx, state);
    this.DrawCastleWalls(ctx, state);
    this.DrawNodes(ctx, state);
    this.DrawUnits(ctx, state);
    this.DrawProjectiles(ctx, state);
    this.DrawKillGoldBursts(ctx, state);
    ctx.restore();
  },

  DrawBackground(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#8fd4f3");
    g.addColorStop(0.45, "#bfe8f7");
    g.addColorStop(1, "#84b9d6");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  },

  DrawTiles(ctx, state) {
    const size = HexGrid.HEX_SIZE;
    for (const key in state.map.tiles) {
      const tile = state.map.tiles[key];
      const p = HexGrid.AxialToPixel(tile.q, tile.r);
      const node = state.map.nodes[key];
      if (node && node.flipDuration && node.flipTimer != null && node.flipTimer < node.flipDuration) {
        this.DrawFlippingHexTile(ctx, p[0], p[1], tile, node, state);
        continue;
      }
      let color;
      if (tile.terrain === MapData.TERRAIN.PLAYER) color = this.COLORS.playerTile;
      else if (tile.terrain === MapData.TERRAIN.ENEMY) color = this.COLORS.enemyTile;
      else if (tile.terrain === MapData.TERRAIN.WATER) color = this.COLORS.waterTile;
      else if (tile.terrain === MapData.TERRAIN.RUIN) color = this.COLORS.ruinTile;
      else color = this.COLORS.neutralTile;
      this.DrawHexagon(ctx, p[0], p[1], size - 1, color);
      this.DrawSnowCap(ctx, p[0], p[1], size - 1);
      this.DrawHexagonStroke(ctx, p[0], p[1], size - 1, this.COLORS.tileBorder, 1.0);
    }
  },

  GetTerrainColor(terrain) {
    if (terrain === MapData.TERRAIN.PLAYER) return this.COLORS.playerTile;
    if (terrain === MapData.TERRAIN.ENEMY) return this.COLORS.enemyTile;
    if (terrain === MapData.TERRAIN.WATER) return this.COLORS.waterTile;
    if (terrain === MapData.TERRAIN.RUIN) return this.COLORS.ruinTile;
    return this.COLORS.neutralTile;
  },

  DrawFlippingHexTile(ctx, cx, cy, tile, node, state) {
    const size = HexGrid.HEX_SIZE - 1;
    const t = Math.max(0, Math.min(1, (node.flipTimer || 0) / Math.max(0.001, node.flipDuration || 0.58)));
    const firstHalf = t < 0.5;
    const local = firstHalf ? t / 0.5 : (t - 0.5) / 0.5;
    const sx = Math.max(0.08, Math.abs(Math.cos(Math.PI * t)));
    const terrain = firstHalf ? (node.flipFromTerrain || tile.terrain) : tile.terrain;
    const canRevealPending = node.owner === MapData.OWNER.PLAYER;
    const faceType = firstHalf ? (canRevealPending ? (node.flipFromType || node.nodeType) : MapData.NODE_TYPE.RANDOM) : node.nodeType;
    const faceCost = firstHalf ? (canRevealPending ? (node.flipFromCost || node.cost || 0) : 0) : (node.cost || 0);
    const faceNode = { ...node, nodeType: faceType, cost: faceCost };

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, 1);
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;

    const baseColor = firstHalf ? this.GetTerrainColor(terrain) : this.GetTerrainColor(tile.terrain);
    this.DrawHexagon(ctx, 0, 0, size, baseColor);
    this.DrawSnowCap(ctx, 0, 0, size);
    this.DrawHexagonStroke(ctx, 0, 0, size, firstHalf ? [255,255,255,160] : [255,234,125,235], firstHalf ? 1.3 : 2.4);
    ctx.shadowBlur = 0;

    if (!canRevealPending) {
      // 敌方翻牌全程只显示统一隐藏符号，不显示最终结果/品级，避免提前读出敌方牌型。
      this.DrawHiddenPendingMark(ctx, 0, -1);
    } else if (firstHalf) {
      this.DrawPurchaseSimpleIcon(ctx, 0, -7, faceNode);
      if (faceCost > 0) this._text(ctx, 0, 14, "🪙" + faceCost, 12, this.COLORS.textGold);
    } else {
      this.DrawFlipResultIcon(ctx, 0, -2, node);
      if (local < 0.45) {
        ctx.strokeStyle = this._rgba([255, 236, 130, 200]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, size * (0.65 + local * 0.35), 0, Math.PI * 2);
        ctx.stroke();
      }
      this.DrawRarityRevealBadge(ctx, 0, -size * 0.78, node, 0);
    }
    ctx.restore();
  },

  DrawHiddenPendingMark(ctx, x, y) {
    // 敌方未知格统一符号：不用问号，避免和己方25问号混淆。
    this.DrawUnknownEnemyGlyph(ctx, x, y);
  },

  DrawEnemyPendingMark(ctx, x, y) {
    this.DrawUnknownEnemyGlyph(ctx, x, y - 2);
  },

  DrawUnknownEnemyGlyph(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = "rgba(255,255,255,0.82)";
    ctx.fillStyle = "rgba(38,22,62,0.42)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(9, 0);
    ctx.lineTo(0, 9);
    ctx.lineTo(-9, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    ctx.fill();
    ctx.restore();
  },

  DrawSnowCap(ctx, cx, cy, size) {
    const corners = HexGrid.GetHexCorners(cx, cy, size);
    ctx.beginPath();
    ctx.moveTo(corners[3][0] * 0.15 + corners[2][0] * 0.85, corners[3][1] * 0.15 + corners[2][1] * 0.85);
    ctx.lineTo(corners[2][0], corners[2][1]);
    ctx.lineTo(corners[1][0], corners[1][1]);
    ctx.lineTo(corners[0][0] * 0.15 + corners[1][0] * 0.85, corners[0][1] * 0.15 + corners[1][1] * 0.85);
    ctx.lineWidth = 3;
    ctx.strokeStyle = this._rgba([255,255,255,130]);
    ctx.stroke();
  },

  IsFortNode(node, owner) {
    if (!node) return false;
    if (node.owner !== owner) return false;
    if (node.nodeType === MapData.NODE_TYPE.RUIN) return false;
    if (node.flipDuration && node.flipTimer != null && node.flipTimer < node.flipDuration) return false;
    return node.nodeState === MapData.NODE_STATE.OWNED;
  },

  HasAdjacentFortNode(state, node, owner) {
    if (!this.IsFortNode(node, owner)) return false;
    for (const d of HexGrid.DIRECTIONS) {
      const nk = HexGrid.Key(node.q + d[0], node.r + d[1]);
      if (this.IsFortNode(state.map.nodes[nk], owner)) return true;
    }
    return false;
  },

  // 平顶 axial 六边形的“邻居方向”与“共享边顶点”不是同一个顺序。
  // 顶点顺序：0右、1右下、2左下、3左、4左上、5右上。
  // 方向顺序：E、NE、NW、W、SW、SE。
  // 每个方向对应的共享边起点如下；之前用 dir 直接当边，城墙就会断/错位。
  WALL_EDGE_BY_DIR: [0, 5, 4, 3, 2, 1],

  DrawCastleWalls(ctx, state) {
    const owners = [MapData.OWNER.PLAYER, MapData.OWNER.ENEMY];
    for (const owner of owners) {
      const edges = this.BuildOuterWallEdges(state, owner);
      this.DrawWallEdgeBatch(ctx, edges, owner);
    }
  },

  BuildOuterWallEdges(state, owner) {
    const edges = [];
    const size = HexGrid.HEX_SIZE * 0.99;
    for (const key in state.map.nodes) {
      const node = state.map.nodes[key];
      if (!this.IsFortNode(node, owner)) continue;
      // 原产品城墙只在“连成片”的己方区域外圈出现。
      // 单独孤立的建筑/空地不画城墙，至少两个相邻己方节点才形成外墙。
      if (!this.HasAdjacentFortNode(state, node, owner)) continue;

      const p = HexGrid.AxialToPixel(node.q, node.r);
      const corners = HexGrid.GetHexCorners(p[0], p[1], size);

      for (let dir = 0; dir < 6; dir++) {
        const d = HexGrid.DIRECTIONS[dir];
        const nk = HexGrid.Key(node.q + d[0], node.r + d[1]);
        const next = state.map.nodes[nk];

        // 只画建筑群的最外围：同阵营相邻节点之间的内部边完全不画。
        if (this.IsFortNode(next, owner)) continue;

        const edgeStart = this.WALL_EDGE_BY_DIR[dir];
        const a = corners[edgeStart];
        const b = corners[(edgeStart + 1) % 6];
        edges.push({ a, b });
      }
    }
    return edges;
  },

  DrawWallEdgeBatch(ctx, edges, owner) {
    if (!edges.length) return;
    const tint = owner === "player" ? [250, 202, 145, 255] : [206, 184, 235, 255];

    // 先统一画所有外围边，再给所有角点补圆形连接帽，视觉上就是一整圈闭合城墙。
    this.StrokeWallPass(ctx, edges, 10, this.COLORS.wallDark, 2);
    this.DrawWallCornerCaps(ctx, edges, 5.4, this.COLORS.wallDark, 2);
    this.StrokeWallPass(ctx, edges, 6.2, this.COLORS.wallMid, 0);
    this.DrawWallCornerCaps(ctx, edges, 3.4, this.COLORS.wallMid, 0);
    this.StrokeWallPass(ctx, edges, 2.2, tint, -1.5);
    this.DrawWallCornerCaps(ctx, edges, 1.7, tint, -1.5);

    // 小垛口/石块颗粒：沿最外圈边均匀撒点，避免看起来像普通描边。
    for (const e of edges) {
      for (let t = 0.22; t <= 0.78; t += 0.28) {
        const x = e.a[0] + (e.b[0] - e.a[0]) * t;
        const y = e.a[1] + (e.b[1] - e.a[1]) * t - 1.5;
        ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = this._rgba(this.COLORS.wallLight); ctx.fill();
      }
    }
  },

  StrokeWallPass(ctx, edges, width, color, yOffset) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = width;
    ctx.strokeStyle = this._rgba(color);
    ctx.beginPath();
    for (const e of edges) {
      ctx.moveTo(e.a[0], e.a[1] + yOffset);
      ctx.lineTo(e.b[0], e.b[1] + yOffset);
    }
    ctx.stroke();
    ctx.restore();
  },

  DrawWallCornerCaps(ctx, edges, radius, color, yOffset) {
    const seen = new Set();
    ctx.fillStyle = this._rgba(color);
    for (const e of edges) {
      for (const p of [e.a, e.b]) {
        const k = Math.round(p[0] * 10) + "," + Math.round((p[1] + yOffset) * 10);
        if (seen.has(k)) continue;
        seen.add(k);
        ctx.beginPath();
        ctx.arc(p[0], p[1] + yOffset, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },

  DrawNodes(ctx, state) {
    for (const key in state.map.nodes) {
      const node = state.map.nodes[key];
      const p = HexGrid.AxialToPixel(node.q, node.r);
      this.DrawNode(ctx, p[0], p[1], node, state);
    }
  },

  DrawNode(ctx, px, py, node, state) {
    if (node.flipDuration && node.flipTimer != null && node.flipTimer < node.flipDuration && node.nodeState === MapData.NODE_STATE.OWNED) {
      return;
    }
    if (node.nodeType === MapData.NODE_TYPE.RUIN) { this.DrawRuins(ctx, px, py, node); return; }
    else if (node.nodeType === MapData.NODE_TYPE.BASE) this.DrawBase(ctx, px, py, node);
    else if (node.nodeState === MapData.NODE_STATE.HIDDEN) return;
    else if (node.nodeState === MapData.NODE_STATE.AVAILABLE) {
      const tile = state.map.tiles[HexGrid.Key(node.q, node.r)];
      // 玩家视角：只能看到自己领地上待翻牌/可购买格子的具体类型和价格。
      // 敌方领地上的待翻牌格只显示统一符号：知道敌方解锁了哪些格子，但不知道具体类型/价格。
      if (tile && tile.terrain === MapData.TERRAIN.PLAYER) {
        this.DrawPurchaseBubble(ctx, px, py, node, state, tile);
      } else if (tile && tile.terrain === MapData.TERRAIN.ENEMY) {
        this.DrawEnemyPendingMark(ctx, px, py);
      }
    }
    else if (node.nodeState === MapData.NODE_STATE.OWNED) this.DrawOwnedNode(ctx, px, py, node);
    if (node.nodeState === MapData.NODE_STATE.OWNED && node.rarityRevealTimer && node.rarityRevealTimer > 0) {
      const progress = 1 - node.rarityRevealTimer / Math.max(0.001, node.rarityRevealDuration || 1.05);
      this.DrawRarityRevealBadge(ctx, px, py - HexGrid.HEX_SIZE * 0.62, node, progress);
    }
  },

  DrawFlipNode(ctx, px, py, node, state) {
    const t = Math.max(0, Math.min(1, (node.flipTimer || 0) / Math.max(0.001, node.flipDuration || 0.58)));
    const firstHalf = t < 0.5;
    const phase = firstHalf ? t / 0.5 : (t - 0.5) / 0.5;
    const sx = Math.max(0.08, Math.abs(Math.cos(Math.PI * t)));
    const radius = HexGrid.HEX_SIZE * 0.52;

    const canRevealPending = node.owner === MapData.OWNER.PLAYER;
    const faceType = firstHalf ? (canRevealPending ? (node.flipFromType || MapData.NODE_TYPE.RANDOM) : MapData.NODE_TYPE.RANDOM) : node.nodeType;
    const faceCost = firstHalf ? (canRevealPending ? (node.flipFromCost || node.cost || 0) : 0) : (node.cost || 0);
    const faceNode = { ...node, nodeType: faceType, cost: faceCost };

    ctx.save();
    ctx.translate(px, py);
    ctx.scale(sx, 1);
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 5;

    const ownerColor = node.owner === "player" ? this.COLORS.nodePlayer : this.COLORS.nodeEnemy;
    const baseColor = firstHalf ? [38, 42, 54, 240] : ownerColor;
    this.DrawHexagon(ctx, 0, 0, radius, baseColor);
    this.DrawHexagonStroke(ctx, 0, 0, radius, firstHalf ? [255,255,255,210] : [255,240,180,230], firstHalf ? 2 : 2.5);
    ctx.shadowBlur = 0;

    if (!canRevealPending) {
      this.DrawHiddenPendingMark(ctx, 0, -1);
    } else if (firstHalf) {
      this.DrawPurchaseSimpleIcon(ctx, 0, -6, faceNode);
      if (faceCost > 0) this._text(ctx, 0, radius * 0.48, "🪙" + faceCost, 11, this.COLORS.textGold);
    } else {
      this.DrawFlipResultIcon(ctx, 0, -2, node);
      if (phase < 0.35) {
        ctx.strokeStyle = this._rgba([255, 234, 120, 180]);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, radius + 5 + phase * 10, 0, Math.PI * 2); ctx.stroke();
      }
      this.DrawRarityRevealBadge(ctx, 0, -radius * 0.95, node, 0);
    }
    ctx.restore();
  },

  GetNodeRarityMeta(node) {
    if (!node || node.nodeType === MapData.NODE_TYPE.EMPTY || node.nodeType === MapData.NODE_TYPE.RUIN || node.nodeType === MapData.NODE_TYPE.BASE) return null;
    if (typeof CardSystem === "undefined") return null;
    const card = node.cardId ? CardSystem.getCard(node.cardId) : null;
    const rarity = node.cardRarity || (card && card.rarity);
    if (!rarity) return null;
    return CardSystem.getRarityMeta(rarity);
  },

  HexColorToRgba(hex, alpha) {
    const raw = String(hex || "#ffffff").replace("#", "");
    const full = raw.length === 3 ? raw.split("").map(c => c + c).join("") : raw;
    const num = parseInt(full, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return "rgba(" + r + "," + g + "," + b + "," + alpha + ")";
  },

  DrawRarityRevealBadge(ctx, x, y, node, progress) {
    const meta = this.GetNodeRarityMeta(node);
    if (!meta) return;
    const p = Math.max(0, Math.min(1, progress || 0));
    const alpha = p < 0.72 ? 1 : Math.max(0, 1 - (p - 0.72) / 0.28);
    const lift = p * 12;
    const pop = 1 + Math.max(0, 1 - p * 4) * 0.18;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y - lift);
    ctx.scale(pop, pop);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = this.HexColorToRgba(meta.color, 0.95);
    ctx.shadowBlur = 16;
    const label = meta.name;
    const fontSize = 15;
    ctx.font = "900 " + fontSize + "px -apple-system,\"PingFang SC\",sans-serif";
    const bw = Math.max(52, ctx.measureText(label).width + 26);
    const bh = 25;
    const bx = -bw / 2;
    const by = -bh / 2;
    ctx.fillStyle = this.HexColorToRgba(meta.color, 0.24);
    this._roundRect(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, 0, 1);
    ctx.restore();
  },

  DrawFlipResultIcon(ctx, px, py, node) {
    if (node.nodeType === MapData.NODE_TYPE.EMPTY) {
      // 空地结果：整块六边形已经翻到地面本身，不额外画任何东西。
      return;
    }
    if (node.nodeType === MapData.NODE_TYPE.MINE) return this.DrawMine(ctx, px, py, 18, node.cardId);
    if (node.nodeType === MapData.NODE_TYPE.DEFENSE) return this.DrawTower(ctx, px, py, 18, node.owner, node.cardId);
    if (node.nodeType === MapData.NODE_TYPE.BARRACKS) return this.DrawBarracks(ctx, px, py, 18, node.owner, node.unitTier, node.cardId);
    this.DrawPurchaseSimpleIcon(ctx, px, py, node);
  },

  DrawBase(ctx, px, py, node) {
    const radius = HexGrid.HEX_SIZE * 0.78;
    const ownerColor = node.owner === "player" ? this.COLORS.nodePlayer : this.COLORS.nodeEnemy;
    ctx.save();
    ctx.translate(px, py);
    ctx.fillStyle = this._rgba([72,74,82,255]);
    this._roundRect(ctx, -radius * 0.72, -radius * 0.32, radius * 1.44, radius * 0.88, 5); ctx.fill();
    ctx.fillStyle = this._rgba(ownerColor);
    this._roundRect(ctx, -radius * 0.52, -radius * 0.54, radius * 1.04, radius * 0.75, 5); ctx.fill();
    ctx.fillStyle = this._rgba([246,234,197,255]);
    ctx.beginPath(); ctx.moveTo(-radius * 0.62, -radius * 0.52); ctx.lineTo(0, -radius * 0.94); ctx.lineTo(radius * 0.62, -radius * 0.52); ctx.closePath(); ctx.fill();
    ctx.fillStyle = this._rgba([55,58,66,255]);
    ctx.fillRect(-radius * 0.1, -radius * 0.05, radius * 0.2, radius * 0.55);
    ctx.restore();

    if (node.baseGoldInterval) {
      const progress = (node.baseGoldTimer || 0) / node.baseGoldInterval;
      const ring = this.GetProgressRingLayout(px, py, node, radius);
      this.DrawProgressRing(ctx, ring.x, ring.y, ring.r, progress, [255,220,84,235], ring.w);
      if (node.coinFlashTimer && node.coinFlashTimer > 0) this._text(ctx, ring.x, ring.y - ring.r - 10, "+" + (node.baseGoldAmount || 14), 12, this.COLORS.textGold);
    }

    if (node.maxHp && node.maxHp > 0) {
      const ratio = Math.max(0, node.hp / node.maxHp);
      const barW = radius * 1.8, barH = 5, barX = px - barW/2, barY = py + radius * 0.76;
      ctx.fillStyle = this._rgba([0,0,0,150]); this._roundRect(ctx, barX, barY, barW, barH, 2); ctx.fill();
      ctx.fillStyle = this._rgba(node.owner === "player" ? this.COLORS.hpGreen : this.COLORS.hpRed);
      this._roundRect(ctx, barX, barY, barW * ratio, barH, 2); ctx.fill();
    }
  },

  GetNodeIcon(node) {
    if (node.nodeType === MapData.NODE_TYPE.BARRACKS) return node.cost >= 200 ? "🪖" : "⛑";
    if (node.nodeType === MapData.NODE_TYPE.DEFENSE) return "🛡";
    if (node.nodeType === MapData.NODE_TYPE.MINE) return "💎";
    if (node.nodeType === MapData.NODE_TYPE.RANDOM) return "?";
    if (node.nodeType === MapData.NODE_TYPE.EMPTY) return "";
    if (node.nodeType === MapData.NODE_TYPE.SOLDIER) return "⛑";
    return "•";
  },

  DrawPurchaseBubble(ctx, px, py, node, state, tile) {
    // 原产品购买点不是按钮气泡，而是“简单图标 + 金币数字”。
    // 买得起：数字白色；买不起：数字红色。无底色、无描边框。
    const y = py - HexGrid.HEX_SIZE * 0.12;
    const side = tile && tile.terrain === MapData.TERRAIN.ENEMY ? "enemy" : "player";
    const wallet = state && state[side] ? state[side].gold : 0;
    const canAfford = wallet >= (node.cost || 0);
    const priceColor = canAfford ? [255,255,255,255] : [238, 34, 45, 255];

    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1.4;

    this.DrawPurchaseSimpleIcon(ctx, px, y - 7, node);

    // 小金币 + 价格数字，和原产品一样不加胶囊底。
    const priceY = y + 12;
    const text = String(node.cost || 0);
    const fontSize = 12;
    ctx.font = "700 " + fontSize + "px -apple-system,\"PingFang SC\",sans-serif";
    const textW = ctx.measureText(text).width;
    const coinR = 3.9;
    const startX = px - (coinR * 2 + 3 + textW) / 2;

    ctx.beginPath();
    ctx.arc(startX + coinR, priceY - 0.5, coinR, 0, Math.PI * 2);
    ctx.fillStyle = this._rgba([255, 205, 57, 255]);
    ctx.fill();
    ctx.strokeStyle = this._rgba([167, 109, 20, 255]);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = this._rgba(priceColor);
    ctx.fillText(text, startX + coinR * 2 + 3, priceY);
    ctx.restore();
  },

  DrawPurchaseSimpleIcon(ctx, px, py, node) {
    ctx.save();
    ctx.translate(px, py);
    ctx.fillStyle = this._rgba([255,255,255,245]);
    ctx.strokeStyle = this._rgba([60,60,65,210]);
    ctx.lineWidth = 1.2;

    if (node.nodeType === MapData.NODE_TYPE.DEFENSE) {
      // 简化盾牌
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.quadraticCurveTo(8, -6, 8, 0);
      ctx.quadraticCurveTo(6, 8, 0, 10);
      ctx.quadraticCurveTo(-6, 8, -8, 0);
      ctx.quadraticCurveTo(-8, -6, 0, -8);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (node.nodeType === MapData.NODE_TYPE.MINE) {
      // 简化矿石/水晶
      ctx.beginPath();
      ctx.moveTo(0, -9); ctx.lineTo(8, -1); ctx.lineTo(3, 9); ctx.lineTo(-6, 6); ctx.lineTo(-8, -2); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (node.nodeType === MapData.NODE_TYPE.RANDOM) {
      ctx.font = "900 19px -apple-system,\"PingFang SC\",sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("?", 0, 0);
    } else {
      // 简化兵营/兵：白色头盔。25普通兵点与250兵营点都走这个 icon。
      ctx.beginPath();
      ctx.arc(0, -1, 8, Math.PI, 0, false);
      ctx.lineTo(8, 3);
      ctx.quadraticCurveTo(3, 8, -6, 6);
      ctx.lineTo(-8, 3);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.arc(-3, 1, 1.2, 0, Math.PI * 2);
      ctx.arc(3, 1, 1.2, 0, Math.PI * 2);
      ctx.fillStyle = this._rgba([85,85,90,230]);
      ctx.fill();
    }
    ctx.restore();
  },

  DrawOwnedNode(ctx, px, py, node) {
    const radius = HexGrid.HEX_SIZE * 0.46;
    const color = node.owner === "player" ? this.COLORS.nodePlayer : this.COLORS.nodeEnemy;
    ctx.beginPath(); ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fillStyle = this._rgba(color); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = this._rgba([255,255,255,190]); ctx.stroke();

    if (node.nodeType === MapData.NODE_TYPE.MINE) this.DrawMine(ctx, px, py, radius, node.cardId);
    else if (node.nodeType === MapData.NODE_TYPE.DEFENSE) this.DrawTower(ctx, px, py, radius, node.owner, node.cardId);
    else if (node.nodeType === MapData.NODE_TYPE.BARRACKS) this.DrawBarracks(ctx, px, py, radius, node.owner, node.unitTier, node.cardId);
    else if (node.nodeType === MapData.NODE_TYPE.EMPTY) this.DrawEmptyPlot(ctx, px, py, radius, node);

    if (node.nodeType === MapData.NODE_TYPE.BARRACKS && node.spawnInterval) {
      const progress = node.spawnTimer / node.spawnInterval;
      const ring = this.GetProgressRingLayout(px, py, node, radius);
      this.DrawProgressRing(ctx, ring.x, ring.y, ring.r, progress, [64,222,111,225], ring.w);
    }
    if (node.nodeType === MapData.NODE_TYPE.MINE && node.productionInterval) {
      const progress = (node.productionTimer || 0) / node.productionInterval;
      const flash = node.coinFlashTimer && node.coinFlashTimer > 0;
      const ring = this.GetProgressRingLayout(px, py, node, radius);
      this.DrawProgressRing(ctx, ring.x, ring.y, ring.r, progress, flash ? [255,230,90,255] : [64,222,111,225], flash ? ring.w + 1.4 : ring.w);
      if (flash) this._text(ctx, ring.x, ring.y - ring.r - 10, "+" + (node.productionAmount || 8), 12, this.COLORS.textGold);
    }
    if (node.maxHp && node.maxHp > 0 && node.hp < node.maxHp) {
      const ratio = Math.max(0, node.hp / node.maxHp);
      const barW = radius * 2, barH = 4, barX = px - barW/2, barY = py - radius - 8;
      ctx.fillStyle = this._rgba([0,0,0,160]); this._roundRect(ctx, barX, barY, barW, barH, 2); ctx.fill();
      ctx.fillStyle = this._rgba(node.owner === "player" ? this.COLORS.hpGreen : this.COLORS.hpRed);
      this._roundRect(ctx, barX, barY, barW * ratio, barH, 2); ctx.fill();
    }
  },

  DrawRuins(ctx, px, py, node) {
    const radius = HexGrid.HEX_SIZE * 0.42;
    ctx.save();
    ctx.translate(px, py);
    // 废墟：石块、残垣、裂纹。不可购买，不显示价格气泡。
    ctx.fillStyle = this._rgba([82, 78, 72, 220]);
    ctx.beginPath();
    ctx.ellipse(0, radius * 0.22, radius * 0.82, radius * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    const rocks = [
      [-0.45, 0.05, 0.20], [-0.12, -0.12, 0.24], [0.22, 0.02, 0.18], [0.48, 0.18, 0.14],
      [-0.25, 0.28, 0.14], [0.12, 0.30, 0.16]
    ];
    for (const r of rocks) {
      ctx.fillStyle = this._rgba([126, 122, 114, 235]);
      this._roundRect(ctx, radius * r[0], radius * r[1], radius * r[2], radius * r[2] * 0.72, 2);
      ctx.fill();
    }
    ctx.strokeStyle = this._rgba([42, 40, 38, 160]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-radius * 0.5, radius * 0.16);
    ctx.lineTo(-radius * 0.18, radius * 0.02);
    ctx.lineTo(radius * 0.12, radius * 0.22);
    ctx.lineTo(radius * 0.5, radius * 0.05);
    ctx.stroke();
    ctx.restore();
  },

  DrawSoldierDropPlot(ctx, px, py, radius, node) {
    // 25问号出兵结果：不是“空地”，而是一次性出兵点，留一个小头盔标记避免误解。
    ctx.fillStyle = this._rgba([116, 92, 62, 170]);
    ctx.beginPath();
    ctx.ellipse(px, py + radius * 0.1, radius * 0.58, radius * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = this._rgba([255,232,140,130]);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    this.DrawPurchaseSimpleIcon(ctx, px, py - radius * 0.1, { nodeType: MapData.NODE_TYPE.SOLDIER });
    if (node.resultFlashTimer && node.resultFlashTimer > 0 && node.resultLabel) {
      this._text(ctx, px, py - radius - 10, node.resultLabel, 11, [255,245,160,255]);
    }
  },

  DrawEmptyPlot(ctx, px, py, radius, node) {
    // 25问号翻出空地：不画建筑、不画地基、不画文字，只保留底层六边形地块。
  },

  DrawMine(ctx, px, py, radius, cardId) {
    const card = (typeof CardSystem !== "undefined" && cardId) ? CardSystem.getCard(cardId) : null;
    ctx.fillStyle = this._rgba([104, 224, 235, 255]);
    ctx.beginPath(); ctx.moveTo(px, py - radius * 0.55); ctx.lineTo(px + radius * 0.42, py - radius * 0.05); ctx.lineTo(px, py + radius * 0.45); ctx.lineTo(px - radius * 0.42, py - radius * 0.05); ctx.closePath(); ctx.fill();
    ctx.fillStyle = this._rgba([245,255,255,220]);
    ctx.beginPath(); ctx.arc(px - radius * 0.16, py - radius * 0.16, radius * 0.12, 0, Math.PI * 2); ctx.fill();
    if (card && card.icon !== "💎") this._text(ctx, px, py + radius * 0.05, card.icon, 11, [255,255,255,255]);
  },

  DrawTower(ctx, px, py, radius, owner, cardId) {
    const card = (typeof CardSystem !== "undefined" && cardId) ? CardSystem.getCard(cardId) : null;
    ctx.fillStyle = this._rgba([88, 91, 100, 255]);
    this._roundRect(ctx, px - radius * 0.34, py - radius * 0.36, radius * 0.68, radius * 0.82, 3); ctx.fill();
    ctx.fillStyle = this._rgba(owner === "player" ? [255,209,111,255] : [216,187,255,255]);
    ctx.beginPath(); ctx.moveTo(px - radius * 0.48, py - radius * 0.34); ctx.lineTo(px, py - radius * 0.72); ctx.lineTo(px + radius * 0.48, py - radius * 0.34); ctx.closePath(); ctx.fill();
    if (card) this._text(ctx, px, py + radius * 0.13, card.icon, 10, [255,255,255,255]);
  },

  DrawBarracks(ctx, px, py, radius, owner, tier, cardId) {
    const card = (typeof CardSystem !== "undefined" && cardId) ? CardSystem.getCard(cardId) : null;
    ctx.fillStyle = this._rgba([84, 64, 54, 255]);
    this._roundRect(ctx, px - radius * 0.55, py - radius * 0.34, radius * 1.1, radius * 0.72, 4); ctx.fill();
    ctx.fillStyle = this._rgba(tier === "elite" ? [255,190,74,255] : [238,230,200,255]);
    ctx.beginPath(); ctx.moveTo(px - radius * 0.66, py - radius * 0.28); ctx.lineTo(px, py - radius * 0.7); ctx.lineTo(px + radius * 0.66, py - radius * 0.28); ctx.closePath(); ctx.fill();
    this._text(ctx, px, py + radius * 0.12, card ? card.icon : (tier === "elite" ? "II" : "I"), card ? 13 : 10, [255,255,255,255]);
  },

  GetProgressRingLayout(px, py, node, nodeRadius) {
    // 原产品的读条贴在六边形格子内部、围绕建筑本体，略向屏幕上方偏移以配合斜俯视角。
    if (node.nodeType === MapData.NODE_TYPE.BASE) {
      return {
        x: px,
        y: py - HexGrid.HEX_SIZE * 0.10,
        r: HexGrid.HEX_SIZE * 0.62,
        w: Math.max(2.8, HexGrid.HEX_SIZE * 0.085),
      };
    }
    return {
      x: px,
      y: py - HexGrid.HEX_SIZE * 0.09,
      r: HexGrid.HEX_SIZE * 0.42,
      w: Math.max(2.4, HexGrid.HEX_SIZE * 0.08),
    };
  },

  DrawProgressRing(ctx, cx, cy, radius, progress, color, width) {
    if (progress <= 0) return;
    const w = width || 2.5;
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + Math.PI * 2 * progress;
    // 先画一圈很淡的底轨，避免读条悬空，也更接近原产品环形槽。
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2, false);
    ctx.lineWidth = w;
    ctx.strokeStyle = "rgba(20,30,24,0.28)";
    ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, radius, startAngle, endAngle, false);
    ctx.lineWidth = w; ctx.strokeStyle = this._rgba(color); ctx.stroke();
  },

  DrawUnits(ctx, state) {
    for (const unit of state.units) if (unit.hp > 0) this.DrawUnit(ctx, unit);
  },

  DrawProjectiles(ctx, state) {
    if (!state.projectiles) return;
    for (const p of state.projectiles) {
      if (p.unitClass === "siege") this.DrawSiegeProjectile(ctx, p);
      else this.DrawRangedProjectile(ctx, p);
    }
  },

  DrawKillGoldBursts(ctx, state) {
    if (!state.killGoldBursts || !state.killGoldBursts.length) return;
    for (const burst of state.killGoldBursts) {
      const duration = Math.max(0.001, burst.duration || 0.7);
      const t = Math.max(0, Math.min(1, burst.timer / duration));
      const amount = burst.amount || 1;
      ctx.save();
      ctx.textBaseline = "middle";
      if (amount <= 1) {
        // +1 是轻量经济反馈，不做大号金币特效，避免误导成高额奖励。
        ctx.globalAlpha = 0.82 * t;
        ctx.fillStyle = "rgba(255,215,84,0.95)";
        ctx.strokeStyle = "rgba(92,58,12,0.42)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(burst.x - 7, burst.y, 3.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = '700 10px -apple-system,"PingFang SC",sans-serif';
        ctx.textAlign = "left";
        ctx.fillStyle = "rgba(255,238,158,0.96)";
        ctx.fillText("+1", burst.x - 2, burst.y);
      } else {
        ctx.font = '13px -apple-system,"PingFang SC",sans-serif';
        ctx.textAlign = "center";
        ctx.lineWidth = 3;
        ctx.strokeStyle = `rgba(92,58,12,${0.42 * t})`;
        ctx.fillStyle = `rgba(255,220,84,${0.98 * t})`;
        ctx.strokeText("🪙" + amount, burst.x, burst.y);
        ctx.fillText("🪙" + amount, burst.x, burst.y);
      }
      ctx.restore();
    }
  },

  DrawRangedProjectile(ctx, p) {
    ctx.save();
    ctx.strokeStyle = p.owner === "player" ? "rgba(255,245,160,0.92)" : "rgba(255,135,170,0.92)";
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
    const dx = p.targetX - p.startX;
    const dy = p.targetY - p.startY;
    const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    ctx.beginPath();
    ctx.moveTo(p.x - dx / len * 8, p.y - dy / len * 8);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.restore();
  },

  DrawSiegeProjectile(ctx, p) {
    ctx.save();
    ctx.fillStyle = "rgba(92,74,56,0.96)";
    ctx.strokeStyle = "rgba(255,218,132,0.75)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  },

  DrawUnit(ctx, unit) {
    const card = (typeof CardSystem !== "undefined" && unit.cardId) ? CardSystem.getCard(unit.cardId) : null;
    const radius = unit.unitClass === "siege" ? 8.2 : (unit.tier === "elite" ? 7.5 : 5.8);
    const color = unit.owner === "player" ? this.COLORS.unitPlayer : this.COLORS.unitEnemy;
    ctx.beginPath(); ctx.arc(unit.px, unit.py, radius, 0, Math.PI * 2);
    ctx.fillStyle = this._rgba(color); ctx.fill();
    ctx.lineWidth = 1.4; ctx.strokeStyle = this._rgba([255,255,255,210]); ctx.stroke();

    const icon = card ? card.icon : null;
    if (icon) {
      this._text(ctx, unit.px, unit.py - 0.5, icon, unit.unitClass === "siege" ? 12 : 10, [255,255,255,255]);
    } else {
      ctx.fillStyle = this._rgba([255,255,255,220]);
      ctx.beginPath(); ctx.arc(unit.px - radius * 0.18, unit.py - radius * 0.12, radius * 0.22, 0, Math.PI * 2); ctx.fill();
    }

    if (unit.tags && unit.tags.includes("flying")) {
      ctx.strokeStyle = this._rgba([190,245,255,190]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(unit.px, unit.py + radius * 0.75, radius * 1.15, radius * 0.34, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (unit.unitClass === "ranged") {
      ctx.strokeStyle = this._rgba([126,221,255,220]); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(unit.px, unit.py, radius + 1.7, 0, Math.PI * 2); ctx.stroke();
    }
    if (unit.unitClass === "siege") {
      ctx.strokeStyle = this._rgba([255,185,80,230]); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(unit.px, unit.py, radius + 2.2, 0, Math.PI * 2); ctx.stroke();
    }
    if (unit.tier === "elite") {
      ctx.strokeStyle = this._rgba([255,223,84,230]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(unit.px, unit.py, radius + 3.2, 0, Math.PI * 2); ctx.stroke();
    }
    if (unit.attackFxTimer && unit.attackFxTimer > 0) {
      ctx.strokeStyle = this._rgba([255,245,160,220]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(unit.px, unit.py, radius + 5, 0, Math.PI * 2); ctx.stroke();
    }
    if (unit.hp < unit.maxHp) {
      const ratio = Math.max(0, unit.hp / unit.maxHp);
      const barW = 15, barH = 3, barX = unit.px - barW/2, barY = unit.py - radius - 5;
      ctx.fillStyle = this._rgba([0,0,0,160]); this._roundRect(ctx, barX, barY, barW, barH, 1); ctx.fill();
      ctx.fillStyle = this._rgba(unit.owner === "player" ? this.COLORS.hpGreen : this.COLORS.hpRed);
      this._roundRect(ctx, barX, barY, barW * ratio, barH, 1); ctx.fill();
    }
  },

  DrawHexagon(ctx, cx, cy, size, color) {
    const yScale = HexGrid.PERSPECTIVE_Y;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = Math.PI / 3 * i;
      const px = cx + size * Math.cos(angle);
      const py = cy + size * Math.sin(angle) * yScale;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fillStyle = this._rgba(color); ctx.fill();
  },

  DrawHexagonStroke(ctx, cx, cy, size, color, width) {
    const yScale = HexGrid.PERSPECTIVE_Y;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = Math.PI / 3 * i;
      const px = cx + size * Math.cos(angle);
      const py = cy + size * Math.sin(angle) * yScale;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.lineWidth = width; ctx.strokeStyle = this._rgba(color); ctx.stroke();
  },

  ScreenToAxial(screenX, screenY) {
    const mapX = screenX - this.cameraX;
    const mapY = screenY - this.cameraY;
    return HexGrid.PixelToAxial(mapX, mapY);
  },

  _roundRect(ctx, x, y, w, h, r) {
    if (w < 2 * r) r = w / 2;
    if (h < 2 * r) r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  _text(ctx, x, y, txt, size, color) {
    ctx.font = size + 'px -apple-system,"PingFang SC",sans-serif';
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = this._rgba(color);
    ctx.fillText(txt, x, y);
  },
};

if (typeof globalThis !== 'undefined') globalThis.Renderer = Renderer;
if (typeof module !== 'undefined') module.exports = Renderer;
