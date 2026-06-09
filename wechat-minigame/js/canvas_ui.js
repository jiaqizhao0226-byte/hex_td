// ============================================================================
// canvas_ui.js — H5 / 微信小游戏共用 Canvas UI
// 覆盖：大厅、匹配、卡牌页、卡牌详情、战斗HUD、结算层。
// ============================================================================
const CanvasUI = {
  screen: "lobby",
  toastText: "",
  toastTimer: 0,
  matchTime: 0,
  selectedCardId: null,
  selectedDeckSlotIndex: null,
  hitAreas: [],
  scrollY: 0,
  safeTop: 0,

  init() {
    this.screen = "lobby";
    this.toastText = "";
    this.toastTimer = 0;
    this.matchTime = 0;
    this.selectedCardId = null;
    this.selectedDeckSlotIndex = null;
    this.hitAreas = [];
    this.scrollY = 0;
  },

  setSafeArea(top) {
    this.safeTop = Math.max(0, Math.floor(top || 0));
  },

  top(base) {
    return base + (this.safeTop || 0);
  },

  showToast(text, duration) {
    this.toastText = text || "";
    this.toastTimer = duration || 1.25;
  },

  setScreen(screen) {
    this.screen = screen;
    if (screen === "match") this.matchTime = 0;
    this.selectedCardId = null;
    if (screen !== "cards") this.selectedDeckSlotIndex = null;
    this.hitAreas = [];
  },

  update(dt) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer < 0) this.toastTimer = 0;
    }
    if (this.screen === "match") {
      this.matchTime += dt;
      if (this.matchTime >= 4.0) {
        this.screen = "battle";
        return "startBattle";
      }
    }
    return null;
  },

  draw(ctx, app) {
    this.hitAreas = [];
    if (app && typeof app.safeTop === "number") this.setSafeArea(app.safeTop);
    const w = app.screenW, h = app.screenH;
    if (this.screen === "lobby") this.drawLobby(ctx, w, h);
    else if (this.screen === "cards") this.drawCards(ctx, w, h);
    else if (this.screen === "match") this.drawMatch(ctx, w, h);
    else if (this.screen === "battle") this.drawBattleHud(ctx, app.gameState, w, h);
    this.drawToast(ctx, w);
  },

  handleTap(x, y, app) {
    // 详情弹窗优先处理。
    if (this.selectedCardId) {
      const close = this.hitAreas.find(a => a.id === "detail-close" && this.inRect(x, y, a));
      const upgrade = this.hitAreas.find(a => a.id === "detail-upgrade" && this.inRect(x, y, a));
      const equip = this.hitAreas.find(a => a.id === "detail-equip" && this.inRect(x, y, a));
      if (upgrade && typeof CardSystem !== "undefined") {
        if (CardSystem.upgrade(this.selectedCardId)) this.showToast("升级成功");
        else this.showToast("碎片或金币不足");
        return "ui";
      }
      if (equip && typeof CardSystem !== "undefined") {
        if (CardSystem.isCardEquipped(this.selectedCardId)) {
          this.showToast("已经上场");
        } else if (CardSystem.equipCard(this.selectedCardId, this.selectedDeckSlotIndex)) {
          const card = CardSystem.getCard(this.selectedCardId);
          this.showToast("已装备" + (card ? card.name : "卡牌"));
          this.selectedCardId = null;
        } else {
          this.showToast("无法装备");
        }
        return "ui";
      }
      if (close || !this.hitAreas.find(a => a.id && a.id.startsWith("detail-") && this.inRect(x, y, a))) {
        this.selectedCardId = null;
        return "ui";
      }
      return "ui";
    }

    for (const area of this.hitAreas) {
      if (!this.inRect(x, y, area)) continue;
      if (area.action === "cards") { this.setScreen("cards"); return "ui"; }
      if (area.action === "lobby") { this.setScreen("lobby"); return "ui"; }
      if (area.action === "match") { this.setScreen("match"); return "ui"; }
      if (area.action === "card-detail") {
        this.selectedCardId = area.cardId;
        if (Number.isInteger(area.deckIndex)) this.selectedDeckSlotIndex = area.deckIndex;
        return "ui";
      }
      if (area.action === "restart-lobby") { this.setScreen("lobby"); return "restartToLobby"; }
    }

    if (this.screen === "battle") {
      if (app.gameState && app.gameState.gameOver) { this.setScreen("lobby"); return "restartToLobby"; }
      return "battleTap";
    }
    return "ui";
  },

  inRect(x, y, r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; },
  addHit(id, x, y, w, h, action, extra) { this.hitAreas.push({ id, x, y, w, h, action, ...(extra || {}) }); },

  drawLobby(ctx, w, h) {
    this.drawPanelBg(ctx, w, h);
    const top = this.safeTop || 0;
    this.drawTopResources(ctx, w, "lobby");
    this.card(ctx, 16, 64 + top, w - 32, 38, 9, "rgba(10,20,48,0.78)");
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.font = "900 15px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#fff";
    ctx.fillText("⭐ 白银 III", 30, 83 + top);
    ctx.textAlign = "right"; ctx.fillStyle = "#ffd84c"; ctx.fillText("🏆 65", w - 30, 83 + top);

    const cx = w / 2;
    const cy = h * 0.38 + Math.min(top * 0.35, 18);
    this.card(ctx, cx - 58, cy - 28, 116, 42, 18, "rgba(0,0,0,0.22)");
    ctx.textAlign = "center"; ctx.font = "900 18px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#fff";
    ctx.fillText("竞技场 2", cx, cy - 7);
    this.drawIsland(ctx, cx, cy + 86);
    this.card(ctx, cx - 110, cy + 176, 220, 16, 8, "rgba(0,0,0,0.45)");
    ctx.fillStyle = "#ffca28"; this.roundRect(ctx, cx - 110, cy + 176, 118, 16, 8); ctx.fill();
    ctx.font = "900 10px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText("40/75", cx, cy + 184);
    ctx.font = "800 11px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#ffd84c"; ctx.fillText("今日可获得 🪙565", cx, cy + 210);

    const btnY = Math.min(h - 165, cy + 240);
    this.drawGoldButton(ctx, cx - 108, btnY, 216, 54, "玩家对战");
    this.addHit("match-btn", cx - 108, btnY, 216, 54, "match");

    this.drawChestRow(ctx, w, h - 132);
    this.drawTabs(ctx, w, h, "battle");
  },

  drawCards(ctx, w, h) {
    this.drawPanelBg(ctx, w, h);
    const top = this.safeTop || 0;
    this.drawTopResources(ctx, w, "cards");
    if (typeof CardSystem === "undefined") return;
    const decks = CardSystem.PLAYER_META.decks;
    const tabY = 58 + top;
    const tabW = (w - 24) / 5;
    for (let i = 0; i < 5; i++) {
      const x = 12 + i * tabW;
      const active = decks[i].id === CardSystem.PLAYER_META.activeDeckId;
      this.card(ctx, x, tabY, tabW - 5, 30, 8, active ? "#d6b441" : "rgba(22,28,68,0.86)");
      ctx.textAlign = "center"; ctx.font = "900 14px sans-serif"; ctx.fillStyle = active ? "#1b1740" : "#9aa8df";
      ctx.fillText(String(i + 1), x + tabW / 2 - 2, tabY + 16);
    }
    const deckCards = CardSystem.getDeckCards(CardSystem.PLAYER_META.activeDeckId);
    const power = deckCards.reduce((s, c) => s + CardSystem.getPower(c), 0);
    this.card(ctx, 12, 96 + top, w - 24, 34, 10, "rgba(0,0,0,0.26)");
    ctx.textAlign = "left"; ctx.font = "800 11px sans-serif"; ctx.fillStyle = "#dfe6ff";
    ctx.fillText("当前牌组战力", 24, 113 + top); ctx.fillStyle = "#ffd84c"; ctx.fillText(String(power), 108, 113 + top);
    ctx.textAlign = "right"; ctx.fillStyle = "#cfd7ff"; ctx.fillText("矿/兵/塔 2/5/1", w - 24, 113 + top);

    ctx.textAlign = "left"; ctx.fillStyle = "#fff"; ctx.font = "900 12px sans-serif"; ctx.fillText("上场卡牌", 14, 148 + top);
    if (this.selectedDeckSlotIndex != null) {
      ctx.textAlign = "right"; ctx.fillStyle = "#ffca28"; ctx.font = "800 10px sans-serif";
      ctx.fillText("将替换第 " + (this.selectedDeckSlotIndex + 1) + " 张", w - 14, 148 + top);
    }
    this.drawCardGrid(ctx, deckCards, 12, 158 + top, w, false);
    ctx.textAlign = "left"; ctx.fillStyle = "#fff"; ctx.font = "900 12px sans-serif"; ctx.fillText("仓库", 14, 354 + top);
    const all = CardSystem.getWarehouseCards ? CardSystem.getWarehouseCards(CardSystem.PLAYER_META.activeDeckId) : CardSystem.getAllCards().filter(c => !deckCards.includes(c));
    this.drawCardGrid(ctx, all, 12, 364 + top, w, true);
    this.drawTabs(ctx, w, h, "cards");
    if (this.selectedCardId) this.drawCardDetail(ctx, w, h, CardSystem.getCard(this.selectedCardId));
  },

  drawMatch(ctx, w, h) {
    this.drawPanelBg(ctx, w, h);
    const top = this.safeTop || 0;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "900 24px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#ffd84c";
    ctx.fillText(this.matchTime < 2 ? "寻找对手中..." : "匹配成功", w / 2, 80 + top);
    this.drawVersusCard(ctx, w / 2, h * 0.28 + Math.min(top * 0.35, 18), "💀", "User201742", "战力 14317", "#4f83cc");
    ctx.font = "900 38px sans-serif"; ctx.fillStyle = "#ff3d00"; ctx.fillText("VS", w / 2, h * 0.47);
    const found = this.matchTime >= 2;
    this.drawVersusCard(ctx, w / 2, h * 0.61, found ? "🐺" : "?", found ? "一路向西" : "匹配中...", found ? "战力 13950" : "战力 ???", "#f44336");
    ctx.font = "800 14px sans-serif"; ctx.fillStyle = "#fff";
    ctx.fillText("00:0" + Math.floor(this.matchTime), w / 2, h - 92);
  },

  drawBattleHud(ctx, state, screenW, screenH) {
    if (!ctx || !state) return;
    this.drawTopHud(ctx, state, screenW);
    this.drawBottomHud(ctx, state, screenW, screenH);
    if (state.gameOver) this.drawGameOver(ctx, state, screenW, screenH);
  },

  drawTopHud(ctx, state, screenW) {
    const top = this.safeTop || 0;
    this.card(ctx, 8, 12 + top, 98, 50, 8, "rgba(0,0,0,0.58)");
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.font = "600 11px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#ffffff"; ctx.fillText(state.player.name || "Player", 16, 25 + top);
    ctx.font = "700 12px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#ffd84c"; ctx.fillText("🪙 " + state.player.gold, 16, 42 + top);
    ctx.font = "10px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#cfd8dc"; ctx.fillText("👥 " + state.player.population + "/" + state.player.maxPopulation, 16, 56 + top);
    this.card(ctx, screenW - 106, 12 + top, 98, 50, 8, "rgba(0,0,0,0.58)");
    ctx.textAlign = "right"; ctx.font = "600 11px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#ffffff"; ctx.fillText(state.enemy.name || "Enemy", screenW - 16, 25 + top);
    ctx.font = "700 12px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#ffd84c"; ctx.fillText("🪙 " + state.enemy.gold, screenW - 16, 42 + top);
    ctx.font = "10px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#cfd8dc"; ctx.fillText("👥 " + state.enemy.population + "/" + state.enemy.maxPopulation, screenW - 16, 56 + top);
    const m = Math.floor(state.timer / 60); const s = Math.floor(state.timer % 60);
    this.card(ctx, screenW / 2 - 38, 14 + top, 76, 32, 8, "rgba(0,0,0,0.7)");
    ctx.textAlign = "center"; ctx.font = "700 18px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#ffffff";
    ctx.fillText(m + ":" + (s < 10 ? "0" : "") + s, screenW / 2, 31 + top);
    this.card(ctx, screenW / 2 - 42, 50 + top, 84, 22, 11, "rgba(255,255,255,0.72)");
    ctx.font = "700 10px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#5e4a25"; ctx.fillText("竞技场 2", screenW / 2, 61 + top);
  },

  drawBottomHud(ctx, state, screenW, screenH) {
    this.card(ctx, 12, screenH - 48, 96, 34, 17, "rgba(0,0,0,0.72)");
    ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.font = "700 17px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#ffd84c";
    ctx.fillText("🪙 " + state.player.gold, 27, screenH - 31);
    this.card(ctx, screenW - 62, screenH - 58, 50, 50, 25, "rgba(0,0,0,0.42)");
    ctx.textAlign = "center"; ctx.font = "20px -apple-system,\"PingFang SC\",sans-serif"; ctx.fillStyle = "#ffffff";
    ctx.fillText("💬", screenW - 37, screenH - 33);
  },

  drawTabs(ctx, w, h, active) {
    const y = h - 58;
    this.card(ctx, 0, y, w, 58, 0, "#1b1d3d");
    const items = [
      ["🏪", "商店", "shop"], ["🃏", "卡牌", "cards"], ["⚔️", "战斗", "lobby"], ["🏰", "部落", "clan"], ["🏆", "排行", "rank"]
    ];
    const iw = w / 5;
    for (let i = 0; i < items.length; i++) {
      const [icon, label, action] = items[i];
      const x = i * iw;
      const isActive = (active === "cards" && action === "cards") || (active === "battle" && action === "lobby");
      if (isActive) { ctx.fillStyle = "rgba(255,202,40,0.13)"; ctx.fillRect(x, y, iw, 58); }
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "20px sans-serif"; ctx.fillStyle = isActive ? "#ffca28" : "#7986cb";
      ctx.fillText(icon, x + iw / 2, y + 21);
      ctx.font = "900 9px sans-serif"; ctx.fillText(label, x + iw / 2, y + 42);
      if (action === "cards") this.addHit("tab-cards", x, y, iw, 58, "cards");
      if (action === "lobby") this.addHit("tab-battle", x, y, iw, 58, "lobby");
    }
  },

  drawCardGrid(ctx, cards, x0, y0, w, allCards) {
    const gap = 7; const cols = 4; const cardW = (w - x0 * 2 - gap * (cols - 1)) / cols; const cardH = 88;
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i]; const col = i % cols; const row = Math.floor(i / cols);
      const x = x0 + col * (cardW + gap); const y = y0 + row * (cardH + gap);
      if (y > 650) continue;
      this.drawMetaCard(ctx, c, x, y, cardW, cardH, !allCards && this.selectedDeckSlotIndex === i);
      this.addHit("card-" + c.id + "-" + (allCards ? "all" : "deck"), x, y, cardW, cardH, "card-detail", { cardId: c.id, deckIndex: allCards ? null : i });
    }
  },

  drawMetaCard(ctx, card, x, y, w, h, selected) {
    const meta = CardSystem.getRarityMeta(card.rarity); const pct = Math.min(1, card.shards / card.shardsRequired);
    this.card(ctx, x, y, w, h, 9, selected ? "#30305f" : "#1a2048");
    ctx.strokeStyle = selected ? "#ffca28" : meta.color; ctx.lineWidth = selected ? 3 : 2; this.roundRect(ctx, x + 1, y + 1, w - 2, h - 2, 8); ctx.stroke();
    ctx.textAlign = "left"; ctx.font = "900 9px sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText("Lv." + card.level, x + 5, y + 11);
    ctx.textAlign = "right"; ctx.fillStyle = meta.color; ctx.fillText(meta.name, x + w - 5, y + 11);
    ctx.textAlign = "center"; ctx.font = "26px sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText(card.icon, x + w / 2, y + 38);
    ctx.font = "900 10px sans-serif"; ctx.fillText(card.name, x + w / 2, y + 59);
    this.card(ctx, x + 5, y + h - 14, w - 10, 9, 4, "rgba(0,0,0,0.5)");
    ctx.fillStyle = "#56e06f"; this.roundRect(ctx, x + 5, y + h - 14, (w - 10) * pct, 9, 4); ctx.fill();
    ctx.font = "800 7px sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText(card.shards + "/" + card.shardsRequired, x + w / 2, y + h - 9);
  },

  drawCardDetail(ctx, w, h, card) {
    if (!card) return;
    const meta = CardSystem.getRarityMeta(card.rarity); const stats = CardSystem.getComputedStats(card);
    ctx.fillStyle = "rgba(0,0,0,0.64)"; ctx.fillRect(0, 0, w, h);
    const dw = Math.min(410, w - 36); const dh = Math.min(620, h - 80); const x = (w - dw) / 2; const y = (h - dh) / 2;
    this.card(ctx, x, y, dw, dh, 18, "#171b3e"); ctx.strokeStyle = meta.color; ctx.lineWidth = 2; this.roundRect(ctx, x, y, dw, dh, 18); ctx.stroke();
    ctx.textAlign = "left"; ctx.font = "900 36px sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText(card.icon, x + 22, y + 55);
    ctx.font = "900 18px sans-serif"; ctx.fillText(card.name, x + 84, y + 36); ctx.font = "11px sans-serif"; ctx.fillStyle = "#b9c4ee"; ctx.fillText(meta.name + " · " + card.role + " · Lv." + card.level, x + 84, y + 58);
    ctx.fillStyle = "#ffca28"; ctx.font = "900 12px sans-serif"; ctx.fillText("战力 " + CardSystem.getPower(card), x + 84, y + 78);
    let sy = y + 105; let idx = 0;
    for (const [k, v] of Object.entries(stats)) {
      const bx = x + 14 + (idx % 2) * ((dw - 36) / 2 + 8); const by = sy + Math.floor(idx / 2) * 46; const bw = (dw - 36) / 2;
      this.card(ctx, bx, by, bw, 38, 8, "rgba(0,0,0,0.25)"); ctx.fillStyle = "#97a5d9"; ctx.font = "9px sans-serif"; ctx.fillText(this.statLabel(k), bx + 8, by + 12); ctx.fillStyle = "#fff"; ctx.font = "900 13px sans-serif"; ctx.fillText(String(v), bx + 8, by + 28); idx++;
    }
    const ty = sy + Math.ceil(idx / 2) * 46 + 16;
    this.drawTalentSlots(ctx, card, x + 14, ty, dw - 28);
    const btnY = y + dh - 54;
    const gap = 10;
    const closeW = 58;
    const actionW = (dw - 36 - closeW - gap * 2) / 2;
    const upX = x + 18;
    const eqX = upX + actionW + gap;
    const closeX = x + dw - 18 - closeW;
    this.card(ctx, upX, btnY, actionW, 38, 19, CardSystem.canUpgrade(card) ? "#22b54c" : "#4b526b");
    ctx.fillStyle = "#fff"; ctx.font = "900 13px sans-serif"; ctx.textAlign = "center";
    ctx.fillText(CardSystem.canUpgrade(card) ? "升级" : "不可升级", upX + actionW / 2, btnY + 20);
    this.addHit("detail-upgrade", upX, btnY, actionW, 38, "detail-upgrade");

    const equipped = CardSystem.isCardEquipped ? CardSystem.isCardEquipped(card.id) : false;
    this.card(ctx, eqX, btnY, actionW, 38, 19, equipped ? "#4b526b" : "#d6a724");
    ctx.fillStyle = "#fff";
    ctx.fillText(equipped ? "已上场" : "装备", eqX + actionW / 2, btnY + 20);
    this.addHit("detail-equip", eqX, btnY, actionW, 38, "detail-equip");

    this.card(ctx, closeX, btnY, closeW, 38, 19, "#313957");
    ctx.fillText("关闭", closeX + closeW / 2, btnY + 20);
    this.addHit("detail-close", closeX, btnY, closeW, 38, "detail-close");
  },

  drawTalentSlots(ctx, card, x, y, w) {
    const slots = typeof CardSystem !== "undefined" && CardSystem.getTalentSlots ? CardSystem.getTalentSlots(card) : [];
    const labelY = y + 10;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 13px -apple-system,\"PingFang SC\",sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText("技能", x + w / 2, labelY);

    const count = slots.length;
    if (!count) {
      ctx.font = "800 11px -apple-system,\"PingFang SC\",sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.fillText("无被动", x + w / 2, y + 42);
      return;
    }

    const step = Math.min(58, w / Math.max(1, count));
    const startX = x + w / 2 - step * (count - 1) / 2;
    const cy = y + 40;
    for (let i = 0; i < count; i++) {
      const slot = slots[i];
      const cx = startX + i * step;
      this.drawTalentHex(ctx, cx, cy, 18, slot);
      ctx.font = "800 8px -apple-system,\"PingFang SC\",sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = slot.color || "#28d7ff";
      ctx.fillText(slot.tierName ? slot.tierName.replace("色天赋", "") : "被动", cx, y + 68);
    }
  },

  drawTalentHex(ctx, cx, cy, r, slot) {
    const color = slot.color || "#28d7ff";
    const hasTrait = !!slot.trait;
    const enabled = !!slot.enabled;
    ctx.save();
    ctx.translate(cx, cy);

    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + i * Math.PI / 3;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    ctx.fillStyle = enabled ? this.hexToRgba(color, 0.42) : "rgba(18,18,38,0.78)";
    ctx.fill();
    ctx.lineWidth = enabled ? 2.4 : 2;
    ctx.strokeStyle = color;
    ctx.stroke();

    // 内层发光小六边形，强化蓝/紫/金分区。
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + i * Math.PI / 3;
      const px = Math.cos(a) * (r - 5);
      const py = Math.sin(a) * (r - 5);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = enabled ? "rgba(255,255,255,0.62)" : "rgba(255,255,255,0.16)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 14px -apple-system,\"PingFang SC\",sans-serif";
    ctx.fillStyle = enabled ? "#ffffff" : "rgba(255,255,255,0.42)";
    ctx.fillText(hasTrait ? (slot.trait.icon || "✦") : "", 0, 0);

    if (!enabled) {
      ctx.beginPath();
      ctx.arc(r * 0.58, r * 0.58, 6.2, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(215,220,235,0.92)";
      ctx.fill();
      ctx.fillStyle = "#3c4358";
      ctx.font = "900 8px sans-serif";
      ctx.fillText("🔒", r * 0.58, r * 0.58 + 0.5);
    }
    ctx.restore();
  },

  hexToRgba(hex, alpha) {
    const raw = String(hex || "#ffffff").replace("#", "");
    const full = raw.length === 3 ? raw.split("").map(c => c + c).join("") : raw;
    const num = parseInt(full, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return "rgba(" + r + "," + g + "," + b + "," + alpha + ")";
  },

  drawToast(ctx, screenW) {
    if (!this.toastText || this.toastTimer <= 0) return;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "12px sans-serif";
    const w = Math.min(280, ctx.measureText(this.toastText).width + 28); this.card(ctx, screenW / 2 - w / 2, 78, w, 27, 14, "rgba(0,0,0,0.78)"); ctx.fillStyle = "#fff"; ctx.fillText(this.toastText, screenW / 2, 92);
  },

  drawGameOver(ctx, state, screenW, screenH) {
    ctx.fillStyle = "rgba(0,0,0,0.63)"; ctx.fillRect(0, 0, screenW, screenH);
    this.card(ctx, screenW / 2 - 140, screenH / 2 - 82, 280, 164, 18, "rgba(30,35,50,0.96)");
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "800 28px sans-serif";
    const title = state.winner === "player" ? "VICTORY!" : state.winner === "enemy" ? "DEFEAT" : "DRAW"; ctx.fillStyle = state.winner === "player" ? "#ffd700" : state.winner === "enemy" ? "#ff6b6b" : "#ffffff"; ctx.fillText(title, screenW / 2, screenH / 2 - 34);
    ctx.font = "13px sans-serif"; ctx.fillStyle = "#cfd8dc"; ctx.fillText("点击重新开始", screenW / 2, screenH / 2 + 8); this.card(ctx, screenW / 2 - 82, screenH / 2 + 35, 164, 42, 21, "#e6a620"); ctx.fillStyle = "#fff"; ctx.font = "800 15px sans-serif"; ctx.fillText("返回大厅", screenW / 2, screenH / 2 + 56); this.addHit("result-lobby", screenW / 2 - 82, screenH / 2 + 35, 164, 42, "restart-lobby");
  },

  drawPanelBg(ctx, w, h) { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#22285f"); g.addColorStop(0.55, "#11152a"); g.addColorStop(1, "#090b18"); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); },
  drawTopResources(ctx, w) { const top = this.safeTop || 0; ctx.textAlign = "left"; ctx.font = "900 13px sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText("User201742", 18, 25 + top); ctx.font = "900 10px sans-serif"; ctx.fillStyle = "#ffbc00"; ctx.fillText("战力 14317", 18, 42 + top); ctx.textAlign = "right"; ctx.font = "900 11px sans-serif"; ctx.fillStyle = "#ffe57f"; ctx.fillText("🔷22  🪵170  🪙3333  💎251", w - 12, 28 + top); },
  drawIsland(ctx, cx, cy) { this.card(ctx, cx - 70, cy - 55, 140, 110, 24, "#b8f4ff"); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(cx - 20, cy - 12, 35, 0, Math.PI * 2); ctx.arc(cx + 20, cy - 5, 40, 0, Math.PI * 2); ctx.fill(); ctx.font = "24px sans-serif"; ctx.textAlign = "center"; ctx.fillText("🌲 🌲", cx, cy - 12); ctx.fillStyle = "#00acc1"; this.roundRect(ctx, cx - 70, cy + 15, 140, 40, 8); ctx.fill(); },
  drawGoldButton(ctx, x, y, w, h, text) { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, "#ffee58"); g.addColorStop(1, "#fbc02d"); this.card(ctx, x, y, w, h, h / 2, g); ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; this.roundRect(ctx, x, y, w, h, h / 2); ctx.stroke(); ctx.textAlign = "center"; ctx.font = "900 20px sans-serif"; ctx.fillStyle = "#5e35b1"; ctx.fillText(text, x + w / 2, y + h / 2 + 1); },
  drawChestRow(ctx, w, y) { const gap = 6, x0 = 12, cw = (w - 24 - gap * 3) / 4; for (let i = 0; i < 4; i++) { this.card(ctx, x0 + i * (cw + gap), y, cw, 72, 10, i === 2 ? "rgba(0,0,0,0.25)" : "#1d224d"); ctx.textAlign = "center"; ctx.font = "22px sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText(i === 2 ? "空" : "📦", x0 + i * (cw + gap) + cw / 2, y + 37); } },
  drawVersusCard(ctx, cx, cy, icon, name, power, border) { this.card(ctx, cx - 112, cy - 48, 224, 96, 16, "#141a3d"); ctx.strokeStyle = border; ctx.lineWidth = 2; this.roundRect(ctx, cx - 112, cy - 48, 224, 96, 16); ctx.stroke(); ctx.font = "36px sans-serif"; ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.fillText(icon, cx, cy - 15); ctx.font = "900 15px sans-serif"; ctx.fillText(name, cx, cy + 18); ctx.font = "900 12px sans-serif"; ctx.fillStyle = "#ffbc00"; ctx.fillText(power, cx, cy + 38); },
  statLabel(k) { return ({ buildingHp:"建筑血量", productionTime:"生产时间", goldPerCycle:"产金币", attack:"攻击力", unitHp:"单位血量", speed:"速度", range:"攻击范围", attackCooldown:"攻击间隔" })[k] || k; },
  card(ctx, x, y, w, h, r, fill) { ctx.beginPath(); this.roundRect(ctx, x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); },
  roundRect(ctx, x, y, w, h, r) { if (w < 2 * r) r = w / 2; if (h < 2 * r) r = h / 2; ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
};

if (typeof globalThis !== "undefined") globalThis.CanvasUI = CanvasUI;
if (typeof module !== "undefined") module.exports = CanvasUI;
