-- ============================================================================
-- Renderer.lua - NanoVG 地图渲染器
-- 负责绘制六边形网格、节点、单位、特效
-- ============================================================================

local HexGrid = require("HexGrid")
local MapData = require("MapData")

local Renderer = {}

-- 颜色配置（对应截图中的视觉风格）
Renderer.COLORS = {
    -- 领地颜色
    playerTile = {160, 210, 240, 255},     -- 浅蓝色（玩家）
    enemyTile = {200, 60, 60, 255},        -- 红色（敌方）
    waterTile = {230, 240, 250, 255},       -- 白色/冰面
    neutralTile = {180, 215, 235, 255},     -- 淡蓝（中立）

    -- 边框
    tileBorder = {255, 255, 255, 80},       -- 格子边框

    -- 节点颜色
    nodeUnowned = {60, 60, 80, 200},        -- 未拥有节点
    nodePlayer = {40, 140, 200, 255},       -- 玩家节点
    nodeEnemy = {200, 50, 50, 255},         -- 敌方节点

    -- 单位颜色
    unitPlayer = {50, 130, 220, 255},       -- 玩家单位（蓝色）
    unitEnemy = {220, 60, 60, 255},         -- 敌方单位（红色）

    -- HP 条
    hpGreen = {46, 204, 113, 255},
    hpRed = {231, 76, 60, 255},
    hpBg = {0, 0, 0, 160},

    -- 文字
    textWhite = {255, 255, 255, 255},
    textGold = {255, 215, 0, 255},

    -- 背景
    background = {20, 25, 40, 255},
}

-- 相机偏移（用于地图居中和滚动）
Renderer.cameraX = 0
Renderer.cameraY = 0
Renderer.scale = 1.0
-- 地图像素包围盒（拖动边界限制）
Renderer.mapMinX = 0
Renderer.mapMaxX = 0
Renderer.mapMinY = 0
Renderer.mapMaxY = 0

--- 计算整张地图的像素包围盒
--- @param state table GameState
function Renderer.ComputeBounds(state)
    local minX, maxX = math.huge, -math.huge
    local minY, maxY = math.huge, -math.huge
    local margin = HexGrid.HEX_SIZE * 1.2
    for key, tile in pairs(state.map.tiles) do
        local px, py = HexGrid.AxialToPixel(tile.q, tile.r)
        if px < minX then minX = px end
        if px > maxX then maxX = px end
        if py < minY then minY = py end
        if py > maxY then maxY = py end
    end
    Renderer.mapMinX = minX - margin
    Renderer.mapMaxX = maxX + margin
    Renderer.mapMinY = minY - margin
    Renderer.mapMaxY = maxY + margin
end

--- 初始化渲染器
--- @param screenW number 屏幕宽
--- @param screenH number 屏幕高
--- @param state table|nil GameState（用于计算地图边界和初始镜头）
function Renderer.Init(screenW, screenH, state)
    if state then Renderer.ComputeBounds(state) end
    -- 初始镜头对准玩家基地（下方），与参考图一致：玩家在屏幕中下部
    local baseQ, baseR = 0, 6
    if state and state.map then
        baseQ, baseR = state.map.playerBase[1], state.map.playerBase[2]
    end
    local centerPx, centerPy = HexGrid.AxialToPixel(baseQ, baseR)
    Renderer.cameraX = screenW / 2 - centerPx
    Renderer.cameraY = screenH * 0.62 - centerPy
    Renderer.ClampCamera(screenW, screenH)
end

--- 设置摄像头并做边界限制
function Renderer.SetCamera(x, y, screenW, screenH)
    Renderer.cameraX = x
    Renderer.cameraY = y
    Renderer.ClampCamera(screenW, screenH)
end

--- 限制摄像头，使地图始终覆盖屏幕（地图比屏幕大时）
function Renderer.ClampCamera(screenW, screenH)
    local mapW = Renderer.mapMaxX - Renderer.mapMinX
    local mapH = Renderer.mapMaxY - Renderer.mapMinY
    if mapW <= screenW then
        Renderer.cameraX = screenW / 2 - (Renderer.mapMinX + mapW / 2)
    else
        local minCamX = screenW - Renderer.mapMaxX
        local maxCamX = -Renderer.mapMinX
        if Renderer.cameraX < minCamX then Renderer.cameraX = minCamX end
        if Renderer.cameraX > maxCamX then Renderer.cameraX = maxCamX end
    end
    if mapH <= screenH then
        Renderer.cameraY = screenH / 2 - (Renderer.mapMinY + mapH / 2)
    else
        local minCamY = screenH - Renderer.mapMaxY
        local maxCamY = -Renderer.mapMinY
        if Renderer.cameraY < minCamY then Renderer.cameraY = minCamY end
        if Renderer.cameraY > maxCamY then Renderer.cameraY = maxCamY end
    end
end

--- 渲染整个游戏画面
--- @param ctx userdata NanoVG 上下文
--- @param state table GameState
--- @param screenW number
--- @param screenH number
function Renderer.Draw(ctx, state, screenW, screenH)
    -- 清除背景
    Renderer.DrawBackground(ctx, screenW, screenH)

    -- 应用相机偏移
    nvgSave(ctx)
    nvgTranslate(ctx, Renderer.cameraX, Renderer.cameraY)

    -- 绘制地图格子
    Renderer.DrawTiles(ctx, state)

    -- 绘制节点
    Renderer.DrawNodes(ctx, state)

    -- 绘制单位
    Renderer.DrawUnits(ctx, state)

    nvgRestore(ctx)
end

--- 绘制背景
function Renderer.DrawBackground(ctx, w, h)
    nvgBeginPath(ctx)
    nvgRect(ctx, 0, 0, w, h)
    local c = Renderer.COLORS.background
    nvgFillColor(ctx, nvgRGBA(c[1], c[2], c[3], c[4]))
    nvgFill(ctx)
end

--- 绘制所有地图格子
function Renderer.DrawTiles(ctx, state)
    local size = HexGrid.HEX_SIZE

    for key, tile in pairs(state.map.tiles) do
        local px, py = HexGrid.AxialToPixel(tile.q, tile.r)
        local color

        if tile.terrain == MapData.TERRAIN.PLAYER then
            color = Renderer.COLORS.playerTile
        elseif tile.terrain == MapData.TERRAIN.ENEMY then
            color = Renderer.COLORS.enemyTile
        elseif tile.terrain == MapData.TERRAIN.WATER then
            color = Renderer.COLORS.waterTile
        else
            color = Renderer.COLORS.neutralTile
        end

        -- 绘制六边形填充
        Renderer.DrawHexagon(ctx, px, py, size - 1, color)

        -- 绘制边框
        Renderer.DrawHexagonStroke(ctx, px, py, size - 1, Renderer.COLORS.tileBorder, 1.0)
    end
end

--- 绘制所有节点
function Renderer.DrawNodes(ctx, state)
    for key, node in pairs(state.map.nodes) do
        local px, py = HexGrid.AxialToPixel(node.q, node.r)
        Renderer.DrawNode(ctx, px, py, node, state)
    end
end

--- 绘制单个节点
function Renderer.DrawNode(ctx, px, py, node, state)
    if node.nodeType == MapData.NODE_TYPE.BASE then
        -- 基地（大圆 + 标识）
        Renderer.DrawBase(ctx, px, py, node)
    elseif node.nodeState == MapData.NODE_STATE.HIDDEN then
        -- 隐藏节点：不显示任何内容（只有底层地砖可见）
        return
    elseif node.nodeState == MapData.NODE_STATE.AVAILABLE then
        -- 可购买节点：显示价格和类型图标
        Renderer.DrawUnownedNode(ctx, px, py, node)
    elseif node.nodeState == MapData.NODE_STATE.OWNED then
        -- 已购买节点：显示建筑 + 血条 + 进度环
        Renderer.DrawOwnedNode(ctx, px, py, node)
    end
end

--- 绘制基地
function Renderer.DrawBase(ctx, px, py, node)
    local radius = HexGrid.HEX_SIZE * 0.8
    local color
    if node.owner == "player" then
        color = {50, 150, 220, 255}
    else
        color = {220, 60, 50, 255}
    end

    -- 基地圆形
    nvgBeginPath(ctx)
    nvgCircle(ctx, px, py, radius)
    nvgFillColor(ctx, nvgRGBA(color[1], color[2], color[3], color[4]))
    nvgFill(ctx)
    nvgStrokeWidth(ctx, 3)
    nvgStrokeColor(ctx, nvgRGBA(255, 255, 255, 200))
    nvgStroke(ctx)

    -- 基地血条
    if node.maxHp and node.maxHp > 0 then
        local ratio = node.hp / node.maxHp
        local barW = radius * 2
        local barH = 5
        local barX = px - barW / 2
        local barY = py + radius + 4

        -- 背景
        nvgBeginPath(ctx)
        nvgRoundedRect(ctx, barX, barY, barW, barH, 2)
        nvgFillColor(ctx, nvgRGBA(0, 0, 0, 160))
        nvgFill(ctx)

        -- 填充
        local hpColor = (node.owner == "player") and Renderer.COLORS.hpGreen or Renderer.COLORS.hpRed
        nvgBeginPath(ctx)
        nvgRoundedRect(ctx, barX, barY, barW * ratio, barH, 2)
        nvgFillColor(ctx, nvgRGBA(hpColor[1], hpColor[2], hpColor[3], hpColor[4]))
        nvgFill(ctx)
    end

    -- 基地图标
    nvgFontFace(ctx, "sans")
    nvgFontSize(ctx, 16)
    nvgTextAlign(ctx, NVG_ALIGN_CENTER + NVG_ALIGN_MIDDLE)
    nvgFillColor(ctx, nvgRGBA(255, 255, 255, 255))
    nvgText(ctx, px, py, "🏰", nil)
end

--- 绘制未拥有节点（紧凑布局：icon + 价格都在六边形内）
function Renderer.DrawUnownedNode(ctx, px, py, node)
    local iconRadius = 12  -- 小圆，留空间给价格
    local iconY = py - 5   -- icon 圆心略偏上



    -- 类型图标（居中在小圆内）
    nvgFontFace(ctx, "sans")
    nvgFontSize(ctx, 13)
    nvgTextAlign(ctx, NVG_ALIGN_CENTER + NVG_ALIGN_MIDDLE)
    nvgFillColor(ctx, nvgRGBA(255, 255, 255, 230))

    local icon = "?"
    if node.nodeType == MapData.NODE_TYPE.BARRACKS then
        icon = "👻"
    elseif node.nodeType == MapData.NODE_TYPE.DEFENSE then
        icon = "🛡️"
    elseif node.nodeType == MapData.NODE_TYPE.MINE then
        icon = "⛏️"
    elseif node.nodeType == MapData.NODE_TYPE.RANDOM then
        icon = "?"
    end
    nvgText(ctx, px, iconY, icon, nil)

    -- 价格标签（紧贴圆下方，在六边形内）
    local priceY = iconY + iconRadius + 8
    nvgFontSize(ctx, 10)
    nvgTextAlign(ctx, NVG_ALIGN_CENTER + NVG_ALIGN_MIDDLE)
    nvgFillColor(ctx, nvgRGBA(255, 215, 0, 255))
    nvgText(ctx, px, priceY, "🪙" .. tostring(node.cost), nil)
end

--- 绘制已拥有节点
function Renderer.DrawOwnedNode(ctx, px, py, node)
    local radius = HexGrid.HEX_SIZE * 0.55
    local color
    if node.owner == "player" then
        color = Renderer.COLORS.nodePlayer
    else
        color = Renderer.COLORS.nodeEnemy
    end

    -- 建筑背景
    nvgBeginPath(ctx)
    nvgCircle(ctx, px, py, radius)
    nvgFillColor(ctx, nvgRGBA(color[1], color[2], color[3], color[4]))
    nvgFill(ctx)
    nvgStrokeWidth(ctx, 2)
    nvgStrokeColor(ctx, nvgRGBA(255, 255, 255, 180))
    nvgStroke(ctx)

    -- 建筑图标
    nvgFontFace(ctx, "sans")
    nvgFontSize(ctx, 13)
    nvgTextAlign(ctx, NVG_ALIGN_CENTER + NVG_ALIGN_MIDDLE)
    nvgFillColor(ctx, nvgRGBA(255, 255, 255, 255))

    local icon = "🏠"
    if node.nodeType == MapData.NODE_TYPE.BARRACKS then
        icon = "⚔️"
    elseif node.nodeType == MapData.NODE_TYPE.DEFENSE then
        icon = "🛡️"
    elseif node.nodeType == MapData.NODE_TYPE.MINE then
        icon = "⛏️"
    end
    nvgText(ctx, px, py, icon, nil)

    -- 兵营生产进度环
    if node.nodeType == MapData.NODE_TYPE.BARRACKS and node.spawnInterval then
        local progress = node.spawnTimer / node.spawnInterval
        Renderer.DrawProgressRing(ctx, px, py, radius + 4, progress, {46, 204, 113, 200})
    end

    -- 血条
    if node.maxHp and node.maxHp > 0 and node.hp < node.maxHp then
        local ratio = node.hp / node.maxHp
        local barW = radius * 2
        local barH = 4
        local barX = px - barW / 2
        local barY = py - radius - 8

        nvgBeginPath(ctx)
        nvgRoundedRect(ctx, barX, barY, barW, barH, 2)
        nvgFillColor(ctx, nvgRGBA(0, 0, 0, 160))
        nvgFill(ctx)

        local hpColor = (node.owner == "player") and Renderer.COLORS.hpGreen or Renderer.COLORS.hpRed
        nvgBeginPath(ctx)
        nvgRoundedRect(ctx, barX, barY, barW * ratio, barH, 2)
        nvgFillColor(ctx, nvgRGBA(hpColor[1], hpColor[2], hpColor[3], hpColor[4]))
        nvgFill(ctx)
    end
end

--- 绘制进度环
function Renderer.DrawProgressRing(ctx, cx, cy, radius, progress, color)
    if progress <= 0 then return end

    local startAngle = -math.pi / 2
    local endAngle = startAngle + math.pi * 2 * progress

    nvgBeginPath(ctx)
    nvgArc(ctx, cx, cy, radius, startAngle, endAngle, NVG_CW)
    nvgStrokeWidth(ctx, 2.5)
    nvgStrokeColor(ctx, nvgRGBA(color[1], color[2], color[3], color[4]))
    nvgStroke(ctx)
end

--- 绘制所有单位
function Renderer.DrawUnits(ctx, state)
    for _, unit in ipairs(state.units) do
        if unit.hp > 0 then
            Renderer.DrawUnit(ctx, unit)
        end
    end
end

--- 绘制单个单位
function Renderer.DrawUnit(ctx, unit)
    local radius = 6
    local color
    if unit.owner == "player" then
        color = Renderer.COLORS.unitPlayer
    else
        color = Renderer.COLORS.unitEnemy
    end

    -- 单位圆点
    nvgBeginPath(ctx)
    nvgCircle(ctx, unit.px, unit.py, radius)
    nvgFillColor(ctx, nvgRGBA(color[1], color[2], color[3], color[4]))
    nvgFill(ctx)
    nvgStrokeWidth(ctx, 1.5)
    nvgStrokeColor(ctx, nvgRGBA(255, 255, 255, 180))
    nvgStroke(ctx)

    -- 血条（只在血量不满时显示）
    if unit.hp < unit.maxHp then
        local ratio = unit.hp / unit.maxHp
        local barW = 14
        local barH = 3
        local barX = unit.px - barW / 2
        local barY = unit.py - radius - 4

        nvgBeginPath(ctx)
        nvgRoundedRect(ctx, barX, barY, barW, barH, 1)
        nvgFillColor(ctx, nvgRGBA(0, 0, 0, 160))
        nvgFill(ctx)

        local hpColor = (unit.owner == "player") and Renderer.COLORS.hpGreen or Renderer.COLORS.hpRed
        nvgBeginPath(ctx)
        nvgRoundedRect(ctx, barX, barY, barW * ratio, barH, 1)
        nvgFillColor(ctx, nvgRGBA(hpColor[1], hpColor[2], hpColor[3], hpColor[4]))
        nvgFill(ctx)
    end
end

--- 绘制六边形（填充，带透视压缩）
function Renderer.DrawHexagon(ctx, cx, cy, size, color)
    local yScale = HexGrid.PERSPECTIVE_Y
    nvgBeginPath(ctx)
    for i = 0, 5 do
        local angle = math.pi / 3 * i
        local px = cx + size * math.cos(angle)
        local py = cy + size * math.sin(angle) * yScale
        if i == 0 then
            nvgMoveTo(ctx, px, py)
        else
            nvgLineTo(ctx, px, py)
        end
    end
    nvgClosePath(ctx)
    nvgFillColor(ctx, nvgRGBA(color[1], color[2], color[3], color[4]))
    nvgFill(ctx)
end

--- 绘制六边形（描边，带透视压缩）
function Renderer.DrawHexagonStroke(ctx, cx, cy, size, color, width)
    local yScale = HexGrid.PERSPECTIVE_Y
    nvgBeginPath(ctx)
    for i = 0, 5 do
        local angle = math.pi / 3 * i
        local px = cx + size * math.cos(angle)
        local py = cy + size * math.sin(angle) * yScale
        if i == 0 then
            nvgMoveTo(ctx, px, py)
        else
            nvgLineTo(ctx, px, py)
        end
    end
    nvgClosePath(ctx)
    nvgStrokeWidth(ctx, width)
    nvgStrokeColor(ctx, nvgRGBA(color[1], color[2], color[3], color[4]))
    nvgStroke(ctx)
end

--- 屏幕坐标转地图坐标（用于点击检测）
--- @param screenX number
--- @param screenY number
--- @return number q, number r
function Renderer.ScreenToAxial(screenX, screenY)
    local mapX = screenX - Renderer.cameraX
    local mapY = screenY - Renderer.cameraY
    return HexGrid.PixelToAxial(mapX, mapY)
end

return Renderer
