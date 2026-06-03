-- ============================================================================
-- Pathfinding.lua - BFS 寻路（六边形网格）
-- ============================================================================

local HexGrid = require("HexGrid")

local Pathfinding = {}

--- BFS 寻路
--- @param map table 地图数据
--- @param startQ number 起点 q
--- @param startR number 起点 r
--- @param goalQ number 终点 q
--- @param goalR number 终点 r
--- @return table|nil 路径数组 {{q,r}, ...} 或 nil（无路径）
function Pathfinding.FindPath(map, startQ, startR, goalQ, goalR)
    local startKey = HexGrid.Key(startQ, startR)
    local goalKey = HexGrid.Key(goalQ, goalR)

    if startKey == goalKey then
        return {{startQ, startR}}
    end

    -- BFS
    local queue = {{startQ, startR}}
    local visited = {[startKey] = true}
    local cameFrom = {}  -- key -> {q, r}（前驱节点）
    local head = 1

    while head <= #queue do
        local current = queue[head]
        head = head + 1
        local cq, cr = current[1], current[2]
        local currentKey = HexGrid.Key(cq, cr)

        -- 检查是否到达目标
        if currentKey == goalKey then
            -- 重建路径
            local path = {}
            local key = goalKey
            while key ~= startKey do
                local coords = {HexGrid.FromKey(key)}
                table.insert(path, 1, coords)
                local prev = cameFrom[key]
                if prev then
                    key = HexGrid.Key(prev[1], prev[2])
                else
                    break
                end
            end
            table.insert(path, 1, {startQ, startR})
            return path
        end

        -- 遍历邻居
        local neighbors = HexGrid.GetNeighbors(cq, cr)
        for _, neighbor in ipairs(neighbors) do
            local nq, nr = neighbor[1], neighbor[2]
            local nKey = HexGrid.Key(nq, nr)

            if not visited[nKey] then
                local tile = map.tiles[nKey]
                -- 目标格可以是终点（即使上面有建筑），或者是可行走的格子
                if tile and (tile.walkable or nKey == goalKey) then
                    visited[nKey] = true
                    cameFrom[nKey] = {cq, cr}
                    table.insert(queue, {nq, nr})
                end
            end
        end
    end

    -- 无路径
    return nil
end

return Pathfinding
