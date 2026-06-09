// ============================================================================
// gamestate.js — 对应 scripts/GameState.lua
// 金币、人口、计时器、购买、胜负
// ============================================================================
const GameState = {};

GameState.New = function () {
  const state = {
    player: { gold:50, goldPerSec:0, population:0, maxPopulation:100, name:"User201742", trophies:118 },
    enemy:  { gold:50, goldPerSec:0, population:0, maxPopulation:100, name:"一路向西", trophies:90 },
    // 单局时长：3分30秒。时间内推掉基地直接胜；超时后按染色格数量判胜。
    timer: 210.0,
    gameOver: false,
    winner: null,
    map: null,
    units: [],
    projectiles: [],
    nextUnitId: 1,
    playerGoldAccum: 0,
    enemyGoldAccum: 0,
    killGoldAmount: 1,
    killGoldBursts: [],
  };
  state.map = MapData.CreateDefaultMap();
  return state;
};

GameState.UpdateGold = function (state, dt) {
  // 已废弃：原产品不是按时间平滑自动加金币。
  // 金币来源改为主基地/矿的环形读条产出。
};

GameState.InitBaseEconomy = function (baseNode) {
  if (!baseNode) return;
  if (baseNode.baseGoldInterval) return;
  baseNode.baseGoldTimer = 0;
  baseNode.baseGoldInterval = 6.0;
  baseNode.baseGoldAmount = 14;
};

GameState.UpdateBaseGold = function (state, dt) {
  const baseKeys = [
    HexGrid.Key(state.map.playerBase[0], state.map.playerBase[1]),
    HexGrid.Key(state.map.enemyBase[0], state.map.enemyBase[1])
  ];
  for (const key of baseKeys) {
    const base = state.map.nodes[key];
    if (!base || base.hp <= 0) continue;
    GameState.InitBaseEconomy(base);
    base.baseGoldTimer += dt;
    if (base.baseGoldTimer >= base.baseGoldInterval) {
      base.baseGoldTimer -= base.baseGoldInterval;
      const ownerData = base.owner === "player" ? state.player : state.enemy;
      ownerData.gold += base.baseGoldAmount;
      base.coinFlashTimer = 0.45;
    }
    if (base.coinFlashTimer && base.coinFlashTimer > 0) base.coinFlashTimer -= dt;
  }
};

GameState.UpdateTimer = function (state, dt) {
  if (state.gameOver) return;
  state.timer -= dt;
  if (state.timer <= 0) {
    state.timer = 0;
    GameState.ResolveTimeUpWinner(state);
  }
};

GameState.GetTerritoryCounts = function (state) {
  const counts = { player: 0, enemy: 0 };
  for (const key in state.map.tiles) {
    const tile = state.map.tiles[key];
    if (!tile || tile.terrain === MapData.TERRAIN.WATER || tile.terrain === MapData.TERRAIN.RUIN) continue;
    if (tile.terrain === MapData.TERRAIN.PLAYER) counts.player += 1;
    else if (tile.terrain === MapData.TERRAIN.ENEMY) counts.enemy += 1;
  }
  return counts;
};

GameState.ResolveTimeUpWinner = function (state) {
  const counts = GameState.GetTerritoryCounts(state);
  state.territoryCounts = counts;
  if (counts.player > counts.enemy) state.winner = "player";
  else if (counts.enemy > counts.player) state.winner = "enemy";
  else state.winner = "draw";
  state.gameOver = true;
};

GameState.CanPurchaseOnTile = function (state, node, buyer) {
  const tile = state.map.tiles[HexGrid.Key(node.q, node.r)];
  if (!tile) return false;
  // 阵营边界：红方只能翻红色地块，蓝方只能翻蓝色地块。
  // 中立/对方颜色暂时都不能购买，避免 AI 直接跨半场翻玩家区域。
  const requiredTerrain = (buyer === "player") ? MapData.TERRAIN.PLAYER : MapData.TERRAIN.ENEMY;
  return tile.terrain === requiredTerrain;
};

GameState.TryPurchaseNode = function (state, key, buyer) {
  const node = state.map.nodes[key];
  if (!node) return false;
  if (node.nodeState !== MapData.NODE_STATE.AVAILABLE) return false;
  if (node.owner !== MapData.OWNER.NONE) return false;
  if (!GameState.CanPurchaseOnTile(state, node, buyer)) return false;

  const buyerData = (buyer === "player") ? state.player : state.enemy;
  if (buyerData.gold < node.cost) return false;

  const originalType = node.nodeType;
  const originalCost = node.cost;
  const originalTile = state.map.tiles[key];
  const originalTerrain = originalTile ? originalTile.terrain : null;
  buyerData.gold -= node.cost;
  GameState.CompletePurchaseDirect(state, node, buyer, originalType, originalCost, originalTerrain);
  return true;
};

GameState.CompletePurchaseDirect = function (state, node, buyer, originalType, originalCost, originalTerrain) {
  node.owner = buyer;
  node.nodeState = MapData.NODE_STATE.OWNED;

  // 问号购买后立即开盒。原产品里 25 问号不会翻出矿/防御：
  // 只有小概率翻出一次性小兵，大概率为空地。
  let randomOutcome = null;
  if (node.nodeType === MapData.NODE_TYPE.RANDOM) {
    randomOutcome = GameState.ResolveRandomNode(node);
  }

  const T = MapData.NODE_TYPE;
  if (node.nodeType === T.BARRACKS) {
    if (!node.cardId) GameState.BindCardToNode(node, "barracks", node.cost || 50);
    const card = (typeof CardSystem !== "undefined" && node.cardId) ? CardSystem.getCard(node.cardId) : null;
    const stats = card ? CardSystem.getComputedStats(card) : null;
    const elite = node.cost >= 200 || (card && (card.rarity === "epic" || card.rarity === "legendary"));
    node.hp = stats ? stats.buildingHp : (elite ? 320 : 220);
    node.maxHp = node.hp;
    node.spawnTimer = 0;
    node.spawnInterval = stats ? Math.max(3.8, stats.productionTime * 0.42) : (elite ? 4.2 : 5.2);
    node.unitTier = elite ? "elite" : "basic";
    node.unitCardId = card ? card.id : null;
    node.unitName = card ? card.name : (elite ? "高级兵" : "基础兵");
  } else if (node.nodeType === T.DEFENSE) {
    if (!node.cardId) GameState.BindCardToNode(node, "defense", node.cost || 100);
    const card = (typeof CardSystem !== "undefined" && node.cardId) ? CardSystem.getCard(node.cardId) : null;
    const stats = card ? CardSystem.getComputedStats(card) : null;
    const elite = node.cost >= 150 || (card && (card.rarity === "epic" || card.rarity === "legendary"));
    node.hp = stats ? stats.buildingHp : (elite ? 420 : 320);
    node.maxHp = node.hp;
    node.attackRange = stats && stats.range ? stats.range : (elite ? 4.0 : 3.2);
    node.attackDamage = stats && stats.attack ? stats.attack : (elite ? 22 : 15);
    node.attackCooldown = stats && stats.attackCooldown ? stats.attackCooldown : (elite ? 1.15 : 1.35);
    node.attackTimer = 0;
    node.towerName = card ? card.name : (elite ? "高级防御" : "防御塔");
  } else if (node.nodeType === T.MINE) {
    if (!node.cardId) GameState.BindCardToNode(node, "economy", node.cost || 50);
    const card = (typeof CardSystem !== "undefined" && node.cardId) ? CardSystem.getCard(node.cardId) : null;
    const stats = card ? CardSystem.getComputedStats(card) : null;
    const elite = node.cost >= 100 || (card && card.rarity !== "common");
    node.hp = stats ? stats.buildingHp : (elite ? 220 : 160);
    node.maxHp = node.hp;
    // 直接进入金币生产循环，立即转圈计时
    node.productionTimer = 0;
    node.productionInterval = stats && stats.productionTime ? stats.productionTime : (elite ? 6.0 : 7.0);
    node.productionAmount = stats && stats.goldPerCycle ? stats.goldPerCycle : 10;
    node.mineName = card ? card.name : (elite ? "富矿" : "金矿");
  } else if (node.nodeType === T.EMPTY) {
    node.hp = 0;
    node.maxHp = 0;
    node.emptyOutcome = "empty";
    // 翻出空地时不显示任何提示，直接留一片真正的空地。
    node.resultFlashTimer = 0;
    node.resultLabel = "";
  }

  GameState.PaintTile(state, node.q, node.r, buyer, true);

  // 原产品式翻牌反馈：购买后六边形先显示原始购买面，再翻到实际结果。
  node.flipTimer = 0;
  node.flipDuration = 0.58;
  node.flipFromType = originalType || node.nodeType;
  node.flipFromCost = originalCost || node.cost;
  node.flipFromTerrain = originalTerrain;
  node.rarityRevealTriggered = false;
  node.rarityRevealTimer = 0;
  node.rarityRevealDuration = 1.05;
};

GameState.ResolveRandomNode = function (node) {
  const T = MapData.NODE_TYPE;
  const roll = 1 + Math.floor(Math.random() * 100);

  // 25 金问号：不会翻出矿/防御塔。
  // 按原产品视频和反馈修正为：小概率翻出“一次性小兵”，大概率为空地。
  if ((node.cost || 25) <= 25) {
    node.cost = 25;
    node.randomRoll = roll;
    if (roll <= 50) {
      // 25问号抽中“兵”时，获得的是一个持续产兵的兵营/兵卡建筑，不是一次性刷兵。
      node.nodeType = T.BARRACKS;
      const card = GameState.RollBarracksCardForPrice(25);
      if (card) {
        node.cardId = card.id;
        node.cardRarity = card.rarity;
      }
      return "barracks";
    }
    node.nodeType = T.EMPTY;
    return "empty";
  }

  // 保留高价随机节点扩展位（当前地图暂时不用）
  if (roll <= 50) node.nodeType = T.BARRACKS;
  else if (roll <= 75) node.nodeType = T.DEFENSE;
  else node.nodeType = T.MINE;
  node.cost = GetPriceByType(node.nodeType, Math.max(1, Math.floor((node.cost || 25) / 50)));
  return node.nodeType;
};

GameState.RollCardForRoleAndPrice = function (role, price) {
  if (typeof CardSystem === "undefined") return null;
  const deckCards = CardSystem.getDeckCards(CardSystem.PLAYER_META.activeDeckId).filter(c => c.role === role);
  if (!deckCards.length) return null;

  // 价格只影响稀有度权重：25也可能出高稀有度；250也可能出普通。
  let rarity = CardSystem.rollRarityForPrice(price);
  let pool = deckCards.filter(c => c.rarity === rarity);
  if (!pool.length) {
    pool = deckCards.filter(c => c.rarity === "common");
    if (!pool.length) pool = deckCards;
  }
  return pool[Math.floor(Math.random() * pool.length)];
};

GameState.RollBarracksCardForPrice = function (price) {
  return GameState.RollCardForRoleAndPrice("barracks", price);
};

GameState.BindCardToNode = function (node, role, price) {
  const card = GameState.RollCardForRoleAndPrice(role, price);
  if (!card) return null;
  node.cardId = card.id;
  node.cardRarity = card.rarity;
  return card;
};

GameState.UpdateNodeFeedback = function (state, dt) {
  for (const key in state.map.nodes) {
    const node = state.map.nodes[key];
    if (node.resultFlashTimer && node.resultFlashTimer > 0) {
      node.resultFlashTimer -= dt;
      if (node.resultFlashTimer <= 0) {
        node.resultFlashTimer = 0;
      }
    }
    if (node.flipDuration && node.flipTimer != null && node.flipTimer < node.flipDuration) {
      const prevFlipTimer = node.flipTimer;
      node.flipTimer += dt;
      if (node.flipTimer > node.flipDuration) node.flipTimer = node.flipDuration;
      const revealPoint = node.flipDuration * 0.5;
      if (!node.rarityRevealTriggered && prevFlipTimer < revealPoint && node.flipTimer >= revealPoint) {
        const isBuilding = node.nodeType !== MapData.NODE_TYPE.EMPTY && node.nodeType !== MapData.NODE_TYPE.RUIN && node.nodeType !== MapData.NODE_TYPE.BASE;
        const hasRarity = !!(node.cardRarity || node.cardId);
        if (node.owner === MapData.OWNER.PLAYER && isBuilding && hasRarity) {
          node.rarityRevealTriggered = true;
          node.rarityRevealDuration = 1.05;
          node.rarityRevealTimer = node.rarityRevealDuration;
        }
      }
    }
    if (node.rarityRevealTimer && node.rarityRevealTimer > 0) {
      node.rarityRevealTimer -= dt;
      if (node.rarityRevealTimer < 0) node.rarityRevealTimer = 0;
    }
  }

  if (state.killGoldBursts && state.killGoldBursts.length) {
    for (let i = state.killGoldBursts.length - 1; i >= 0; i--) {
      const burst = state.killGoldBursts[i];
      burst.timer -= dt;
      burst.y -= (burst.riseSpeed || Math.max(18, HexGrid.HEX_SIZE * 0.65)) * dt;
      if (burst.timer <= 0) state.killGoldBursts.splice(i, 1);
    }
  }
};

GameState.UpdateMines = function (state, dt) {
  for (const key in state.map.nodes) {
    const node = state.map.nodes[key];
    if (node.nodeType !== MapData.NODE_TYPE.MINE) continue;
    if (node.nodeState !== MapData.NODE_STATE.OWNED) continue;
    if (node.owner === MapData.OWNER.NONE) continue;

    node.productionTimer = (node.productionTimer || 0) + dt;
    const interval = node.productionInterval || 7.0;
    if (node.productionTimer >= interval) {
      node.productionTimer -= interval;
      const ownerData = (node.owner === "player") ? state.player : state.enemy;
      ownerData.gold += node.productionAmount || 8;
      node.coinFlashTimer = 0.45;
    }
    if (node.coinFlashTimer && node.coinFlashTimer > 0) {
      node.coinFlashTimer -= dt;
    }
  }
};

GameState.PaintTile = function (state, q, r, owner, revealAround) {
  const key = HexGrid.Key(q, r);
  const tile = state.map.tiles[key];
  if (!tile || tile.terrain === MapData.TERRAIN.WATER) return;
  tile.terrain = (owner === "player") ? MapData.TERRAIN.PLAYER : MapData.TERRAIN.ENEMY;

  // 参考视频：士兵走过只负责“染色/占线”，不会揭露地块类型。
  // 只有购买地块时，才会揭露周围一圈节点的类型。
  if (revealAround) MapData.RevealAroundNode(state.map, q, r);
};

GameState.ExpandTerritory = function (state, q, r, owner) {
  GameState.PaintTile(state, q, r, owner, true);
};

GameState.SpawnUnit = function (state, q, r, owner, tier, cardId) {
  const ownerData = (owner === "player") ? state.player : state.enemy;
  if (ownerData.population >= ownerData.maxPopulation) return null;
  const card = (typeof CardSystem !== "undefined" && cardId) ? CardSystem.getCard(cardId) : null;
  const stats = card ? CardSystem.getComputedStats(card) : null;
  const elite = tier === "elite";

  const unitHp = stats && stats.unitHp ? stats.unitHp : (elite ? 105 : 62);
  const attack = stats && stats.attack ? stats.attack : (elite ? 16 : 9);
  const speed = stats && stats.speed ? Math.max(0.42, stats.speed * 0.45) : (elite ? 0.72 : 0.58);
  const range = stats && stats.range ? stats.range : 0;

  const unit = {
    id: state.nextUnitId, q, r,
    px: 0, py: 0, targetPx: 0, targetPy: 0, moving: false,
    owner, tier: elite ? "elite" : "basic", cardId: card ? card.id : null, unitName: card ? card.name : null,
    unitClass: card ? (card.unitClass || "melee") : "melee",
    tags: card ? (card.tags || []) : [],
    traits: card && typeof CardSystem !== "undefined" && CardSystem.getEnabledTraitIds ? CardSystem.getEnabledTraitIds(card) : [],
    hp: unitHp, maxHp: unitHp,
    damage: attack,
    attackRange: range, attackCooldown: elite ? 1.05 : 1.25, attackTimer: 0,
    moveSpeed: speed, moveTimer: 0, popCost: elite ? 2 : 1,
    attackFxTimer: 0,
    killGoldValue: state.killGoldAmount || 1,
    killGoldGranted: false,
    path: [], pathIndex: 1,
    state: "idle", target: null,
  };
  const p = HexGrid.AxialToPixel(q, r);
  unit.px = p[0]; unit.py = p[1];
  unit.targetPx = unit.px; unit.targetPy = unit.py;

  state.nextUnitId += 1;
  ownerData.population += unit.popCost;
  state.units.push(unit);
  return unit;
};

GameState.AwardUnitKillGold = function (state, killerOwner, victim, amount) {
  if (!state || !victim || !killerOwner) return;
  if (killerOwner !== "player" && killerOwner !== "enemy") return;
  if (victim.owner === killerOwner || victim.killGoldGranted) return;

  const ownerData = killerOwner === "player" ? state.player : state.enemy;
  const bounty = amount || victim.killGoldValue || state.killGoldAmount || 1;
  victim.killGoldGranted = true;
  ownerData.gold += bounty;

  if (!state.killGoldBursts) state.killGoldBursts = [];
  state.killGoldBursts.push({
    x: victim.px,
    y: victim.py - HexGrid.HEX_SIZE * 0.42,
    riseSpeed: Math.max(18, HexGrid.HEX_SIZE * 0.65),
    amount: bounty,
    owner: killerOwner,
    timer: 0.7,
    duration: 0.7,
  });
};

GameState.RemoveDeadUnits = function (state) {
  for (let i = state.units.length - 1; i >= 0; i--) {
    const unit = state.units[i];
    if (unit.hp <= 0) {
      const ownerData = (unit.owner === "player") ? state.player : state.enemy;
      ownerData.population -= unit.popCost;
      state.units.splice(i, 1);
    }
  }
};

GameState.DestroyNode = function (state, key) {
  const node = state.map.nodes[key];
  if (!node) return;

  node.owner = MapData.OWNER.NONE;
  node.nodeState = MapData.NODE_STATE.OWNED; // 废墟是最终状态：显示在场上，但不能再次购买
  node.nodeType = MapData.NODE_TYPE.RUIN;
  node.cost = 0;
  node.hp = 0;
  node.maxHp = 0;
  node.spawnTimer = 0;
  node.spawnInterval = 0;
  node.productionTimer = 0;
  node.productionInterval = 0;
  node.attackTimer = 0;
  node.attackCooldown = 0;
  node.ruinTimer = 999;

  // 原产品表现更像“废墟地块”，不是重新变回可开拓中立问号。
  // 废墟可通行，但不可建造、不可购买。
  const tile = state.map.tiles[key];
  if (tile && tile.terrain !== MapData.TERRAIN.WATER) {
    tile.terrain = MapData.TERRAIN.RUIN;
    tile.walkable = true;
  }

  // 迫使所有原本攻击这个建筑或受到它影响的小兵转回寻路状态重新找目标
  for (const u of state.units) {
    if (u.target && u.target.type === "building" && u.target.key === key) {
      u.state = "idle";
      u.target = null;
      u.path = [];
    }
  }
};

GameState.CheckWinCondition = function (state) {
  if (state.gameOver) return;
  const playerBase = state.map.nodes[HexGrid.Key(state.map.playerBase[0], state.map.playerBase[1])];
  const enemyBase = state.map.nodes[HexGrid.Key(state.map.enemyBase[0], state.map.enemyBase[1])];
  if (playerBase && playerBase.hp <= 0) { state.gameOver = true; state.winner = "enemy"; }
  else if (enemyBase && enemyBase.hp <= 0) { state.gameOver = true; state.winner = "player"; }
};

if (typeof globalThis !== 'undefined') globalThis.GameState = GameState;
if (typeof module !== 'undefined') module.exports = GameState;
