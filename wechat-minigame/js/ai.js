// ============================================================================
// ai.js — 对应 scripts/AI.lua
// 简单 AI：固定节奏购买自己侧节点，优先近基地、便宜的
// ============================================================================
const AI = {
  thinkInterval: 6.0,
  thinkTimer: 4.0,

  Update(state, dt) {
    if (state.gameOver) return;
    this.thinkTimer += dt;
    if (this.thinkTimer < this.thinkInterval) return;
    this.thinkTimer = 0;

    const candidates = [];
    for (const key in state.map.nodes) {
      const node = state.map.nodes[key];
      if (node.nodeState === MapData.NODE_STATE.AVAILABLE && node.owner === MapData.OWNER.NONE && node.cost) {
        if (!GameState.CanPurchaseOnTile(state, node, "enemy")) continue;
        const dist = HexGrid.Distance(node.q, node.r, state.map.enemyBase[0], state.map.enemyBase[1]);
        if (state.enemy.gold >= node.cost) candidates.push({ key, cost: node.cost, dist });
      }
    }
    if (candidates.length === 0) return;
    candidates.sort((a, b) => (a.dist === b.dist) ? (a.cost - b.cost) : (a.dist - b.dist));
    GameState.TryPurchaseNode(state, candidates[0].key, "enemy");
  },
};


if (typeof globalThis !== 'undefined') globalThis.AI = AI;
if (typeof module !== 'undefined') module.exports = AI;
