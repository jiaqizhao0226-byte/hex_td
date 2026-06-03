-- ============================================================================
-- MapData.lua - 预设地图配置（矩形布局）
-- 每个非水域格子都是可翻开的节点
-- 开局只有基地周围一圈可购买，逐步解锁
-- 价格按类型固定：矿50, 问号25, 防御50/100, 进攻50/100/150/200/250
-- ============================================================================

local MapData = {}

-- 地形类型
MapData.TERRAIN = {
    PLAYER = "player",      -- 玩家领地（浅蓝色）
    ENEMY = "enemy",        -- 敌方领地（红色）
    WATER = "water",        -- 不可通行区域（白色/冰面）
    NEUTRAL = "neutral",    -- 中立区域
}

-- 节点类型（确定性，玩家看得到图标）
MapData.NODE_TYPE = {
    BARRACKS = "barracks",  -- 兵营/进攻（骷髅图标）
    DEFENSE = "defense",    -- 防御塔（盾牌图标）
    MINE = "mine",          -- 矿（金币图标）
    RANDOM = "random",      -- 随机（问号图标）
    BASE = "base",          -- 基地
}

-- 节点状态
MapData.NODE_STATE = {
    HIDDEN = "hidden",      -- 隐藏（尚未解锁，不显示价格）
    AVAILABLE = "available", -- 已解锁（显示价格和类型，可购买）
    OWNED = "owned",        -- 已拥有
}

-- 节点归属
MapData.OWNER = {
    NONE = "none",
    PLAYER = "player",
    ENEMY = "enemy",
}

--- 根据类型和距离决定固定价格
--- 矿=50, 问号=25, 防御=50/100, 进攻=50/100/150/200/250
--- @param nodeType string
--- @param distFromBase number
--- @return number
local function GetPriceByType(nodeType, distFromBase)
    if nodeType == MapData.NODE_TYPE.MINE then
        return 50
    elseif nodeType == MapData.NODE_TYPE.RANDOM then
        return 25
    elseif nodeType == MapData.NODE_TYPE.DEFENSE then
        if distFromBase <= 2 then return 50 end
        return 100
    elseif nodeType == MapData.NODE_TYPE.BARRACKS then
        if distFromBase <= 1 then return 50
        elseif distFromBase <= 2 then return 100
        elseif distFromBase <= 3 then return 150
        elseif distFromBase <= 4 then return 200
        else return 250
        end
    end
    return 50
end

--- 根据距离基地的格数决定节点类型（加权随机）
--- @param distFromBase number
--- @return string nodeType
local function GetNodeTypeByDistance(distFromBase)
    local roll = math.random(100)

    if distFromBase <= 1 then
        -- 最近：50% 兵营, 20% 防御塔, 15% 矿, 15% 随机
        if roll <= 50 then return MapData.NODE_TYPE.BARRACKS end
        if roll <= 70 then return MapData.NODE_TYPE.DEFENSE end
        if roll <= 85 then return MapData.NODE_TYPE.MINE end
        return MapData.NODE_TYPE.RANDOM
    elseif distFromBase <= 2 then
        -- 中近：50% 兵营, 20% 防御塔, 15% 矿, 15% 随机
        if roll <= 50 then return MapData.NODE_TYPE.BARRACKS end
        if roll <= 70 then return MapData.NODE_TYPE.DEFENSE end
        if roll <= 85 then return MapData.NODE_TYPE.MINE end
        return MapData.NODE_TYPE.RANDOM
    elseif distFromBase <= 4 then
        -- 中场：45% 兵营, 20% 防御塔, 15% 矿, 20% 随机
        if roll <= 45 then return MapData.NODE_TYPE.BARRACKS end
        if roll <= 65 then return MapData.NODE_TYPE.DEFENSE end
        if roll <= 80 then return MapData.NODE_TYPE.MINE end
        return MapData.NODE_TYPE.RANDOM
    else
        -- 远处：40% 兵营, 25% 防御塔, 10% 矿, 25% 随机
        if roll <= 40 then return MapData.NODE_TYPE.BARRACKS end
        if roll <= 65 then return MapData.NODE_TYPE.DEFENSE end
        if roll <= 75 then return MapData.NODE_TYPE.MINE end
        return MapData.NODE_TYPE.RANDOM
    end
end

--- 计算矩形地图中每列的 r 起始值
--- 使地图在视觉上呈矩形（补偿 axial 坐标的对角偏移）
--- @param q number 列坐标
--- @return number rStart
local function GetRectRowStart(q)
    return -math.floor(q / 2)
end

--- 确保基地周围一圈至少有一个矿
--- @param map table
--- @param baseQ number
--- @param baseR number
local function EnsureMineInRing(map, baseQ, baseR)
    local HexGrid = require("HexGrid")
    local neighbors = HexGrid.GetNeighbors(baseQ, baseR)

    -- 检查是否已有矿
    local hasMine = false
    local ringKeys = {}
    for _, n in ipairs(neighbors) do
        local key = HexGrid.Key(n[1], n[2])
        local node = map.nodes[key]
        if node and node.nodeType ~= MapData.NODE_TYPE.BASE then
            table.insert(ringKeys, key)
            if node.nodeType == MapData.NODE_TYPE.MINE then
                hasMine = true
            end
        end
    end

    -- 如果没有矿，随机选一个非矿节点改为矿
    if not hasMine and #ringKeys > 0 then
        local idx = math.random(#ringKeys)
        local node = map.nodes[ringKeys[idx]]
        node.nodeType = MapData.NODE_TYPE.MINE
        node.cost = 50  -- 矿固定50
    end
end

--- 创建默认地图（矩形布局）
--- 竖屏布局：玩家在下方，敌方在上方
function MapData.CreateDefaultMap()
    local HexGrid = require("HexGrid")

    local numCols = 7        -- 列数（q 从 -3 到 3）
    local numRows = 13       -- 每列行数
    local qMin = -3
    local qMax = 3

    local map = {
        tiles = {},      -- 所有格子 key -> tile_data
        nodes = {},      -- 所有节点 key -> node_data
        playerBase = nil,
        enemyBase = nil,
        numCols = numCols,
        numRows = numRows,
        qMin = qMin,
        qMax = qMax,
    }

    -- 基地位置（在中央列，上下对称）
    map.playerBase = {0, 11}
    map.enemyBase = {0, 1}
    local playerBaseKey = HexGrid.Key(0, 11)
    local enemyBaseKey = HexGrid.Key(0, 1)

    -- 定义水域（中场区域制造战略隘口）
    local waterSet = {}
    local waterTiles = {
        {-3, 7}, {-3, 8},
        {-2, 7},
        {3, 4}, {3, 5},
        {2, 5},
    }
    for _, pos in ipairs(waterTiles) do
        waterSet[HexGrid.Key(pos[1], pos[2])] = true
    end

    -- 生成矩形六边形网格
    for q = qMin, qMax do
        local rStart = GetRectRowStart(q)
        for row = 0, numRows - 1 do
            local r = rStart + row
            local key = HexGrid.Key(q, r)

            -- 水域检测
            local isWater = waterSet[key] == true

            -- 领地划分（基于到基地的距离）
            local distPlayer = HexGrid.Distance(q, r, map.playerBase[1], map.playerBase[2])
            local distEnemy = HexGrid.Distance(q, r, map.enemyBase[1], map.enemyBase[2])
            local terrain = MapData.TERRAIN.NEUTRAL

            if isWater then
                terrain = MapData.TERRAIN.WATER
            elseif distPlayer < distEnemy then
                terrain = MapData.TERRAIN.PLAYER
            elseif distEnemy < distPlayer then
                terrain = MapData.TERRAIN.ENEMY
            end

            map.tiles[key] = {
                q = q,
                r = r,
                terrain = terrain,
                walkable = not isWater,
            }
        end
    end

    -- 添加基地节点
    map.nodes[playerBaseKey] = {
        q = 0, r = 11,
        nodeType = MapData.NODE_TYPE.BASE,
        nodeState = MapData.NODE_STATE.OWNED,
        owner = MapData.OWNER.PLAYER,
        hp = 1000,
        maxHp = 1000,
    }
    map.nodes[enemyBaseKey] = {
        q = 0, r = 1,
        nodeType = MapData.NODE_TYPE.BASE,
        nodeState = MapData.NODE_STATE.OWNED,
        owner = MapData.OWNER.ENEMY,
        hp = 1000,
        maxHp = 1000,
    }

    -- 为每个非水域、非基地格子生成节点
    for key, tile in pairs(map.tiles) do
        if key ~= playerBaseKey and key ~= enemyBaseKey and tile.terrain ~= MapData.TERRAIN.WATER then
            local distPlayer = HexGrid.Distance(tile.q, tile.r, map.playerBase[1], map.playerBase[2])
            local distEnemy = HexGrid.Distance(tile.q, tile.r, map.enemyBase[1], map.enemyBase[2])

            -- 用距更近基地的距离来决定类型和价格
            local distFromBase = math.min(distPlayer, distEnemy)
            local nodeType = GetNodeTypeByDistance(distFromBase)
            local price = GetPriceByType(nodeType, distFromBase)

            map.nodes[key] = {
                q = tile.q,
                r = tile.r,
                nodeType = nodeType,
                nodeState = MapData.NODE_STATE.HIDDEN,
                owner = MapData.OWNER.NONE,
                cost = price,
                hp = 0,
                maxHp = 0,
                spawnTimer = 0,
                spawnInterval = 5.0,
            }
        end
    end

    -- 确保双方基地周围至少各有一个矿
    EnsureMineInRing(map, map.playerBase[1], map.playerBase[2])
    EnsureMineInRing(map, map.enemyBase[1], map.enemyBase[2])

    -- 解锁基地周围一圈（设为 AVAILABLE）
    MapData.RevealAroundBase(map, map.playerBase[1], map.playerBase[2])
    MapData.RevealAroundBase(map, map.enemyBase[1], map.enemyBase[2])

    return map
end

--- 解锁基地周围一圈节点
function MapData.RevealAroundBase(map, baseQ, baseR)
    local HexGrid = require("HexGrid")
    local neighbors = HexGrid.GetNeighbors(baseQ, baseR)
    for _, n in ipairs(neighbors) do
        local key = HexGrid.Key(n[1], n[2])
        local node = map.nodes[key]
        if node and node.nodeState == MapData.NODE_STATE.HIDDEN then
            node.nodeState = MapData.NODE_STATE.AVAILABLE
        end
    end
end

--- 购买节点后，解锁该节点周围的隐藏节点
function MapData.RevealAroundNode(map, q, r)
    local HexGrid = require("HexGrid")
    local neighbors = HexGrid.GetNeighbors(q, r)
    for _, n in ipairs(neighbors) do
        local key = HexGrid.Key(n[1], n[2])
        local node = map.nodes[key]
        if node and node.nodeState == MapData.NODE_STATE.HIDDEN then
            node.nodeState = MapData.NODE_STATE.AVAILABLE
        end
    end
end

return MapData
