-- ============================================================================
-- HexGrid.lua - 六边形坐标系与工具函数
-- 使用 Axial 坐标系 (q, r)，平顶型 (Flat-Top) 六边形
-- ============================================================================

local HexGrid = {}

-- 六边形尺寸（像素）
HexGrid.HEX_SIZE = 36  -- 外接圆半径（拉近镜头）
HexGrid.HEX_WIDTH = 0  -- 计算后赋值
HexGrid.HEX_HEIGHT = 0

-- 透视压缩因子（模拟轻微斜视角，约20-25度俯角）
HexGrid.PERSPECTIVE_Y = 0.82

-- 方向常量（平顶六边形的6个邻居偏移）
-- 平顶 flat-top: 偶数行/奇数行 offset 不同
-- 我们使用 axial 坐标，邻居是固定的
HexGrid.DIRECTIONS = {
    { 1,  0},  -- 右
    { 1, -1},  -- 右上
    { 0, -1},  -- 左上
    {-1,  0},  -- 左
    {-1,  1},  -- 左下
    { 0,  1},  -- 右下
}

--- 初始化尺寸参数
function HexGrid.Init(hexSize)
    HexGrid.HEX_SIZE = hexSize or 28
    -- 平顶六边形：宽 = 2*size, 高 = sqrt(3)*size
    HexGrid.HEX_WIDTH = HexGrid.HEX_SIZE * 2
    HexGrid.HEX_HEIGHT = HexGrid.HEX_SIZE * math.sqrt(3)
end

--- Axial 坐标转像素坐标（平顶 flat-top，带透视压缩）
--- @param q number
--- @param r number
--- @return number px, number py
function HexGrid.AxialToPixel(q, r)
    local size = HexGrid.HEX_SIZE
    local px = size * (3.0 / 2.0 * q)
    local py = size * (math.sqrt(3) / 2.0 * q + math.sqrt(3) * r)
    -- 应用纵向透视压缩
    py = py * HexGrid.PERSPECTIVE_Y
    return px, py
end

--- 像素坐标转 Axial 坐标（用于点击检测，反推透视压缩）
--- @param px number
--- @param py number
--- @return number q, number r
function HexGrid.PixelToAxial(px, py)
    local size = HexGrid.HEX_SIZE
    -- 先反推纵向压缩
    local realPy = py / HexGrid.PERSPECTIVE_Y
    local q = (2.0 / 3.0 * px) / size
    local r = (-1.0 / 3.0 * px + math.sqrt(3) / 3.0 * realPy) / size
    -- 四舍五入到最近的六边形
    return HexGrid.AxialRound(q, r)
end

--- Axial 坐标四舍五入
--- @param q number
--- @param r number
--- @return number q, number r
function HexGrid.AxialRound(q, r)
    local s = -q - r
    local rq = math.floor(q + 0.5)
    local rr = math.floor(r + 0.5)
    local rs = math.floor(s + 0.5)

    local q_diff = math.abs(rq - q)
    local r_diff = math.abs(rr - r)
    local s_diff = math.abs(rs - s)

    if q_diff > r_diff and q_diff > s_diff then
        rq = -rr - rs
    elseif r_diff > s_diff then
        rr = -rq - rs
    end

    return rq, rr
end

--- 获取邻居坐标列表
--- @param q number
--- @param r number
--- @return table 邻居坐标数组 {{q,r}, ...}
function HexGrid.GetNeighbors(q, r)
    local neighbors = {}
    for i = 1, 6 do
        local d = HexGrid.DIRECTIONS[i]
        neighbors[i] = {q + d[1], r + d[2]}
    end
    return neighbors
end

--- 计算两个六边形之间的距离（格数）
--- @param q1 number
--- @param r1 number
--- @param q2 number
--- @param r2 number
--- @return number
function HexGrid.Distance(q1, r1, q2, r2)
    local dq = math.abs(q1 - q2)
    local dr = math.abs(r1 - r2)
    local ds = math.abs((-q1-r1) - (-q2-r2))
    return math.max(dq, dr, ds)
end

--- 生成坐标的唯一键（用于 table 索引）
--- @param q number
--- @param r number
--- @return string
function HexGrid.Key(q, r)
    return q .. "," .. r
end

--- 从键解析坐标
--- @param key string
--- @return number q, number r
function HexGrid.FromKey(key)
    local q, r = key:match("([^,]+),([^,]+)")
    return tonumber(q), tonumber(r)
end

--- 获取平顶六边形的6个顶点坐标（相对于中心，带透视压缩）
--- @param cx number 中心x
--- @param cy number 中心y
--- @param size number 半径
--- @return table 顶点数组 {{x,y}, ...}
function HexGrid.GetHexCorners(cx, cy, size)
    local corners = {}
    local yScale = HexGrid.PERSPECTIVE_Y
    for i = 0, 5 do
        -- 平顶: 起始角度为 0°（即第一个顶点在右边）
        local angle = math.pi / 3 * i
        corners[i + 1] = {
            cx + size * math.cos(angle),
            cy + size * math.sin(angle) * yScale
        }
    end
    return corners
end

-- 初始化默认尺寸
HexGrid.Init()

return HexGrid
