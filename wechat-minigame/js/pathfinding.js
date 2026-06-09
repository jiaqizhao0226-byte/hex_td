// ============================================================================
// pathfinding.js — 对应 scripts/Pathfinding.lua
// BFS 寻路（六边形网格，避开水域）
// ============================================================================
const Pathfinding = {
  // 扩展：支持传入 owner 与 nodes 数据，用于避开敌方城墙建筑（不能穿墙）
  FindPath(map, startQ, startR, goalQ, goalR, owner, nodes) {
    const startKey = HexGrid.Key(startQ, startR);
    const goalKey = HexGrid.Key(goalQ, goalR);
    if (startKey === goalKey) return [[startQ, startR]];

    const queue = [[startQ, startR]];
    const visited = { [startKey]: true };
    const cameFrom = {};
    let head = 0;

    while (head < queue.length) {
      const current = queue[head++];
      const cq = current[0], cr = current[1];
      const currentKey = HexGrid.Key(cq, cr);

      if (currentKey === goalKey) {
        const path = [];
        let key = goalKey;
        while (key !== startKey) {
          const coords = HexGrid.FromKey(key);
          path.unshift(coords);
          const prev = cameFrom[key];
          if (prev) key = HexGrid.Key(prev[0], prev[1]);
          else break;
        }
        path.unshift([startQ, startR]);
        return path;
      }

      const neighbors = HexGrid.GetNeighbors(cq, cr);
      for (const nb of neighbors) {
        const nq = nb[0], nr = nb[1];
        const nKey = HexGrid.Key(nq, nr);
        if (!visited[nKey]) {
          const tile = map.tiles[nKey];
          const node = nodes && nodes[nKey];
          
          // 如果该地块上有属于敌方的已购建筑（包括基地），视为障碍物不能通行
          // 唯一的例外是：如果我们要去的目标终点 (goalKey) 正好是该敌方建筑，则允许走入（供走到它面前去攻击它）
          let isEnemyObstacle = false;
          if (owner && node && node.nodeState === MapData.NODE_STATE.OWNED && node.owner !== owner && node.owner !== MapData.OWNER.NONE) {
            isEnemyObstacle = !(node.nodeType === MapData.NODE_TYPE.EMPTY || node.nodeType === MapData.NODE_TYPE.RUIN);
          }

          if (tile && tile.walkable && (!isEnemyObstacle || nKey === goalKey)) {
            visited[nKey] = true;
            cameFrom[nKey] = [cq, cr];
            queue.push([nq, nr]);
          }
        }
      }
    }
    return null;
  },

  FindFlyingPath(map, startQ, startR, goalQ, goalR) {
    const startKey = HexGrid.Key(startQ, startR);
    const goalKey = HexGrid.Key(goalQ, goalR);
    if (startKey === goalKey) return [[startQ, startR]];

    const queue = [[startQ, startR]];
    const visited = { [startKey]: true };
    const cameFrom = {};
    let head = 0;

    while (head < queue.length) {
      const current = queue[head++];
      const cq = current[0], cr = current[1];
      const currentKey = HexGrid.Key(cq, cr);
      if (currentKey === goalKey) {
        const path = [];
        let key = goalKey;
        while (key !== startKey) {
          const coords = HexGrid.FromKey(key);
          path.unshift(coords);
          const prev = cameFrom[key];
          if (prev) key = HexGrid.Key(prev[0], prev[1]);
          else break;
        }
        path.unshift([startQ, startR]);
        return path;
      }
      const neighbors = HexGrid.GetNeighbors(cq, cr);
      for (const nb of neighbors) {
        const nq = nb[0], nr = nb[1];
        const nKey = HexGrid.Key(nq, nr);
        if (visited[nKey]) continue;
        const tile = map.tiles[nKey];
        if (!tile) continue;
        // 飞行单位只受地图边界限制，不受水域和敌方建筑阻挡。
        visited[nKey] = true;
        cameFrom[nKey] = [cq, cr];
        queue.push([nq, nr]);
      }
    }
    return null;
  },
};


if (typeof globalThis !== 'undefined') globalThis.Pathfinding = Pathfinding;
if (typeof module !== 'undefined') module.exports = Pathfinding;
