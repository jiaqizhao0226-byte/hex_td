-- ============================================================================
-- Hex Clash (蜂巢对推塔防) - 主入口
-- 竖屏六边形对推塔防原型
-- ============================================================================

require "LuaScripts/Utilities/Sample"

local UI = require("urhox-libs/UI")
local HexGrid = require("HexGrid")
local MapData = require("MapData")
local GameState = require("GameState")
local Renderer = require("Renderer")
local Units = require("Units")
local AI = require("AI")
local Pathfinding = require("Pathfinding")

-- ============================================================================
-- 全局变量
-- ============================================================================
local nvgCtx = nil        -- NanoVG 上下文（游戏地图层）
local fontId = -1
local gameState = nil     -- 游戏状态
local screenW = 0
local screenH = 0
local dpr = 1.0

-- ============================================================================
-- 生命周期
-- ============================================================================

function Start()
    SampleStart()

    -- 获取屏幕信息
    screenW = graphics:GetWidth()
    screenH = graphics:GetHeight()
    dpr = graphics:GetDPR()

    print("=== Hex Clash ===")
    print("Screen: " .. screenW .. "x" .. screenH .. " DPR: " .. dpr)

    -- 初始化六边形网格（根据屏幕大小调整格子尺寸）
    local logicalW = screenW / dpr
    local hexSize = math.floor(logicalW / 14)  -- 约 7 列 hex，每个 ~2*size 宽
    HexGrid.Init(hexSize)
    print("Hex size: " .. hexSize)

    -- 初始化 NanoVG 上下文（游戏地图层）
    nvgCtx = nvgCreate(1)
    if not nvgCtx then
        print("ERROR: Failed to create NanoVG context")
        return
    end

    fontId = nvgCreateFont(nvgCtx, "sans", "Fonts/MiSans-Regular.ttf")
    if fontId == -1 then
        print("ERROR: Failed to load font")
    end

    -- 初始化游戏状态
    gameState = GameState.New()

    -- 初始化渲染器
    Renderer.Init(screenW / dpr, screenH / dpr)

    -- 初始化 UI 系统（HUD 层）
    InitHUD()

    -- 订阅事件
    SubscribeToEvent(nvgCtx, "NanoVGRender", "HandleNanoVGRender")
    SubscribeToEvent("Update", "HandleUpdate")
    SubscribeToEvent("MouseButtonDown", "HandleMouseDown")
    SubscribeToEvent("TouchBegin", "HandleTouchBegin")

    SampleInitMouseMode(MM_FREE)
    print("=== Game Initialized ===")
end

function Stop()
    UI.Shutdown()
    if nvgCtx then
        nvgDelete(nvgCtx)
        nvgCtx = nil
    end
end

-- ============================================================================
-- HUD 初始化（UI 组件层）
-- ============================================================================

function InitHUD()
    UI.Init({
        fonts = {
            { family = "sans", weights = { normal = "Fonts/MiSans-Regular.ttf" } }
        },
        scale = UI.Scale.DEFAULT,
    })

    local root = UI.Panel {
        id = "hudRoot",
        width = "100%",
        height = "100%",
        pointerEvents = "box-none",
        children = {
            -- 顶部信息栏
            CreateTopHUD(),
            -- 底部操作栏
            CreateBottomHUD(),
            -- 游戏结束面板（默认隐藏）
            CreateGameOverPanel(),
        }
    }

    UI.SetRoot(root)
end

function CreateTopHUD()
    return UI.Panel {
        id = "topHUD",
        width = "100%",
        flexDirection = "row",
        justifyContent = "space-between",
        alignItems = "flex-start",
        padding = 8,
        paddingTop = 12,
        pointerEvents = "none",
        children = {
            -- 玩家信息（左）
            UI.Panel {
                backgroundColor = {0, 0, 0, 150},
                borderRadius = 8,
                padding = 6,
                borderLeftWidth = 3,
                borderColor = {74, 144, 226, 255},
                children = {
                    UI.Label { id = "playerName", text = "Player", fontSize = 11, fontColor = {255, 255, 255, 255} },
                    UI.Label { id = "playerGold", text = "🪙 64", fontSize = 11, fontColor = {255, 215, 0, 255} },
                    UI.Label { id = "playerPop", text = "👥 0/100", fontSize = 10, fontColor = {200, 200, 200, 255} },
                }
            },
            -- 倒计时（中）
            UI.Panel {
                backgroundColor = {0, 0, 0, 180},
                borderRadius = 8,
                paddingLeft = 12,
                paddingRight = 12,
                paddingTop = 4,
                paddingBottom = 4,
                children = {
                    UI.Label { id = "timer", text = "3:20", fontSize = 18, fontColor = {255, 255, 255, 255} },
                }
            },
            -- 敌方信息（右）
            UI.Panel {
                backgroundColor = {0, 0, 0, 150},
                borderRadius = 8,
                padding = 6,
                borderRightWidth = 3,
                borderColor = {231, 76, 60, 255},
                alignItems = "flex-end",
                children = {
                    UI.Label { id = "enemyName", text = "AI Enemy", fontSize = 11, fontColor = {255, 255, 255, 255} },
                    UI.Label { id = "enemyGold", text = "🪙 64", fontSize = 11, fontColor = {255, 215, 0, 255} },
                    UI.Label { id = "enemyPop", text = "👥 0/100", fontSize = 10, fontColor = {200, 200, 200, 255} },
                }
            },
        }
    }
end

function CreateBottomHUD()
    return UI.Panel {
        id = "bottomHUD",
        position = "absolute",
        bottom = 12,
        left = 12,
        right = 12,
        flexDirection = "row",
        justifyContent = "space-between",
        alignItems = "flex-end",
        pointerEvents = "none",
        children = {
            -- 金币显示（左下）
            UI.Panel {
                backgroundColor = {0, 0, 0, 180},
                borderRadius = 16,
                paddingLeft = 12,
                paddingRight = 12,
                paddingTop = 6,
                paddingBottom = 6,
                flexDirection = "row",
                alignItems = "center",
                gap = 4,
                children = {
                    UI.Label { text = "🪙", fontSize = 16 },
                    UI.Label { id = "goldDisplay", text = "64", fontSize = 18, fontColor = {255, 215, 0, 255} },
                }
            },
            -- 右下占位（以后放技能按钮）
            UI.Panel {
                width = 50,
                height = 50,
                borderRadius = 25,
                backgroundColor = {0, 0, 0, 100},
                justifyContent = "center",
                alignItems = "center",
                children = {
                    UI.Label { text = "💬", fontSize = 20 },
                }
            },
        }
    }
end

function CreateGameOverPanel()
    return UI.Panel {
        id = "gameOverPanel",
        visible = false,
        position = "absolute",
        top = 0, left = 0, right = 0, bottom = 0,
        justifyContent = "center",
        alignItems = "center",
        backgroundColor = {0, 0, 0, 160},
        pointerEvents = "auto",
        children = {
            UI.Panel {
                backgroundColor = {30, 35, 50, 240},
                borderRadius = 16,
                padding = 32,
                alignItems = "center",
                gap = 12,
                children = {
                    UI.Label { id = "gameOverTitle", text = "VICTORY!", fontSize = 28, fontColor = {255, 215, 0, 255} },
                    UI.Label { id = "gameOverSub", text = "Enemy base destroyed", fontSize = 14, fontColor = {200, 200, 200, 255} },
                    UI.Button {
                        text = "Play Again",
                        variant = "primary",
                        marginTop = 12,
                        onClick = function(self)
                            RestartGame()
                        end
                    },
                }
            }
        }
    }
end

-- ============================================================================
-- 游戏逻辑更新
-- ============================================================================

---@param eventType string
---@param eventData UpdateEventData
function HandleUpdate(eventType, eventData)
    if not gameState then return end
    local dt = eventData["TimeStep"]:GetFloat()

    if gameState.gameOver then return end

    -- 更新金币
    GameState.UpdateGold(gameState, dt)

    -- 更新计时器
    GameState.UpdateTimer(gameState, dt)

    -- 更新兵营生产
    Units.UpdateBarracks(gameState, dt)

    -- 更新单位
    Units.UpdateUnits(gameState, dt)

    -- 更新防御塔
    Units.UpdateTowers(gameState, dt)

    -- 移除死亡单位
    GameState.RemoveDeadUnits(gameState)

    -- AI 更新
    AI.Update(gameState, dt)

    -- 检查胜负
    GameState.CheckWinCondition(gameState)

    -- 更新 HUD
    UpdateHUD()

    -- 检查游戏结束
    if gameState.gameOver then
        ShowGameOver()
    end
end

--- 更新 HUD 数据
function UpdateHUD()
    local root = UI.GetRoot()
    if not root then return end

    -- 倒计时
    local timerLabel = root:FindById("timer")
    if timerLabel then
        local minutes = math.floor(gameState.timer / 60)
        local seconds = math.floor(gameState.timer % 60)
        timerLabel:SetText(string.format("%d:%02d", minutes, seconds))
    end

    -- 玩家金币
    local goldDisplay = root:FindById("goldDisplay")
    if goldDisplay then
        goldDisplay:SetText(tostring(gameState.player.gold))
    end

    local playerGold = root:FindById("playerGold")
    if playerGold then
        playerGold:SetText("🪙 " .. tostring(gameState.player.gold))
    end

    local playerPop = root:FindById("playerPop")
    if playerPop then
        playerPop:SetText("👥 " .. gameState.player.population .. "/" .. gameState.player.maxPopulation)
    end

    -- 敌方
    local enemyGold = root:FindById("enemyGold")
    if enemyGold then
        enemyGold:SetText("🪙 " .. tostring(gameState.enemy.gold))
    end

    local enemyPop = root:FindById("enemyPop")
    if enemyPop then
        enemyPop:SetText("👥 " .. gameState.enemy.population .. "/" .. gameState.enemy.maxPopulation)
    end
end

--- 显示游戏结束面板
function ShowGameOver()
    local root = UI.GetRoot()
    if not root then return end

    local panel = root:FindById("gameOverPanel")
    if panel then
        panel:SetVisible(true)
    end

    local title = root:FindById("gameOverTitle")
    local sub = root:FindById("gameOverSub")

    if gameState.winner == "player" then
        if title then title:SetText("VICTORY!") end
        if sub then sub:SetText("Enemy base destroyed!") end
    elseif gameState.winner == "enemy" then
        if title then title:SetText("DEFEAT") end
        if sub then sub:SetText("Your base was destroyed...") end
    else
        if title then title:SetText("DRAW") end
        if sub then sub:SetText("Time's up!") end
    end
end

--- 重新开始游戏
function RestartGame()
    gameState = GameState.New()
    Renderer.Init(screenW / dpr, screenH / dpr)
    AI.thinkTimer = 2.0

    local root = UI.GetRoot()
    if root then
        local panel = root:FindById("gameOverPanel")
        if panel then panel:SetVisible(false) end
    end
end

-- ============================================================================
-- NanoVG 渲染（游戏地图层）
-- ============================================================================

function HandleNanoVGRender(eventType, eventData)
    if not nvgCtx or not gameState then return end

    local w = screenW / dpr
    local h = screenH / dpr

    nvgBeginFrame(nvgCtx, screenW, screenH, dpr)

    -- 绘制游戏地图
    Renderer.Draw(nvgCtx, gameState, w, h)

    nvgEndFrame(nvgCtx)
end

-- ============================================================================
-- 输入处理
-- ============================================================================

---@param eventType string
---@param eventData MouseButtonDownEventData
function HandleMouseDown(eventType, eventData)
    if not gameState or gameState.gameOver then return end

    local button = eventData["Button"]:GetInt()
    if button ~= MOUSEB_LEFT then return end

    local mx = eventData["X"]:GetInt()
    local my = eventData["Y"]:GetInt()

    -- 转换为逻辑坐标
    local logicalX = mx / dpr
    local logicalY = my / dpr

    HandleGameClick(logicalX, logicalY)
end

---@param eventType string
---@param eventData TouchBeginEventData
function HandleTouchBegin(eventType, eventData)
    if not gameState or gameState.gameOver then return end

    local tx = eventData["X"]:GetInt()
    local ty = eventData["Y"]:GetInt()

    local logicalX = tx / dpr
    local logicalY = ty / dpr

    HandleGameClick(logicalX, logicalY)
end

--- 处理游戏点击（购买节点）
function HandleGameClick(logicalX, logicalY)
    -- 屏幕坐标转 axial 坐标
    local q, r = Renderer.ScreenToAxial(logicalX, logicalY)
    local key = HexGrid.Key(q, r)

    -- 检查是否点击了可购买节点
    local node = gameState.map.nodes[key]
    if node and node.owner == MapData.OWNER.NONE and node.cost then
        local success = GameState.TryPurchaseNode(gameState, key, "player")
        if success then
            print("Purchased node at " .. key .. " for " .. (node.cost or 0) .. " gold")
        else
            print("Cannot afford node at " .. key)
        end
    end
end
