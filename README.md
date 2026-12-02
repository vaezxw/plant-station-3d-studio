# Plant Station 3D Studio — 智孪 3D 工业数字孪生低代码平台（前端工程）

面向 **燃气表智能制造、燃气输配调压、报警监控、水务换热与综合能源站** 的 3D 工艺数字孪生低代码搭建与大屏监视平台。

本仓库为前端工程 **`plant-station-3d-studio`**，支持与同级后端工程 `plant-station-3d-server` 联调（`remote-api` 模式），也支持无后端状态下切换为本地模拟持久化（`local-mock` 模式）独立演示与离线建模调试。

---

## 一、核心功能体系

### 1. 企业级控制台与 RBAC 权限体系
- **11 个控制台功能模块**（由 23 项权限码控制菜单、路由与操作按钮）：
  - **工作台**：首页总览（`/console/home`）
  - **项目与发布**：厂站项目管理（`/console/projects`）、已发布大屏中心（`/console/releases`）
  - **资产与组件**：行业模板库（`/console/templates`）、3D 模型资产库（`/console/assets-3d`）、大屏卡片模板库（`/console/card-templates`）
  - **数据集成**：数据源管理（`/console/datasources`）、SCADA 联调中心（`/console/integration`）
  - **系统与权限**：用户管理、角色与权限矩阵、系统设置（`/console/system/*`）

### 2. 四态一体化工作台（`/editor/:projectId?`）
- **模板中心 (`templates`)**：内置 4 套工艺示范工程——「燃气表智能制造与标定车间」「燃气输配调压与报警监控站」「重工业换热输送与综合能源站」「空白 3D 工艺画布」，支持 IndexedDB 草稿恢复、服务端工程库同步以及 `.json` 导入导出。
- **3D 搭建 (`studio`)**：左资产库/大纲、中 3D 交互画布、右上下文属性检查器三栏协同：
  - **鼠标直拖与智能磁吸**：默认选择工具下按住设备即可在地面水平拖动，靠近其他设备轴线自动触发对齐引导线并吸附。
  - **离屏 3D 缩略图 & 悬停自转**：37 项资产由离屏 WebGL 自动渲染缩略图，悬停即可自转预览。
  - **专业变换与整站导出**：支持 `TransformControls`（`Q/W/E/R/P/F`）、`±90°` 旋转、50 步 `Ctrl+Z / Ctrl+Y` 撤销重做、`Ctrl+D` 复制、画布锁定、自定义 `.glb` 导入以及整站二进制 `.glb` 导出。
- **大屏编排 (`dashboard`)**：基于 **24 列自由栅格**（`react-grid-layout`，兼容旧版 12 列自动升级）拖拽编排卡片；网格空白区鼠标透传直达底层 3D 场景；卡片内部支持 12 列布局与 **9 类原子组件**（文本、图标、KPI、进度条、状态灯、折线图、柱状图、仪表盘、分割线），支持测点/设备槽位动态绑定、阈值闪烁告警及 6 类 3D 联动动作；支持视角书签录制。
- **全屏演示 (`present`)**：隐藏所有编辑边框与控制条，按 `Esc` 一键返回。

### 3. 独立运行态与 SCADA `iframe` 嵌入（`#/preview/:sceneId`）
- 免登录公开访问路由（支持 `token` 校验、兼容 `?mode=preview&sceneId=...`），使用只读运行态加载不覆盖工作台草稿。
- 嵌入外部 SCADA 系统时（`?embed=scada&dataMode=bridge`），自动启用 `PLANT_3D_BRIDGE v1.0` 双向 `postMessage` 通信协议接收实时遥测、告警与设备聚焦指令，并回传设备点击事件。

### 4. 重工业 SCADA 3D 资产与可配置扩展组件
- **37 项工业资产目录**：覆盖 7 大工艺分类，其中 35 类工业设备/阀组/产线工位由离线脚本预编译为轻量 `.glb`，另有动态纹理驱动的立式双面 **`3D 工艺标牌 (TEXT)`** 与支持运转/爆炸/剖切/部件拾取的 **`涡喷透平总成 (TURBOJET)`**；支持从后端 `/api/assets/catalog` 动态水合资产目录。
- **可配置厂房地坪 (`GroundConfig` & `FLOOR_SLAB`)**：5 种材质质感（做旧工业混凝土、深蓝灰环氧地坪、冷峻深板岩、防滑花纹钢板、仅网格地面）、矩形/圆形边界、尺寸与粗糙度/金属度调节；工程网格独立铺设互不遮挡。
- **可配置管道流动 (`PipeFlowConfig`)**：支持 `uv-chevron`（外挂箭头光带）、`glass-stream`（透明硼硅视镜内流）、`3d-arrow`（3D 立体箭标）及关闭态，支持正反转、弧长自适应定速及 SCADA 测点流量联动启停。
- **多主题视觉体系**：内置「深空工业暗灰蓝」「燃气调度琥珀夜」「工程蓝图浅灰白」「液态玻璃 (`liquid-glass`)」4 套主题及自定义主题保存，同步驱动 2D UI Token 与 Three.js 场景光影雾效。

---

## 二、技术架构与目录结构

### 1. 技术选型清单

| 层级 | 技术栈 | 版本 | 作用说明 |
| :--- | :--- | :--- | :--- |
| **前端框架** | React + TypeScript | `18.3.1` / `~5.6.2` | 严格模式（`strict`、`noUnusedLocals`、`noUnusedParameters`）组件化开发 |
| **构建与路由** | Vite + React Router DOM | `5.4.11` / `6.28.0` | `HashRouter` 路由；独立拆分 `react`/`three`/`echarts` chunk；本地 `/api`、`/uploads`、`/ws` 代理 |
| **3D 渲染引擎** | Three.js（原生内核封装） | `0.170.0` | 命令式面向对象封装，集成 `OrbitControls`、`TransformControls`、`CSS2DRenderer`、`PMREMGenerator` |
| **状态与存储** | Zustand + idb-keyval | `5.1.0` / `6.3.0` | 7 个独立 Store 分离关注点；草稿与本地发布库持久化至 IndexedDB |
| **大屏与可视化** | react-grid-layout + ECharts + @dnd-kit | `2.3.0` / `6.1.0` / `6.3.1` | 24 列透传自由网格、按需注册 ECharts（Line/Bar/Gauge）、卡片元素拖拽排序 |
| **UI 与主题** | Tailwind CSS + Lucide React | `3.4.17` / `1.79.0` | CSS Variable 换肤 Token + 工业图标库 |
| **离线资产管线** | Node.js + `THREE.GLTFExporter` | - | 无 Blender 环境纯代码批量生成 35 个 `.glb` 与 `manifest.json` |

### 2. 前端分层架构与数据流向

```mermaid
flowchart TD
    ROUTER["路由与守卫层 (App.tsx / AuthGuard.tsx)"]
    UI["UI 视图层 (console / studio / dashboard / templates / pages / components)"]
    STORE["Zustand 状态层 (Auth / Rbac / Project / Editor / Publish / CardTemplate / Telemetry)"]
    BRIDGE["桥接视口与运行壳 (SceneViewport.tsx / PreviewRuntimeShell.tsx)"]
    ENGINE["原生 3D 与协议引擎层 (SceneCore / PipeSystem / MaterialLibrary / AssetManager / DataSourceManager / ScadaBridge)"]
    API["API 适配器层 (backendApi / authClient / catalogClient / scenePublishClient)"]
    DOMAIN["领域契约层 (schema / catalog / presets / themes / navigation / authSchema / runtimeUrl)"]
    ASSETS["静态模型与仿真基线 (public/assets/studio + turbojet, src/data)"]

    ROUTER --> UI
    UI -->|交互操作| STORE
    STORE -->|订阅状态| BRIDGE
    BRIDGE -->|命令式同步/提交回写| ENGINE
    STORE <-->|remote-api / local-mock| API
    ENGINE -->|加载模型与材质| ASSETS
    ENGINE -->|遥测注入/事件联动| STORE
    STORE -.->|结构与预设| DOMAIN
    ENGINE -.->|端口/主题/契约| DOMAIN
```

### 3. 核心源码目录结构

```text
plant-station-3d-studio/
├── vite.config.ts                    # Vite 构建拆包与本地后端代理 (/api, /uploads, /ws -> 127.0.0.1:3001)
├── scripts/
│   └── generate-studio-assets.mjs    # 离线重工业 3D 模型生成器（产出 35 个 .glb + manifest.json）
├── blender/                          # Blender 辅助建模工程、脚本与尺寸审计
├── docs/                             # 后端设计草案与 SCADA 集成契约文档
├── public/assets/
│   ├── studio/                       # Studio 主力重工业资产库（35 个 .glb + manifest.json，Git LFS）
│   └── turbojet/                     # 精密涡喷透平演示总成（turbojet.glb + part-mapping.json）
└── src/
    ├── main.tsx                      # React 启动入口
    ├── App.tsx                       # HashRouter、控制台路由、WorkbenchShell 与 PreviewRouteBridge
    ├── api/                          # 后端 REST 客户端与双模适配器
    │   ├── authClient.ts             #   LocalMockAuthAdapter / RemoteApiAuthAdapter
    │   ├── backendApi.ts             #   projects / card-templates / assets / rbac REST 封装
    │   ├── catalogClient.ts          #   /api/assets/catalog 动态目录拉取
    │   └── scenePublishClient.ts     #   LocalMockPublishAdapter / RemoteApiPublishAdapter
    ├── domain/                       # 领域建模层（纯 TS 契约）
    │   ├── authSchema.ts             #   23 项权限码、内置角色与用户档案类型
    │   ├── catalog.ts                #   37 项资产目录定义与动态水合订阅
    │   ├── navigation.ts             #   11 项控制台侧边导航注册表
    │   ├── presets.ts                #   4 套开箱即用的工艺场景预设
    │   ├── runtimeUrl.ts             #   独立预览与 SCADA 嵌入 URL 解析/生成
    │   ├── schema.ts                 #   ProjectSchema v2 / SceneNode / PipeEdge / GroundConfig / 24 列大屏控件
    │   └── themes.ts                 #   4 套内置主题与 CSS Token / 3D 氛围映射
    ├── store/                        # 7 个 Zustand 状态库
    │   ├── useAuthStore.ts           #   登录会话、JWT 持久化与账号切换清理
    │   ├── useRbacStore.ts           #   用户/角色/系统配置缓存与后端同步
    │   ├── useProjectStore.ts        #   工程 CRUD、50 步历史栈、IndexedDB 与云端库同步
    │   ├── useEditorStore.ts         #   模式/工具切换、画布锁定、选中态、相机指令与主题
    │   ├── usePublishStore.ts        #   场景发布状态、版本列表与存储适配器调度
    │   ├── useCardTemplateStore.ts   #   内置 4 套与自定义 2D 组态卡片模板管理
    │   └── useTelemetryStore.ts      #   实时测点 valueMap、pointHistory、告警队列与桥接状态
    ├── engine/                       # 纯原生 Three.js 渲染与数据内核（脱离 React）
    │   ├── SceneCore.ts              #   渲染器、工业灯带 HDR 环境、射线直拖/磁吸、60fps Tick 主循环
    │   ├── AssetManager.ts           #   多源模型调度（Studio GLB / TURBOJET / TEXT 立牌 / 本地与远程 GLB）
    │   ├── MaterialLibrary.ts        #   程序化 Canvas PBR 贴图（拉丝、冲孔网、叠片、地坪与流向纹理）
    │   ├── PipeSystem.ts             #   正交倒角布管、管道支架、3 种流动模式与测点联动
    │   ├── DataSourceManager.ts      #   http-rest / websocket / static-json 多源聚合管理器
    │   ├── ScadaBridge.ts            #   PLANT_3D_BRIDGE v1.0 双向 postMessage 通信协议
    │   ├── ThumbnailGenerator.ts     #   离屏缩略图中心
    │   ├── CompositeThumbnail.ts     #   3D 画面 + 大屏 ECharts 卡片复合封面快照生成
    │   ├── SceneExporter.ts          #   整站二进制 .glb 导出器
    │   └── turbojet/                 #   涡喷透平 Rig（运转/爆炸/剖切控制器）
    ├── data/                         # 标准工业测点字典、M1 拓扑定义、快照源与校验脚本
    └── ui/                           # React 视图（components / console / dashboard / pages / studio / templates）
```

---

## 三、架构核心设计

1. **命令式 Three.js 内核与 React 状态解耦（高帧率、低耦合）**
   - 所有 3D 高频操作（地面直拖、轴向磁吸、`OrbitControls` / `TransformControls`、`CSS2D` 标签坐标追踪、管道流动动画）均封闭在 [SceneCore.ts](file:///e:/antigravity-projects/%E4%B8%AA%E4%BA%BA%E9%A1%B9%E7%9B%AE/plant-station-3d-studio/src/engine/SceneCore.ts) 内部独立运行；拖拽结束才向 `useProjectStore` 提交一次变换并压入撤销栈。
   - 通过 `sig` 签名比对机制实现模型异步加载完成后的无感热替换与最小化重建。
2. **轻量化几何与运行时材质注入体系**
   - 离线脚本生成的 `.glb` 不内嵌大尺寸纹理图片；金属拉丝、冲孔护网、板换波纹叠片、做旧混凝土及工业天棚灯带反射均由 [MaterialLibrary.ts](file:///e:/antigravity-projects/%E4%B8%AA%E4%BA%BA%E9%A1%B9%E7%9B%AE/plant-station-3d-studio/src/engine/MaterialLibrary.ts) 在浏览器端生成确定性 `CanvasTexture` 并缓存复用。
3. **双模接口适配与账号隔离**
   - 认证（[authClient.ts](file:///e:/antigravity-projects/%E4%B8%AA%E4%BA%BA%E9%A1%B9%E7%9B%AE/plant-station-3d-studio/src/api/authClient.ts)）与场景发布（[scenePublishClient.ts](file:///e:/antigravity-projects/%E4%B8%AA%E4%BA%BA%E9%A1%B9%E7%9B%AE/plant-station-3d-studio/src/api/scenePublishClient.ts)）均默认采用 `remote-api`，同时兼容标准包裹 `{ code, data, msg }` 与 Furion `{ succeeded, data, errors }` 格式；切换登录账号时自动执行 `resetActiveProjectForAccount` 防止本地 IndexedDB 草稿跨账号串联。
4. **全配置化 `ProjectSchema v2`**
   - 3D 节点、正交管网、地坪规格、24 列大屏卡片及其内部元素绑定与联动动作、外接数据源和相机书签均描述在纯 JSON 的 `ProjectSchema` 中，直接支持云端存储、导出分享与只读发布运行。

---

## 四、后端联调与扩展兼容指南

### 1. 与后端 `plant-station-3d-server` 联调
- [vite.config.ts](file:///e:/antigravity-projects/%E4%B8%AA%E4%BA%BA%E9%A1%B9%E7%9B%AE/plant-station-3d-studio/vite.config.ts) 已内置反向代理，将 `/api`、`/uploads` 与 `/ws` 转发至 `http://127.0.0.1:3001`（WebSocket 代理自动开启 `ws: true`）。
- 确保同级后端服务监听端口为 `3001` 后即可直接同源联调；如需直连其他域名，可通过环境变量 `VITE_AUTH_API_BASE`、`VITE_SCENE_API_BASE` 或控制台「系统设置 / SCADA 联调中心」覆盖配置。

### 2. 对接真实遥测数据源
- **直连模式 (`direct`)**：在控制台「数据源管理」或工程弹窗中配置 `http-rest`、`websocket` 或 `static-json` 数据源，[DataSourceManager.ts](file:///e:/antigravity-projects/%E4%B8%AA%E4%BA%BA%E9%A1%B9%E7%9B%AE/plant-station-3d-studio/src/engine/DataSourceManager.ts) 会按 `DataSourceParserConfig` 解析后注入 [useTelemetryStore.ts](file:///e:/antigravity-projects/%E4%B8%AA%E4%BA%BA%E9%A1%B9%E7%9B%AE/plant-station-3d-studio/src/store/useTelemetryStore.ts)。
- **SCADA `iframe` 桥接 (`bridge`)**：通过 `#/preview/{sceneId}?token=...&embed=scada&dataMode=bridge` 嵌入 SCADA 宿主，详见 [SCADA_INTEGRATION_CONTRACT.md](file:///e:/antigravity-projects/%E4%B8%AA%E4%BA%BA%E9%A1%B9%E7%9B%AE/plant-station-3d-studio/docs/SCADA_INTEGRATION_CONTRACT.md)。

### 3. 兼容外部 Blender / CAD `.glb` 模型
支持界面直接上传 `.glb` 或扩展资产目录。建议遵循以下契约以自动享受 PBR 增强与自动布管：
- **坐标系与比例**：`1 unit = 1m`，`+Y` 朝上，设备底部贴齐 `Y = 0`。
- **材质槽位命名**：`mat:stainless`（304 拉丝不锈钢）、`mat:industrialBlue` / `mat:paint*`（支持面板实时涂装改色）、`mat:castIron` / `mat:steelSlate`（砂铸金属）、`mat:concretePlinth`（混凝土基座）、`mat:perforatedMetal`（冲孔网镂空）。
- **连管端口锚点**：添加空物体 `Port_in`、`Port_out`（多口设备可加 `Port_cold_in` 等），未配置时由 [AssetManager.ts](file:///e:/antigravity-projects/%E4%B8%AA%E4%BA%BA%E9%A1%B9%E7%9B%AE/plant-station-3d-studio/src/engine/AssetManager.ts) 中的 `extractObjectPorts` 自动按包围盒推导。

### 4. 新增资产与卡片元素扩展路径
- **新增 3D 设备**：`src/domain/catalog.ts` 注册类型与条目 -> `scripts/generate-studio-assets.mjs` 编写模型或放入外部 `.glb` 到 `public/assets/studio/` -> 重新运行脚本更新 `manifest.json`。
- **新增大屏低代码元素**：`src/domain/schema.ts` 扩展 `CardElementType` 与默认工厂 -> `src/ui/dashboard/ElementRenderer.tsx` / `EChartElement.tsx` 实现渲染 -> `src/ui/dashboard/DashboardInspector.tsx` 补充属性配置。

---

## 五、本地开发与构建指令

> 注意：仓库中的 `.glb` 模型资产由 **Git LFS** 管理，克隆代码前请先执行 `git lfs install` 与 `git lfs pull`。

```bash
# 1. 安装依赖
npm install

# 2. 启动 Vite 本地开发服务器（自动代理 /api, /uploads, /ws -> 127.0.0.1:3001）
npm run dev

# 3. 离线重新生成重工业 Studio GLB 资产库（输出至 public/assets/studio/，共 35 个模型）
node scripts/generate-studio-assets.mjs

# 4. 校验测点定义、质量态与工艺拓扑断言
npm run assert:m1

# 5. TypeScript 严格类型校验与 Vite 生产打包
npm run build

# 6. 本地预览生产构建产物
npm run preview
```
