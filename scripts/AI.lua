-- ============================================================================
-- AI.lua - 简单 AI 对手逻辑
-- AI 以固定节奏购买属于自己侧的节点
-- ============================================================================

local MapData = require("MapData")
local HexGrid = require("HexGrid")

local AI = {}

AI.thinkInterval = 3.0   -- 每3秒决策一次
AI.thinkTimer = 2.0      -- 初始延迟

--- 更新 AI 逻辑
--- @param state table GameState
--- @param dt number
function AI.Update(state, dt)
    if state.gameOver then return end

    AI.thinkTimer = AI.thinkTimer + dt
    if AI.thinkTimer < AI.thinkInterval then return end
    AI.thinkTimer = 0

    -- 查找可购买的节点（必须是 AVAILABLE 状态，优先便宜的、靠近自己基地的）
    local candidates = {}
    for key, node in pairs(state.map.nodes) do
        if node.nodeState == MapData.NODE_STATE.AVAILABLE and node.owner == MapData.OWNER.NONE and node.cost then
            -- AI 偏好靠近自己基地的节点
            local dist = HexGrid.Distance(node.q, node.r, state.map.enemyBase[1], state.map.enemyBase[2])
            if state.enemy.gold >= node.cost then
                table.insert(candidates, {key = key, cost = node.cost, dist = dist})
            end
        end
    end

    if #candidates == 0 then return end

    -- 按距离排序（优先近的）
    table.sort(candidates, function(a, b)
        if a.dist == b.dist then
            return a.cost < b.cost
        end
        return a.dist < b.dist
    end)

    -- 购买第一个可购买的
    local GameState = require("GameState")
    local chosen = candidates[1]
    GameState.TryPurchaseNode(state, chosen.key, "enemy")
end

return AI
