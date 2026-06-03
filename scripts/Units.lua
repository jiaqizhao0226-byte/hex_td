-- ============================================================================
-- Units.lua - 兵种逻辑（生产、移动、战斗）
-- ============================================================================

local HexGrid = require("HexGrid")
local Pathfinding = require("Pathfinding")
local MapData = require("MapData")

local Units = {}

--- 更新所有兵营的生产计时器
--- @param state table GameState
--- @param dt number
function Units.UpdateBarracks(state, dt)
    for key, node in pairs(state.map.nodes) do
        if node.nodeType == MapData.NODE_TYPE.BARRACKS and node.owner ~= MapData.OWNER.NONE then
            node.spawnTimer = node.spawnTimer + dt
            if node.spawnTimer >= node.spawnInterval then
                node.spawnTimer = node.spawnTimer - node.spawnInterval
                -- 生产单位
                local GameState = require("GameState")
                local unit = GameState.SpawnUnit(state, node.q, node.r, node.owner)
                if unit then
                    -- 给新单位设置路径
                    local goalQ, goalR
                    if node.owner == "player" then
                        goalQ, goalR = state.map.enemyBase[1], state.map.enemyBase[2]
                    else
                        goalQ, goalR = state.map.playerBase[1], state.map.playerBase[2]
                    end
                    local path = Pathfinding.FindPath(state.map, node.q, node.r, goalQ, goalR)
                    if path then
                        unit.path = path
                        unit.pathIndex = 2  -- 跳过起点
                        unit.state = "moving"
                    end
                end
            end
        end
    end
end

--- 更新所有单位状态
--- @param state table GameState
--- @param dt number
function Units.UpdateUnits(state, dt)
    for _, unit in ipairs(state.units) do
        if unit.hp > 0 then
            if unit.state == "moving" then
                Units.UpdateMovement(state, unit, dt)
            elseif unit.state == "attacking" then
                Units.UpdateAttack(state, unit, dt)
            elseif unit.state == "idle" then
                -- 寻找新目标
                Units.FindTarget(state, unit)
            end
        end
    end
end

--- 更新单位移动
function Units.UpdateMovement(state, unit, dt)
    -- 检查是否有敌方单位在附近（1格内）
    local enemy = Units.FindNearbyEnemy(state, unit)
    if enemy then
        unit.state = "attacking"
        unit.target = enemy
        return
    end

    -- 沿路径移动
    if unit.pathIndex > #unit.path then
        -- 到达终点（攻击基地）
        unit.state = "attacking"
        -- 目标设为敌方基地
        local baseKey
        if unit.owner == "player" then
            baseKey = HexGrid.Key(state.map.enemyBase[1], state.map.enemyBase[2])
        else
            baseKey = HexGrid.Key(state.map.playerBase[1], state.map.playerBase[2])
        end
        unit.target = {type = "base", key = baseKey}
        return
    end

    -- 计算目标位置
    local target = unit.path[unit.pathIndex]
    local targetPx, targetPy = HexGrid.AxialToPixel(target[1], target[2])

    -- 平滑移动
    local dx = targetPx - unit.px
    local dy = targetPy - unit.py
    local dist = math.sqrt(dx * dx + dy * dy)

    local movePixelsPerSec = unit.moveSpeed * HexGrid.HEX_HEIGHT * HexGrid.PERSPECTIVE_Y
    local moveThisFrame = movePixelsPerSec * dt

    if dist <= moveThisFrame then
        -- 到达当前路径点
        unit.px = targetPx
        unit.py = targetPy
        unit.q = target[1]
        unit.r = target[2]
        unit.pathIndex = unit.pathIndex + 1
    else
        -- 继续移动
        local ratio = moveThisFrame / dist
        unit.px = unit.px + dx * ratio
        unit.py = unit.py + dy * ratio
    end
end

--- 更新单位攻击
function Units.UpdateAttack(state, unit, dt)
    unit.attackTimer = unit.attackTimer + dt

    if unit.attackTimer >= unit.attackCooldown then
        unit.attackTimer = 0

        if unit.target then
            if unit.target.type == "base" then
                -- 攻击基地
                local baseNode = state.map.nodes[unit.target.key]
                if baseNode and baseNode.hp > 0 then
                    baseNode.hp = baseNode.hp - unit.damage
                else
                    unit.state = "idle"
                    unit.target = nil
                end
            else
                -- 攻击单位
                local targetUnit = unit.target
                if targetUnit.hp > 0 then
                    targetUnit.hp = targetUnit.hp - unit.damage
                    if targetUnit.hp <= 0 then
                        unit.state = "moving"
                        unit.target = nil
                    end
                else
                    unit.state = "moving"
                    unit.target = nil
                end
            end
        else
            unit.state = "idle"
        end
    end
end

--- 查找附近敌方单位
function Units.FindNearbyEnemy(state, unit)
    local closestDist = 999
    local closest = nil

    for _, other in ipairs(state.units) do
        if other.owner ~= unit.owner and other.hp > 0 then
            local dx = other.px - unit.px
            local dy = other.py - unit.py
            local dist = math.sqrt(dx * dx + dy * dy)
            -- 1.5 格距离内视为近身
            if dist < HexGrid.HEX_HEIGHT * 1.5 and dist < closestDist then
                closestDist = dist
                closest = other
            end
        end
    end

    return closest
end

--- 为单位寻找新目标
function Units.FindTarget(state, unit)
    -- 先检查附近敌人
    local enemy = Units.FindNearbyEnemy(state, unit)
    if enemy then
        unit.state = "attacking"
        unit.target = enemy
        return
    end

    -- 没有敌人，继续前进
    if unit.path and unit.pathIndex <= #unit.path then
        unit.state = "moving"
    else
        -- 重新寻路到敌方基地
        local goalQ, goalR
        if unit.owner == "player" then
            goalQ, goalR = state.map.enemyBase[1], state.map.enemyBase[2]
        else
            goalQ, goalR = state.map.playerBase[1], state.map.playerBase[2]
        end
        local path = Pathfinding.FindPath(state.map, unit.q, unit.r, goalQ, goalR)
        if path then
            unit.path = path
            unit.pathIndex = 2
            unit.state = "moving"
        end
    end
end

--- 更新防御塔攻击
function Units.UpdateTowers(state, dt)
    for key, node in pairs(state.map.nodes) do
        if node.nodeType == MapData.NODE_TYPE.DEFENSE and node.owner ~= MapData.OWNER.NONE then
            node.attackTimer = (node.attackTimer or 0) + dt
            if node.attackTimer >= (node.attackCooldown or 1.0) then
                -- 查找射程内的敌方单位
                local target = Units.FindEnemyInRange(state, node)
                if target then
                    target.hp = target.hp - (node.attackDamage or 15)
                    node.attackTimer = 0
                end
            end
        end
    end
end

--- 查找防御塔射程内的敌方单位
function Units.FindEnemyInRange(state, node)
    local range = (node.attackRange or 3) * HexGrid.HEX_HEIGHT
    local nodePx, nodePy = HexGrid.AxialToPixel(node.q, node.r)
    local enemyOwner = (node.owner == "player") and "enemy" or "player"

    local closest = nil
    local closestDist = range + 1

    for _, unit in ipairs(state.units) do
        if unit.owner == enemyOwner and unit.hp > 0 then
            local dx = unit.px - nodePx
            local dy = unit.py - nodePy
            local dist = math.sqrt(dx * dx + dy * dy)
            if dist < range and dist < closestDist then
                closestDist = dist
                closest = unit
            end
        end
    end

    return closest
end

return Units
