// ============================================================================
// mapdata.js — 对应 scripts/MapData.lua
// 预设矩形地图，每个非水域格子都是节点，逐圈解锁
// 价格固定：矿50 问号25 防御50/100 进攻50/100/150/200/250
// ============================================================================
const MapData = {
  TERRAIN: { PLAYER:"player", ENEMY:"enemy", WATER:"water", NEUTRAL:"neutral", RUIN:"ruin" },
  NODE_TYPE: { BARRACKS:"barracks", DEFENSE:"defense", MINE:"mine", RANDOM:"random", EMPTY:"empty", SOLDIER:"soldier", RUIN:"ruin", BASE:"base" },
  NODE_STATE: { HIDDEN:"hidden", AVAILABLE:"available", OWNED:"owned" },
  OWNER: { NONE:"none", PLAYER:"player", ENEMY:"enemy" },
};

function GetPriceByType(nodeType, distFromBase) {
  if (nodeType === MapData.NODE_TYPE.MINE) return 50;
  if (nodeType === MapData.NODE_TYPE.RANDOM) return 25;
  if (nodeType === MapData.NODE_TYPE.EMPTY) return 25;
  if (nodeType === MapData.NODE_TYPE.SOLDIER) return 25;
  if (nodeType === MapData.NODE_TYPE.DEFENSE) return distFromBase <= 2 ? 50 : 100;
  if (nodeType === MapData.NODE_TYPE.BARRACKS) {
    // 原产品里 50 金基础兵点更常见，不只局限在基地紧邻 1 圈。
    if (distFromBase <= 2) return 50;
    if (distFromBase <= 3) return 100;
    if (distFromBase <= 4) return 150;
    if (distFromBase <= 5) return 200;
    return 250;
  }
  return 50;
}

function GetNodeTypeByDistance(distFromBase) {
  const roll = 1 + Math.floor(Math.random() * 100);
  const T = MapData.NODE_TYPE;
  // 当前阶段优先验证“翻问号”的核心乐趣，所以显著提高 RANDOM 概率。
  // 原仓库问号概率只有 15% / 20% / 25%，开局可见区域经常几乎看不到问号。
  if (distFromBase <= 2) {
    // 近基地：保留基础兵营，但把问号提高到 40%
    if (roll <= 35) return T.BARRACKS;
    if (roll <= 50) return T.DEFENSE;
    if (roll <= 60) return T.MINE;
    return T.RANDOM;
  } else if (distFromBase <= 4) {
    // 中场：问号 45%，更容易出现翻牌决策
    if (roll <= 30) return T.BARRACKS;
    if (roll <= 45) return T.DEFENSE;
    if (roll <= 55) return T.MINE;
    return T.RANDOM;
  } else {
    // 远端：问号 50%，让推进过程有更多盲盒感
    if (roll <= 25) return T.BARRACKS;
    if (roll <= 40) return T.DEFENSE;
    if (roll <= 50) return T.MINE;
    return T.RANDOM;
  }
}

function GetRectRowStart(q) { return -Math.floor(q / 2); }

function SetNodePreset(map, q, r, nodeType, cost) {
  const key = HexGrid.Key(q, r);
  const node = map.nodes[key];
  if (!node || node.nodeType === MapData.NODE_TYPE.BASE) return;
  node.nodeType = nodeType;
  node.cost = cost || GetPriceByType(nodeType, 1);
}

function EnsureMineInRing(map, baseQ, baseR) {
  const neighbors = HexGrid.GetNeighbors(baseQ, baseR);
  let hasMine = false;
  const ringKeys = [];
  for (const n of neighbors) {
    const key = HexGrid.Key(n[0], n[1]);
    const node = map.nodes[key];
    if (node && node.nodeType !== MapData.NODE_TYPE.BASE) {
      ringKeys.push(key);
      if (node.nodeType === MapData.NODE_TYPE.MINE) hasMine = true;
    }
  }
  if (!hasMine && ringKeys.length > 0) {
    const idx = Math.floor(Math.random() * ringKeys.length);
    const node = map.nodes[ringKeys[idx]];
    node.nodeType = MapData.NODE_TYPE.MINE;
    node.cost = 50;
  }
}

MapData.CreateDefaultMap = function () {
  // 关卡地图扩大：7x13 -> 10x20。
  // 基地不贴边，前后都留出更大的可发育空间。
  const numCols = 10, numRows = 20, qMin = -5, qMax = 4;
  const map = {
    tiles: {}, nodes: {},
    playerBase: [0, 15], enemyBase: [0, 4],
    numCols, numRows, qMin, qMax,
  };
  const playerBaseKey = HexGrid.Key(0, 15);
  const enemyBaseKey = HexGrid.Key(0, 4);

  // 中场湖区：扩大后改成更宽的中央水域，但左右两侧保留绕行通道。
  const waterSet = {};
  const waterTiles = [
    [-2,9],[-1,9],[0,9],[1,9],[2,9],
    [-3,10],[-2,10],[-1,10],[0,10],[1,10],[2,10],[3,10],
    [-2,11],[-1,11],[0,11],[1,11],[2,11],
  ];
  for (const p of waterTiles) waterSet[HexGrid.Key(p[0], p[1])] = true;

  // 生成矩形网格
  for (let q = qMin; q <= qMax; q++) {
    const rStart = GetRectRowStart(q);
    for (let row = 0; row < numRows; row++) {
      const r = rStart + row;
      const key = HexGrid.Key(q, r);
      const isWater = waterSet[key] === true;
      const distPlayer = HexGrid.Distance(q, r, map.playerBase[0], map.playerBase[1]);
      const distEnemy = HexGrid.Distance(q, r, map.enemyBase[0], map.enemyBase[1]);
      let terrain = MapData.TERRAIN.NEUTRAL;
      if (isWater) terrain = MapData.TERRAIN.WATER;
      else if (distPlayer < distEnemy) terrain = MapData.TERRAIN.PLAYER;
      else if (distEnemy < distPlayer) terrain = MapData.TERRAIN.ENEMY;
      map.tiles[key] = { q, r, terrain, walkable: !isWater };
    }
  }

  // 基地节点
  map.nodes[playerBaseKey] = { q:0, r:15, nodeType:MapData.NODE_TYPE.BASE, nodeState:MapData.NODE_STATE.OWNED, owner:MapData.OWNER.PLAYER, hp:1000, maxHp:1000 };
  map.nodes[enemyBaseKey]  = { q:0, r:4,  nodeType:MapData.NODE_TYPE.BASE, nodeState:MapData.NODE_STATE.OWNED, owner:MapData.OWNER.ENEMY,  hp:1000, maxHp:1000 };

  // 其余格子生成节点
  for (const key in map.tiles) {
    const tile = map.tiles[key];
    if (key !== playerBaseKey && key !== enemyBaseKey && tile.terrain !== MapData.TERRAIN.WATER) {
      const distPlayer = HexGrid.Distance(tile.q, tile.r, map.playerBase[0], map.playerBase[1]);
      const distEnemy = HexGrid.Distance(tile.q, tile.r, map.enemyBase[0], map.enemyBase[1]);
      const distFromBase = Math.min(distPlayer, distEnemy);
      const nodeType = GetNodeTypeByDistance(distFromBase);
      const price = GetPriceByType(nodeType, distFromBase);
      map.nodes[key] = {
        q: tile.q, r: tile.r, nodeType,
        nodeState: MapData.NODE_STATE.HIDDEN,
        owner: MapData.OWNER.NONE,
        cost: price, hp: 0, maxHp: 0,
        buildTimer: 0, buildDuration: 0,
        spawnTimer: 0, spawnInterval: 5.0,
      };
    }
  }

  EnsureMineInRing(map, map.playerBase[0], map.playerBase[1]);
  EnsureMineInRing(map, map.enemyBase[0], map.enemyBase[1]);

  // 开局基地周边六格规律（参考三张原产品开局截图）：
  // 1) 必有两个左右侧 25 问号盲盒；2) 必有两个左右侧 50 基础点；
  // 3) 必有一个高价点（100 或 250）；4) 剩余一格通常是 50 基础点或第三个 25 问号。
  const openingVariant = Math.floor(Math.random() * 3);
  if (openingVariant === 0) {
    SetNodePreset(map, 0, 14, MapData.NODE_TYPE.BARRACKS, 50);
    SetNodePreset(map, 1, 14, MapData.NODE_TYPE.BARRACKS, 50);
    SetNodePreset(map, -1, 15, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, -1, 16, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, 1, 15, MapData.NODE_TYPE.MINE, 50);
    SetNodePreset(map, 0, 16, MapData.NODE_TYPE.BARRACKS, 250);
  } else if (openingVariant === 1) {
    SetNodePreset(map, 0, 14, MapData.NODE_TYPE.DEFENSE, 50);
    SetNodePreset(map, -1, 15, MapData.NODE_TYPE.DEFENSE, 100);
    SetNodePreset(map, 1, 15, MapData.NODE_TYPE.MINE, 50);
    SetNodePreset(map, 0, 16, MapData.NODE_TYPE.BARRACKS, 50);
    SetNodePreset(map, -1, 16, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, 1, 14, MapData.NODE_TYPE.BARRACKS, 50);
  } else {
    SetNodePreset(map, 0, 14, MapData.NODE_TYPE.DEFENSE, 250);
    SetNodePreset(map, -1, 15, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, -1, 16, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, 1, 15, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, 0, 16, MapData.NODE_TYPE.BARRACKS, 50);
    SetNodePreset(map, 1, 14, MapData.NODE_TYPE.MINE, 50);
  }

  // 敌方镜像，保持双方开局节奏一致。
  if (openingVariant === 0) {
    SetNodePreset(map, 0, 5, MapData.NODE_TYPE.BARRACKS, 50);
    SetNodePreset(map, -1, 5, MapData.NODE_TYPE.BARRACKS, 50);
    SetNodePreset(map, 1, 4, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, 1, 3, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, -1, 4, MapData.NODE_TYPE.MINE, 50);
    SetNodePreset(map, 0, 3, MapData.NODE_TYPE.BARRACKS, 250);
  } else if (openingVariant === 1) {
    SetNodePreset(map, 0, 5, MapData.NODE_TYPE.DEFENSE, 50);
    SetNodePreset(map, 1, 4, MapData.NODE_TYPE.DEFENSE, 100);
    SetNodePreset(map, -1, 4, MapData.NODE_TYPE.MINE, 50);
    SetNodePreset(map, 0, 3, MapData.NODE_TYPE.BARRACKS, 50);
    SetNodePreset(map, 1, 3, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, -1, 5, MapData.NODE_TYPE.BARRACKS, 50);
  } else {
    SetNodePreset(map, 0, 5, MapData.NODE_TYPE.DEFENSE, 250);
    SetNodePreset(map, 1, 4, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, 1, 3, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, -1, 4, MapData.NODE_TYPE.RANDOM, 25);
    SetNodePreset(map, 0, 3, MapData.NODE_TYPE.BARRACKS, 50);
    SetNodePreset(map, -1, 5, MapData.NODE_TYPE.MINE, 50);
  }

  MapData.RevealAroundBase(map, map.playerBase[0], map.playerBase[1]);
  MapData.RevealAroundBase(map, map.enemyBase[0], map.enemyBase[1]);
  return map;
};

MapData.RevealAroundBase = function (map, baseQ, baseR) {
  const neighbors = HexGrid.GetNeighbors(baseQ, baseR);
  for (const n of neighbors) {
    const key = HexGrid.Key(n[0], n[1]);
    const node = map.nodes[key];
    if (node && node.nodeState === MapData.NODE_STATE.HIDDEN) node.nodeState = MapData.NODE_STATE.AVAILABLE;
  }
};

MapData.RevealAroundNode = function (map, q, r) {
  const neighbors = HexGrid.GetNeighbors(q, r);
  for (const n of neighbors) {
    const key = HexGrid.Key(n[0], n[1]);
    const node = map.nodes[key];
    if (node && node.nodeState === MapData.NODE_STATE.HIDDEN) node.nodeState = MapData.NODE_STATE.AVAILABLE;
  }
};


if (typeof globalThis !== 'undefined') globalThis.MapData = MapData;
if (typeof module !== 'undefined') module.exports = MapData;
