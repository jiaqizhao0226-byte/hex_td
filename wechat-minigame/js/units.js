// ============================================================================
// units.js — 对应 scripts/Units.lua
// 兵营生产、单位移动、战斗、防御塔
// ============================================================================
const Units = {};

Units.UpdateBarracks = function (state, dt) {
  for (const key in state.map.nodes) {
    const node = state.map.nodes[key];
    if (node.nodeType === MapData.NODE_TYPE.BARRACKS && node.nodeState === MapData.NODE_STATE.OWNED && node.owner !== MapData.OWNER.NONE) {
      node.spawnTimer += dt;
      if (node.spawnTimer >= node.spawnInterval) {
        node.spawnTimer -= node.spawnInterval;
        const unit = GameState.SpawnUnit(state, node.q, node.r, node.owner, node.unitTier || "basic", node.unitCardId || node.cardId || null);
        if (unit) {
          // 出兵时立即把脚下格子染成自己的颜色（夺回领地）
          GameState.PaintTile(state, node.q, node.r, node.owner, false);

          // 如果自家建筑正在挨打，新刷出来的小兵优先回防。
          const defendPath = Units.FindDefensePath(state, node.owner, node.q, node.r);
          if (defendPath) {
            unit.path = defendPath;
            unit.pathIndex = 1;
            unit.state = "moving";
          } else {
            let goalQ, goalR;
            if (node.owner === "player") { goalQ = state.map.enemyBase[0]; goalR = state.map.enemyBase[1]; }
            else { goalQ = state.map.playerBase[0]; goalR = state.map.playerBase[1]; }
            const path = Units.FindPathForUnit(state, unit, goalQ, goalR);
            if (path) { unit.path = path; unit.pathIndex = 1; unit.state = "moving"; } // JS 数组0基：起点idx0，下一步idx1
            else { unit.state = "idle"; }
          }
        }
      }
    }
  }
};

Units.UpdateUnits = function (state, dt) {
  Units.UpdateProjectiles(state, dt);
  for (const unit of state.units) {
    if (unit.hp > 0) {
      if (unit.attackFxTimer && unit.attackFxTimer > 0) unit.attackFxTimer -= dt;
      if (unit.state === "moving") Units.UpdateMovement(state, unit, dt);
      else if (unit.state === "attacking") Units.UpdateAttack(state, unit, dt);
      else if (unit.state === "idle") Units.FindTarget(state, unit);
    }
  }
};

Units.UpdateMovement = function (state, unit, dt) {
  const enemy = Units.FindNearbyEnemy(state, unit);
  if (enemy) { unit.state = "attacking"; unit.target = enemy; return; }

  const rangedTarget = Units.FindAttackTargetInRange(state, unit);
  if (rangedTarget) { unit.state = "attacking"; unit.target = rangedTarget; return; }

  // 1. 检查是否已经接近了路径终点。如果终点是敌方已占领建筑/墙，在最后一格停下转入攻击。
  if (unit.path && unit.pathIndex >= unit.path.length - 1) {
    const goal = unit.path[unit.path.length - 1];
    const goalKey = HexGrid.Key(goal[0], goal[1]);
    const node = state.map.nodes[goalKey];
    if (node && node.owner !== unit.owner && node.nodeState === MapData.NODE_STATE.OWNED) {
      unit.state = "attacking";
      unit.target = { type: node.nodeType === MapData.NODE_TYPE.BASE ? "base" : "building", key: goalKey };
      return;
    }
  }

  // 2. 如果路径走完了（正常走到了基地或终点，但未触发提前停顿）
  if (unit.path && unit.pathIndex >= unit.path.length) {
    const lastTileCoords = unit.path[unit.path.length - 1];
    const lastKey = HexGrid.Key(lastTileCoords[0], lastTileCoords[1]);
    const node = state.map.nodes[lastKey];
    if (node && node.owner !== unit.owner && node.nodeState === MapData.NODE_STATE.OWNED) {
      unit.state = "attacking";
      unit.target = { type: node.nodeType === MapData.NODE_TYPE.BASE ? "base" : "building", key: lastKey };
    } else {
      unit.state = "idle";
    }
    return;
  }

  if (!unit.path || unit.path.length === 0 || unit.pathIndex == null) {
    unit.state = "idle";
    return;
  }

  const target = unit.path[unit.pathIndex];
  const targetKey = HexGrid.Key(target[0], target[1]);
  const targetNode = state.map.nodes[targetKey];

  // 动态墙体检测：路径可能是在建筑尚未购买/尚未成墙前算出来的。
  // 如果下一步目标格现在已经变成敌方已占建筑，绝对不能继续走进去，必须停下攻击这格建筑。
  if (!Units.IsFlyingUnit(unit) && targetNode && targetNode.owner !== unit.owner && targetNode.owner !== MapData.OWNER.NONE && targetNode.nodeState === MapData.NODE_STATE.OWNED) {
    if (targetNode.nodeType === MapData.NODE_TYPE.RUIN || targetNode.nodeType === MapData.NODE_TYPE.EMPTY) {
      // 废墟/空地可通行
    } else {
      unit.state = "attacking";
      unit.target = { type: targetNode.nodeType === MapData.NODE_TYPE.BASE ? "base" : "building", key: targetKey };
      return;
    }
  }

  const tp = HexGrid.AxialToPixel(target[0], target[1]);
  const targetPx = tp[0], targetPy = tp[1];
  const dx = targetPx - unit.px, dy = targetPy - unit.py;
  const dist = Math.sqrt(dx*dx + dy*dy);
  const movePixelsPerSec = unit.moveSpeed * HexGrid.HEX_HEIGHT * HexGrid.PERSPECTIVE_Y;
  const moveThisFrame = movePixelsPerSec * dt;

  if (dist <= moveThisFrame) {
    unit.px = targetPx; unit.py = targetPy;
    unit.q = target[0]; unit.r = target[1];
    unit.pathIndex += 1;

    // --- 领地染色机制 ---
    // 飞行单位从空中跨越地形/城墙，不通过飞行路径染色，避免越墙时把敌方建筑脚下染色。
    if (!Units.IsFlyingUnit(unit)) GameState.PaintTile(state, unit.q, unit.r, unit.owner, false);
  } else {
    const ratio = moveThisFrame / dist;
    unit.px += dx * ratio; unit.py += dy * ratio;
  }
};

Units.ApplyDamageToUnit = function (state, targetUnit, damage, killerOwner, attacker) {
  if (!targetUnit || targetUnit.hp <= 0) return false;
  targetUnit.hp -= Units.GetDamageAgainstUnit(attacker, targetUnit, damage);
  if (targetUnit.hp <= 0) {
    GameState.AwardUnitKillGold(state, killerOwner, targetUnit);
    return true;
  }
  return false;
};

Units.UpdateAttack = function (state, unit, dt) {
  unit.attackTimer += dt;
  if (unit.attackTimer >= unit.attackCooldown) {
    unit.attackTimer = 0;
    if (unit.target) {
      if (unit.target.type === "base") {
        const baseNode = state.map.nodes[unit.target.key];
        const baseOwner = baseNode ? baseNode.owner : null;
        // 主基地只有在同一个城堡群里的外围/旁边建筑都被拆掉后，才允许被打。
        // 否则会出现“基地已死但周围还有一圈建筑”的不合理情况。
        if (baseNode && baseOwner && Units.HasConnectedNonBaseBuildings(state, baseOwner)) {
          unit.state = "idle"; unit.target = null;
          return;
        }
        if (baseNode && baseNode.hp > 0) {
          if (Units.IsRangedUnit(unit)) {
            Units.FireProjectile(state, unit, unit.target);
          } else {
            baseNode.hp -= unit.damage;
            unit.attackFxTimer = 0.18;
            Units.MarkNodeUnderAttack(baseNode, unit);
          }
        }
        else { unit.state = "idle"; unit.target = null; }
      } else if (unit.target.type === "building") {
        const bldNode = state.map.nodes[unit.target.key];
        if (bldNode && bldNode.hp > 0 && bldNode.owner !== unit.owner && bldNode.nodeState === MapData.NODE_STATE.OWNED) {
          if (Units.IsRangedUnit(unit)) {
            Units.FireProjectile(state, unit, unit.target);
          } else {
            const dmg = Units.GetDamageAgainstTarget(unit, bldNode);
            bldNode.hp -= dmg;
            unit.attackFxTimer = 0.18;
            Units.MarkNodeUnderAttack(bldNode, unit);
            if (bldNode.hp <= 0) {
              // 建筑损毁！
              GameState.DestroyNode(state, unit.target.key);
              unit.state = "idle"; unit.target = null;
            }
          }
        } else {
          unit.state = "idle"; unit.target = null;
        }
      } else {
        const targetUnit = unit.target;
        if (targetUnit.hp > 0) {
          if (Units.IsRangedUnit(unit)) {
            const d = HexGrid.Distance(unit.q, unit.r, targetUnit.q, targetUnit.r);
            if (d > Math.max(1, Math.floor(unit.attackRange || 1))) { unit.state = "idle"; unit.target = null; return; }
          } else if (targetUnit.q !== unit.q || targetUnit.r !== unit.r) {
            unit.state = "idle"; unit.target = null; return;
          }
          if (Units.IsRangedUnit(unit)) {
            Units.FireProjectile(state, unit, targetUnit);
          } else {
            const killed = Units.ApplyDamageToUnit(state, targetUnit, unit.damage, unit.owner, unit);
            unit.attackFxTimer = 0.18;
            if (killed) { unit.state = "idle"; unit.target = null; } // 杀敌后进入 idle 重新进行一次全局寻路
          }
        } else {
          unit.state = "idle"; unit.target = null;
        }
      }
    } else {
      unit.state = "idle";
    }
  }
};

Units.GetTargetPoint = function (state, target) {
  if (!target) return null;
  if (target.type === "base" || target.type === "building") {
    const node = state.map.nodes[target.key];
    if (!node) return null;
    const p = HexGrid.AxialToPixel(node.q, node.r);
    return { x: p[0], y: p[1], q: node.q, r: node.r, node };
  }
  if (target.hp != null) return { x: target.px, y: target.py, q: target.q, r: target.r, unit: target };
  return null;
};

Units.FireProjectile = function (state, unit, target) {
  if (!state.projectiles) state.projectiles = [];
  const point = Units.GetTargetPoint(state, target);
  if (!point) { unit.state = "idle"; unit.target = null; return; }
  const dx = point.x - unit.px, dy = point.y - unit.py;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const isSiege = unit.unitClass === "siege";
  const speed = isSiege ? 245 : 420;
  state.projectiles.push({
    owner: unit.owner,
    shooterId: unit.id,
    cardId: unit.cardId || null,
    unitClass: unit.unitClass || "ranged",
    startX: unit.px,
    startY: unit.py - (isSiege ? 4 : 2),
    x: unit.px,
    y: unit.py,
    target,
    targetId: target && target.id,
    targetKey: target && target.key,
    targetType: target && target.type,
    targetX: point.x,
    targetY: point.y,
    damage: unit.damage || 1,
    tags: unit.tags || [],
    traits: unit.traits || [],
    elapsed: 0,
    duration: Math.max(0.18, Math.min(0.85, dist / speed)),
    arcHeight: isSiege ? Math.max(22, Math.min(58, dist * 0.22)) : 0,
  });
  unit.attackFxTimer = 0.18;
};

Units.UpdateProjectiles = function (state, dt) {
  if (!state.projectiles || !state.projectiles.length) return;
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.elapsed += dt;
    const liveTarget = Units.GetLiveProjectileTarget(state, p);
    if (liveTarget) {
      p.targetX = liveTarget.x;
      p.targetY = liveTarget.y;
    }
    const t = Math.max(0, Math.min(1, p.elapsed / Math.max(0.001, p.duration)));
    p.x = p.startX + (p.targetX - p.startX) * t;
    p.y = p.startY + (p.targetY - p.startY) * t - Math.sin(Math.PI * t) * (p.arcHeight || 0);
    if (t >= 1) {
      Units.ApplyProjectileDamage(state, p);
      state.projectiles.splice(i, 1);
    }
  }
};

Units.GetLiveProjectileTarget = function (state, projectile) {
  if (projectile.targetType === "building" || projectile.targetType === "base") {
    const node = state.map.nodes[projectile.targetKey];
    if (!node || node.hp <= 0) return null;
    const p = HexGrid.AxialToPixel(node.q, node.r);
    return { x: p[0], y: p[1], node };
  }
  for (const unit of state.units) {
    if (unit.id === projectile.targetId && unit.hp > 0) return { x: unit.px, y: unit.py, unit };
  }
  return null;
};

Units.ApplyProjectileDamage = function (state, projectile) {
  const live = Units.GetLiveProjectileTarget(state, projectile);
  if (!live) return;
  if (live.unit) {
    Units.ApplyDamageToUnit(state, live.unit, projectile.damage || 1, projectile.owner, projectile);
    return;
  }
  const node = live.node;
  if (!node || node.owner === projectile.owner || node.nodeState !== MapData.NODE_STATE.OWNED) return;
  if (projectile.targetType === "base" && Units.HasConnectedNonBaseBuildings(state, node.owner)) return;
  const dmg = Units.GetDamageAgainstTarget(projectile, node);
  node.hp -= dmg;
  Units.MarkNodeUnderAttack(node, { id: projectile.shooterId || -1, owner: projectile.owner });
  if (node.hp <= 0 && node.nodeType !== MapData.NODE_TYPE.BASE) GameState.DestroyNode(state, projectile.targetKey);
};

Units.GetTraitIds = function (source) {
  return source && source.traits ? source.traits : [];
};

Units.GetNodeTags = function (targetNode) {
  if (!targetNode || !targetNode.cardId || typeof CardSystem === "undefined") return [];
  const card = CardSystem.getCard(targetNode.cardId);
  return card && card.tags ? card.tags : [];
};

Units.GetDamageAgainstUnit = function (source, targetUnit, baseDamage) {
  let dmg = baseDamage || 1;
  const traits = Units.GetTraitIds(source);
  const targetTags = targetUnit && targetUnit.tags ? targetUnit.tags : [];
  if (traits.includes("hunter") && targetTags.includes("flying")) dmg *= 1.3;
  if (traits.includes("undead_hunter") && targetTags.includes("undead")) dmg *= 1.2;
  if (traits.includes("fear_source") && targetTags.includes("human")) dmg *= 1.2;
  return Math.round(dmg);
};

Units.GetDamageAgainstTarget = function (unit, targetNode) {
  let dmg = unit.damage || 1;
  const tags = unit.tags || [];
  const traits = Units.GetTraitIds(unit);
  const targetTags = Units.GetNodeTags(targetNode);
  if (tags.includes("siege") && targetNode && targetNode.nodeType !== MapData.NODE_TYPE.BASE) dmg *= 1.3;
  if (traits.includes("destroyer") && targetNode && targetNode.nodeType !== MapData.NODE_TYPE.BASE) dmg *= 1.3;
  if (traits.includes("undead_hunter") && targetTags.includes("undead")) dmg *= 1.2;
  if (traits.includes("fear_source") && targetTags.includes("human")) dmg *= 1.2;
  return Math.round(dmg);
};

Units.IsRangedUnit = function (unit) {
  return unit.unitClass === "ranged" || unit.unitClass === "siege" || (unit.attackRange || 0) > 1;
};

Units.IsFlyingUnit = function (unit) {
  return !!(unit && unit.tags && unit.tags.includes("flying"));
};

Units.FindPathForUnit = function (state, unit, goalQ, goalR) {
  if (Units.IsFlyingUnit(unit)) return Pathfinding.FindFlyingPath(state.map, unit.q, unit.r, goalQ, goalR);
  return Pathfinding.FindPath(state.map, unit.q, unit.r, goalQ, goalR, unit.owner, state.map.nodes);
};

Units.FindAttackTargetInRange = function (state, unit) {
  if (!Units.IsRangedUnit(unit)) return null;
  const range = Math.max(1, Math.floor(unit.attackRange || 1));
  const enemyOwner = unit.owner === "player" ? "enemy" : "player";

  // 攻城单位优先打建筑；普通远程优先打敌兵。
  if (unit.unitClass === "siege") {
    const b = Units.FindEnemyBuildingInHexRange(state, unit, range);
    if (b) return b;
  }

  let bestUnit = null, bestD = range + 1;
  for (const other of state.units) {
    if (other.owner !== unit.owner && other.hp > 0) {
      const d = HexGrid.Distance(unit.q, unit.r, other.q, other.r);
      if (d <= range && d < bestD) { bestUnit = other; bestD = d; }
    }
  }
  if (bestUnit) return bestUnit;

  return Units.FindEnemyBuildingInHexRange(state, unit, range);
};

Units.FindEnemyBuildingInHexRange = function (state, unit, range) {
  const oppositeOwner = unit.owner === "player" ? "enemy" : "player";
  let best = null, bestD = range + 1;
  for (const key in state.map.nodes) {
    const node = state.map.nodes[key];
    if (!node || node.owner !== oppositeOwner || node.nodeState !== MapData.NODE_STATE.OWNED) continue;
    if (node.nodeType === MapData.NODE_TYPE.RUIN || node.nodeType === MapData.NODE_TYPE.EMPTY) continue;
    const d = HexGrid.Distance(unit.q, unit.r, node.q, node.r);
    if (d <= range && d < bestD) {
      best = { type: node.nodeType === MapData.NODE_TYPE.BASE ? "base" : "building", key };
      bestD = d;
    }
  }
  return best;
};

Units.FindNearbyEnemy = function (state, unit) {
  let closestDist = 999, closest = null;
  for (const other of state.units) {
    if (other.owner !== unit.owner && other.hp > 0) {
      // 近战兵：必须进入同一个六边形格子才会发生接战。
      // 后续如果加远程兵，再按 attackRange 做跨格攻击。
      const sameTile = other.q === unit.q && other.r === unit.r;
      if (!sameTile) continue;

      const dx = other.px - unit.px, dy = other.py - unit.py;
      const dist = Math.sqrt(dx*dx + dy*dy);
      if (dist < closestDist) { closestDist = dist; closest = other; }
    }
  }
  return closest;
};

Units.FindTarget = function (state, unit) {
  const enemy = Units.FindNearbyEnemy(state, unit);
  if (enemy) { unit.state = "attacking"; unit.target = enemy; return; }

  // 空闲单位也优先响应自家建筑求援。
  const defendPath = Units.FindDefensePath(state, unit.owner, unit.q, unit.r);
  if (defendPath) {
    unit.path = defendPath;
    unit.pathIndex = 1;
    unit.state = "moving";
    return;
  }

  const rangedTarget = Units.FindAttackTargetInRange(state, unit);
  if (rangedTarget) { unit.state = "attacking"; unit.target = rangedTarget; return; }

  const oppositeOwner = (unit.owner === "player") ? "enemy" : "player";

  // 飞行单位无视城墙/水域阻挡，不走“先拆墙”逻辑；直接飞向敌方基地方向。
  if (Units.IsFlyingUnit(unit)) {
    let goalQ, goalR;
    if (unit.owner === "player") { goalQ = state.map.enemyBase[0]; goalR = state.map.enemyBase[1]; }
    else { goalQ = state.map.playerBase[0]; goalR = state.map.playerBase[1]; }
    const flyingPath = Units.FindPathForUnit(state, unit, goalQ, goalR);
    if (flyingPath) { unit.path = flyingPath; unit.pathIndex = 1; unit.state = "moving"; return; }
  }

  // 1. 进攻优先级：先打最近的敌方城墙/建筑，不要无脑往基地直冲。
  // 只要路上有可达的敌方已占领节点（矿/塔/兵营/空地墙等），就优先拆它。
  const nearestBuildingPath = Units.FindNearestEnemyBuildingPath(state, unit, oppositeOwner);
  if (nearestBuildingPath) {
    unit.path = nearestBuildingPath;
    unit.pathIndex = 1;
    unit.state = "moving";
    return;
  }

  // 2. 没有任何敌方建筑可拆后，才尝试向对方大本营寻路。
  let goalQ, goalR;
  if (unit.owner === "player") { goalQ = state.map.enemyBase[0]; goalR = state.map.enemyBase[1]; }
  else { goalQ = state.map.playerBase[0]; goalR = state.map.playerBase[1]; }

  let path = Units.FindPathForUnit(state, unit, goalQ, goalR);
  if (path) {
    unit.path = path; unit.pathIndex = 1; unit.state = "moving";
    return;
  }

  // 3. 无基地路径也无可拆建筑时，保持 idle。
  unit.state = "idle";
};

Units.MarkNodeUnderAttack = function (node, attackerUnit) {
  if (!node || !attackerUnit) return;
  node.underAttackTimer = 4.0;
  node.lastAttackerId = attackerUnit.id;
};

Units.GetUnitById = function (state, id) {
  for (const unit of state.units) {
    if (unit.id === id && unit.hp > 0) return unit;
  }
  return null;
};

Units.FindDefensePath = function (state, owner, fromQ, fromR) {
  let bestPath = null;
  let bestDist = Infinity;

  for (const key in state.map.nodes) {
    const node = state.map.nodes[key];
    if (!node || node.owner !== owner || node.nodeState !== MapData.NODE_STATE.OWNED) continue;
    if (!node.underAttackTimer || node.underAttackTimer <= 0) continue;
    if (node.nodeType === MapData.NODE_TYPE.RUIN || node.nodeType === MapData.NODE_TYPE.EMPTY) continue;

    const attacker = Units.GetUnitById(state, node.lastAttackerId);
    let targetQ = node.q, targetR = node.r;
    if (attacker) { targetQ = attacker.q; targetR = attacker.r; }

    const p = Pathfinding.FindPath(state.map, fromQ, fromR, targetQ, targetR, owner, state.map.nodes);
    if (p && p.length < bestDist) {
      bestPath = p;
      bestDist = p.length;
    }
  }

  return bestPath;
};

Units.FindNearestEnemyBuildingPath = function (state, unit, oppositeOwner) {
  let bestPath = null;
  let bestDist = Infinity;

  for (const key in state.map.nodes) {
    const node = state.map.nodes[key];
    if (!node) continue;
    if (node.owner !== oppositeOwner) continue;
    if (node.nodeState !== MapData.NODE_STATE.OWNED) continue;
    if (node.nodeType === MapData.NODE_TYPE.BASE) continue;
    if (node.nodeType === MapData.NODE_TYPE.RUIN || node.nodeType === MapData.NODE_TYPE.EMPTY) continue;

    // 允许终点是敌方建筑，路径会走到它旁边并在 UpdateMovement 里停下攻击。
    const p = Units.FindPathForUnit(state, unit, node.q, node.r);
    if (p && p.length < bestDist) {
      bestPath = p;
      bestDist = p.length;
    }
  }

  return bestPath;
};

Units.UpdateUnderAttackTimers = function (state, dt) {
  for (const key in state.map.nodes) {
    const node = state.map.nodes[key];
    if (node.underAttackTimer && node.underAttackTimer > 0) {
      node.underAttackTimer -= dt;
      if (node.underAttackTimer <= 0) {
        node.underAttackTimer = 0;
        node.lastAttackerId = null;
      }
    }
  }
};

Units.GetBaseKeyForOwner = function (state, owner) {
  const base = owner === "player" ? state.map.playerBase : state.map.enemyBase;
  return HexGrid.Key(base[0], base[1]);
};

Units.GetConnectedBaseFortKeys = function (state, owner) {
  const startKey = Units.GetBaseKeyForOwner(state, owner);
  const start = state.map.nodes[startKey];
  if (!start || start.owner !== owner || start.nodeState !== MapData.NODE_STATE.OWNED) return [];

  const result = [];
  const queue = [startKey];
  const visited = { [startKey]: true };
  let head = 0;

  while (head < queue.length) {
    const key = queue[head++];
    result.push(key);
    const node = state.map.nodes[key];
    if (!node) continue;
    for (const d of HexGrid.DIRECTIONS) {
      const nk = HexGrid.Key(node.q + d[0], node.r + d[1]);
      if (visited[nk]) continue;
      const next = state.map.nodes[nk];
      if (next && next.owner === owner && next.nodeState === MapData.NODE_STATE.OWNED) {
        visited[nk] = true;
        queue.push(nk);
      }
    }
  }
  return result;
};

Units.HasConnectedNonBaseBuildings = function (state, owner) {
  const keys = Units.GetConnectedBaseFortKeys(state, owner);
  for (const key of keys) {
    const node = state.map.nodes[key];
    if (node && node.nodeType !== MapData.NODE_TYPE.BASE && node.nodeType !== MapData.NODE_TYPE.EMPTY && node.nodeType !== MapData.NODE_TYPE.RUIN) return true;
  }
  return false;
};

Units.FindNearestConnectedNonBaseBuildingPath = function (state, unit, owner) {
  const keys = Units.GetConnectedBaseFortKeys(state, owner);
  let bestPath = null, bestDist = Infinity;
  for (const key of keys) {
    const node = state.map.nodes[key];
    if (!node || node.nodeType === MapData.NODE_TYPE.BASE || node.nodeType === MapData.NODE_TYPE.EMPTY || node.nodeType === MapData.NODE_TYPE.RUIN) continue;
    const p = Units.FindPathForUnit(state, unit, node.q, node.r);
    if (p && p.length < bestDist) {
      bestPath = p;
      bestDist = p.length;
    }
  }
  return bestPath;
};

Units.UpdateTowers = function (state, dt) {
  for (const key in state.map.nodes) {
    const node = state.map.nodes[key];
    if (node.nodeType === MapData.NODE_TYPE.DEFENSE && node.nodeState === MapData.NODE_STATE.OWNED && node.owner !== MapData.OWNER.NONE) {
      node.attackTimer = (node.attackTimer || 0) + dt;
      if (node.attackTimer >= (node.attackCooldown || 1.0)) {
        const target = Units.FindEnemyInRange(state, node);
        if (target) {
          Units.ApplyDamageToUnit(state, target, node.attackDamage || 15, node.owner);
          node.attackTimer = 0;
        }
      }
    }
  }
};

Units.UpdateBaseDefense = function (state, dt) {
  const baseKeys = [
    HexGrid.Key(state.map.playerBase[0], state.map.playerBase[1]),
    HexGrid.Key(state.map.enemyBase[0], state.map.enemyBase[1])
  ];
  for (const key of baseKeys) {
    const base = state.map.nodes[key];
    if (!base || base.hp <= 0 || base.nodeState !== MapData.NODE_STATE.OWNED) continue;
    base.attackTimer = (base.attackTimer || 0) + dt;
    const cooldown = base.attackCooldown || 0.8;
    if (base.attackTimer >= cooldown) {
      const target = Units.FindEnemyInHexRange(state, base, 4);
      if (target) {
        Units.ApplyDamageToUnit(state, target, base.attackDamage || 32, base.owner);
        base.attackTimer = 0;
        base.muzzleFlashTimer = 0.18;
      }
    }
    if (base.muzzleFlashTimer && base.muzzleFlashTimer > 0) base.muzzleFlashTimer -= dt;
  }
};

Units.FindEnemyInHexRange = function (state, node, hexRange) {
  const enemyOwner = (node.owner === "player") ? "enemy" : "player";
  let closest = null, closestDist = hexRange + 1;
  for (const unit of state.units) {
    if (unit.owner === enemyOwner && unit.hp > 0) {
      const d = HexGrid.Distance(node.q, node.r, unit.q, unit.r);
      if (d <= hexRange && d < closestDist) {
        closest = unit;
        closestDist = d;
      }
    }
  }
  return closest;
};

Units.FindEnemyInRange = function (state, node) {
  const range = (node.attackRange || 3) * HexGrid.HEX_HEIGHT;
  const np = HexGrid.AxialToPixel(node.q, node.r);
  const enemyOwner = (node.owner === "player") ? "enemy" : "player";
  let closest = null, closestDist = range + 1;
  for (const unit of state.units) {
    if (unit.owner === enemyOwner && unit.hp > 0) {
      const dx = unit.px - np[0], dy = unit.py - np[1];
      const dist = Math.sqrt(dx*dx + dy*dy);
      if (dist < range && dist < closestDist) { closestDist = dist; closest = unit; }
    }
  }
  return closest;
};

if (typeof globalThis !== 'undefined') globalThis.Units = Units;
if (typeof module !== 'undefined') module.exports = Units;
