-- ============================================================================
-- GameState.lua - 游戏状态管理
-- 管理金币、人口、计时器、胜负条件等
-- ============================================================================

local MapData = require("MapData")

local GameState = {}

--- 创建新游戏状态
function GameState.New()
    local state = {
        -- 玩家数据
        player = {
            gold = 64,
            goldPerSec = 0.8,    -- 基础每秒金币（慢节奏）
            population = 0,
            maxPopulation = 100,
            name = "Player",
            trophies = 118,
        },

        -- 敌方数据（AI）
        enemy = {
            gold = 64,
            goldPerSec = 0.8,
            population = 0,
            maxPopulation = 100,
            name = "AI Enemy",
            trophies = 90,
        },

        -- 对局数据
        timer = 200.0,           -- 对局倒计时（秒）
        gameOver = false,
        winner = nil,            -- "player" / "enemy" / nil

        -- 地图数据
        map = nil,

        -- 活动单位
        units = {},              -- 所有活动单位列表
        nextUnitId = 1,

        -- 金币累积器（浮点累积，整数结算）
        playerGoldAccum = 0,
        enemyGoldAccum = 0,
    }

    -- 初始化地图
    state.map = MapData.CreateDefaultMap()

    return state
end

--- 更新金币增长
--- @param state table
--- @param dt number
function GameState.UpdateGold(state, dt)
    -- 玩家金币
    state.playerGoldAccum = state.playerGoldAccum + state.player.goldPerSec * dt
    if state.playerGoldAccum >= 1.0 then
        local add = math.floor(state.playerGoldAccum)
        state.player.gold = state.player.gold + add
        state.playerGoldAccum = state.playerGoldAccum - add
    end

    -- 敌方金币
    state.enemyGoldAccum = state.enemyGoldAccum + state.enemy.goldPerSec * dt
    if state.enemyGoldAccum >= 1.0 then
        local add = math.floor(state.enemyGoldAccum)
        state.enemy.gold = state.enemy.gold + add
        state.enemyGoldAccum = state.enemyGoldAccum - add
    end
end

--- 更新对局计时器
--- @param state table
--- @param dt number
function GameState.UpdateTimer(state, dt)
    if state.gameOver then return end

    state.timer = state.timer - dt
    if state.timer <= 0 then
        state.timer = 0
        -- 时间到，比较基地血量
        local HexGrid = require("HexGrid")
        local playerBase = state.map.nodes[HexGrid.Key(state.map.playerBase[1], state.map.playerBase[2])]
        local enemyBase = state.map.nodes[HexGrid.Key(state.map.enemyBase[1], state.map.enemyBase[2])]
        if playerBase and enemyBase then
            if playerBase.hp > enemyBase.hp then
                state.winner = "player"
            elseif enemyBase.hp > playerBase.hp then
                state.winner = "enemy"
            else
                state.winner = "draw"
            end
        end
        state.gameOver = true
    end
end

--- 尝试购买节点
--- @param state table
--- @param key string 节点坐标键
--- @param buyer string "player" or "enemy"
--- @return boolean 是否购买成功
function GameState.TryPurchaseNode(state, key, buyer)
    local node = state.map.nodes[key]
    if not node then return false end
    -- 必须是已解锁且未拥有状态
    if node.nodeState ~= MapData.NODE_STATE.AVAILABLE then return false end
    if node.owner ~= MapData.OWNER.NONE then return false end

    local buyerData = (buyer == "player") and state.player or state.enemy
    if buyerData.gold < node.cost then return false end

    -- 扣除金币
    buyerData.gold = buyerData.gold - node.cost

    -- 设置归属和状态
    node.owner = buyer
    node.nodeState = MapData.NODE_STATE.OWNED

    -- 根据节点类型设置属性
    if node.nodeType == MapData.NODE_TYPE.BARRACKS then
        node.hp = 200
        node.maxHp = 200
        node.spawnTimer = 0
        node.spawnInterval = 5.0   -- 出兵慢一些
    elseif node.nodeType == MapData.NODE_TYPE.DEFENSE then
        node.hp = 300
        node.maxHp = 300
        node.attackRange = 3
        node.attackDamage = 15
        node.attackCooldown = 1.2
        node.attackTimer = 0
    elseif node.nodeType == MapData.NODE_TYPE.MINE then
        node.hp = 150
        node.maxHp = 150
        buyerData.goldPerSec = buyerData.goldPerSec + 0.6
    elseif node.nodeType == MapData.NODE_TYPE.RANDOM then
        -- 随机翻牌
        local roll = math.random(100)
        if roll <= 50 then
            node.nodeType = MapData.NODE_TYPE.BARRACKS
            node.hp = 300
            node.maxHp = 300
            node.spawnTimer = 0
            node.spawnInterval = 4.0
        elseif roll <= 75 then
            node.nodeType = MapData.NODE_TYPE.DEFENSE
            node.hp = 400
            node.maxHp = 400
            node.attackRange = 4
            node.attackDamage = 25
            node.attackCooldown = 1.0
            node.attackTimer = 0
        else
            node.nodeType = MapData.NODE_TYPE.MINE
            node.hp = 200
            node.maxHp = 200
            buyerData.goldPerSec = buyerData.goldPerSec + 1.2
        end
    end

    -- 更新领地
    GameState.ExpandTerritory(state, node.q, node.r, buyer)

    -- 解锁周围隐藏节点
    MapData.RevealAroundNode(state.map, node.q, node.r)

    return true
end

--- 扩展领地
function GameState.ExpandTerritory(state, q, r, owner)
    local HexGrid = require("HexGrid")
    local key = HexGrid.Key(q, r)
    local tile = state.map.tiles[key]
    if tile then
        if owner == "player" then
            tile.terrain = MapData.TERRAIN.PLAYER
        else
            tile.terrain = MapData.TERRAIN.ENEMY
        end
    end
end

--- 生成单位
--- @param state table
--- @param q number 生成位置
--- @param r number
--- @param owner string "player" or "enemy"
--- @return table unit
function GameState.SpawnUnit(state, q, r, owner)
    local ownerData = (owner == "player") and state.player or state.enemy

    -- 检查人口上限
    if ownerData.population >= ownerData.maxPopulation then
        return nil
    end

    local unit = {
        id = state.nextUnitId,
        q = q,
        r = r,
        -- 像素位置（用于平滑移动）
        px = 0,
        py = 0,
        targetPx = 0,
        targetPy = 0,
        moving = false,

        owner = owner,
        hp = 60,
        maxHp = 60,
        damage = 10,
        attackRange = 1,      -- 近战
        attackCooldown = 1.0,
        attackTimer = 0,
        moveSpeed = 0.7,      -- 每秒移动格数（慢节奏）
        moveTimer = 0,
        popCost = 1,

        -- 寻路
        path = {},
        pathIndex = 1,

        -- 状态
        state = "idle",  -- idle, moving, attacking, dead
        target = nil,    -- 攻击目标 (unit/node)
    }

    -- 计算初始像素位置
    local HexGrid = require("HexGrid")
    unit.px, unit.py = HexGrid.AxialToPixel(q, r)
    unit.targetPx = unit.px
    unit.targetPy = unit.py

    state.nextUnitId = state.nextUnitId + 1
    ownerData.population = ownerData.population + unit.popCost
    table.insert(state.units, unit)

    return unit
end

--- 移除死亡单位
function GameState.RemoveDeadUnits(state)
    for i = #state.units, 1, -1 do
        local unit = state.units[i]
        if unit.hp <= 0 then
            local ownerData = (unit.owner == "player") and state.player or state.enemy
            ownerData.population = ownerData.population - unit.popCost
            table.remove(state.units, i)
        end
    end
end

--- 检查胜负条件（基地被摧毁）
function GameState.CheckWinCondition(state)
    if state.gameOver then return end

    local HexGrid = require("HexGrid")
    local playerBaseKey = HexGrid.Key(state.map.playerBase[1], state.map.playerBase[2])
    local enemyBaseKey = HexGrid.Key(state.map.enemyBase[1], state.map.enemyBase[2])
    local playerBase = state.map.nodes[playerBaseKey]
    local enemyBase = state.map.nodes[enemyBaseKey]

    if playerBase and playerBase.hp <= 0 then
        state.gameOver = true
        state.winner = "enemy"
    elseif enemyBase and enemyBase.hp <= 0 then
        state.gameOver = true
        state.winner = "player"
    end
end

return GameState
