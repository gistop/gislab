---
name: gis-lab
description: GIS 专业教学实验室——面向 GIS / 地图学 / 大地测量课程的交互演示站。技能运行后直接打开一个零依赖单文件 HTML 页面（无需本地服务、无需 Python）：左侧边栏为 7 章 GIS 课程目录（编号 01–07：快速上手 / 地理坐标与投影坐标 / 数据获取与生成 / 数据编辑 / 空间分析 / 地图可视化 / 脚本自动化），内容区为三维地球与投影平面的交互演示（切点、光源距离、点 P 等几何参数以悬浮面板形式贴在演示区之上，与平移/缩放控件同风格）。当前地图投影章节覆盖透视投影（日晷/球极/垂直透视/正射）的几何原理，参数实时联动、投影量读数实时刷新，支持 PC / 平板 / 手机自适应。当用户提到 GIS 教学、地图投影教学、投影原理演示、地图学课程、GIS 实验室，或要求基于本骨架扩展新的 GIS 教学演示（如坐标系统、变形椭圆、地形表达）时使用本技能。
agent_created: true
---

# GIS Lab — GIS 专业教学演示站

一个**统一外壳 + 交互演示**的 GIS 教学技能：

- 左侧边栏 = 课程目录（首章：**地图投影**），唯一导航，桌面可收拢、窄屏变抽屉
- 内容区 = 演示画布（三维地球 + 投影平面），几何参数以**悬浮面板**贴在画布之上
- 单文件 `assets/index.html`，零外部依赖（无 CDN、无框架、无字体下载），断网可用
- 世界轮廓数据内嵌于页面（world 数据约 100KB，来自 Natural Earth 简化）

## 运行方式（关键：用户必须能直接看到效果）

**技能被触发后，第一件事就是打开页面：**

```bash
start "" "<技能目录>/assets/index.html"        # Windows
# open "<技能目录>/assets/index.html"           # macOS
```

或由 agent 直接 `present_files` 打开 `assets/index.html`。

**页面是零依赖单文件 HTML，不需要任何本地服务**：世界轮廓数据内嵌在页面里，
不加载外部资源、不用 ES module、不 fetch 任何文件，所以在 `file://` 协议下完整可用
（实测 canvas 渲染正常、滑杆与档位交互全通、0 报错）。

### 为什么不用本地服务（重要，别回退）

早期版本用 `python scripts/serve.py` 起 HTTP 服务，带来三个市场用户无法接受的问题：

1. **弹出 Python 命令行黑窗口**——普通用户看到会以为中毒或出错
2. **服务进程随时可能被清理**，用户过一会儿打开链接就是「无法访问」
3. **要求用户机器上有 Python**——市场用户绝大多数没有

单文件直开彻底规避了这三点。**新增章节演示时必须继续满足这个约束**：
不得 `fetch` 外部文件、不得用 ES module 拆包、不得引用 CDN。
需要的数据一律内嵌进 HTML（世界轮廓用增量编码压到 73KB）。

> 只有在未来新增的演示**确实无法内嵌**（例如几十 MB 的三维模型）时，
> 才考虑起服务；届时也必须用 `pythonw.exe` 无窗口方式，绝不能弹控制台。

### 可选：本地服务（仅开发/调试用）

`scripts/serve.py` 与 `scripts/start.vbs` 保留给开发期调试（Chrome 某些安全策略下
用 http 更省心），**不作为用户入口**。

| 文件 | 用途 |
|---|---|
| `scripts/serve.py` | 开发用 HTTP 服务（`--port` 指定端口，`--no-open` 不开浏览器） |
| `scripts/start.vbs` | 开发用无窗口启动（调 `pythonw.exe`，全程无命令行窗口） |
| `scripts/stop.py` | 按端口停止服务 |

## 课程目录（7 章，带序号）

目录完全由 `META` 数据驱动（`assets/index.html` 内）。序号 01–07 由数组顺序自动生成，
**两位补零 + mono 等宽**，当前章节的序号点亮为 brass（`.nav-group.is-current`）。

| 序号 | 章节 | 子项 | 状态 |
|---|---|---|---|
| 01 | 快速上手 | **GIS 工作流概览** / **学校选址评价** | **已上线 ×2** |
| 02 | **地理坐标与投影坐标** | **透视投影** | **已上线演示** |
| 03 | 数据获取与生成 | **矢量与栅格** / **遥感影像** / **Landsat 影像检索**（WRS-2） | **已上线 ×3** |
| 04 | 数据编辑 | **矢量编辑** / **栅格编辑** / **常用处理** / **几何校正** | **已上线 ×4** |
| 05 | 空间分析 | 核密度 / 方向分布 / LISA / 克里金插值 / **网络分析** / **影像分类** | 交互（影像分类 = 高程分级 + 地物分类；网络分析 = 最短路径 + 服务区） |
| 06 | 地图可视化 | **版式与图例**（Map Layout） | **已上线** |
| 07 | 脚本自动化 | Python 处理流程 | 占位 |

**扩充章节的方式**：只改 `META` 即可（label + icon + subs）。
- `subs[].live: true` → 该子项标记「演示」徽章、可点进舞台
- 无 `live` → 自动生成「COMING SOON」占位页（`placeholderView()` 懒创建）
- 新增真实演示：在 `#views` 里加 `<div class="view" data-demo="<key>">` 并给对应 sub 加 `live: true`

**注意**：`nav-link` 用 flex 布局，`is-pending` 子项自带右侧小圆点；
侧栏滚动在 `.sidebar-inner`（`overflow-y:auto`），不是 `#nav`。

## 快速上手（quickstart）· 子项二：学校选址评价（盐湖城，独立子页，已上线）

**子项 `qs-siting`**（`META.quickstart.subs[1].live = true`）→ 视图 `data-demo="quickstart" data-sub="qs-siting"`，
独立舞台 `#stStage`（`mkMap('stMap')`），**4 步流程**（底部条 `#stStepsBar` + 窄屏 `#stSideSteps`，`STO.step`）：

1. **目标**：字幕「盐湖县要新设一所学校，多个社区都在争取，该选哪个社区？」地图只显示小区轮廓（淡灰）；隐藏学校/服务圈/图层开关。
   地图左上同步显示 **5 张 OL 小地图的「原始数据版」**：学龄人口（按 5–14 岁人口密度 5 级填色）/ 学校（黄点）/ 道路网（黄线）/ 犯罪点（红点）/ 污染点（危废紫大点·棕地青小点）；
   原始数据来自 `st_schools_mini.json`（247 点）、`st_roads_mini.json`（2618 条 0.01° 去重线段）、`st_crime_mini.json`（5369 点），首次进第 1 步按需 fetch（`stRawLoad`）
2. **五个因子**：地图左上 **5 张 OL 小地图** `#stMinis`（`stMiniNeed/Comp/Acc/Safe/Poll`，无底图、interactions:[]）
   - 第 2 步切回「因子着色版」：需求 `pop514_dens`（5–14 岁人口密度）· 竞争 `nearest_m` + 服务圈（圈内绿/缺口橙）· 可达性 `road_density` · **安全 `crime_per_km2`**（2021 警情点/km²，负向；`crime_na` 无数据小区灰显）· **环境 `poll_per_km2`**（EPA 棕地/危废点密度 处/km²，负向，全县数据）
   - **数据覆盖说明**：`crime_pt_2021` 的 `USER_jurisdiction` 全为 `CO`（县警长辖区），SLCPD 辖区无数据 → 212 小区中 72 个有犯罪点、139 个有居民小区 `crime_na=true`（灰色）；这些小区按安全因子中位 0.5 参与打分，不参与安全归一化范围
   - 小地图右上角浮动标签 `.st-mini-tag`：第 1 步写原始数据名（学龄人口 / 学校 / 道路 / 犯罪点），第 2 步写因子名（学龄密度 / 竞争 / 道路密度 / 犯罪密度），由 `ST_MINI_TAG.raw|factor` 驱动
   - 点小图 `ST_FOCUS=need|comp|acc|safe` → 主地图只按该因子着色（蓝→红 5 级），再点还原；侧栏 `#stBlock2`（4 条色带 + 服务半径滑杆 + 覆盖读数）
3. **加权打分**：`#stBlock5` 5 根权重滑杆（D 35 / C 30 / A 18 / S 12 / P 15，合计自动归一）、`#stFill` 填色开关（默认开）、**候选排行 `#stRank` 前 12 并入此块下方**；
   得分 = 100×(wD·D + wC·C + wA·A + wS·S + wP·P)/Σw，其中 **S、P 取反归一**（犯罪密度、污染密度越低分越高）；小区按 5 级暖色带 `ST_SCORE`（蓝→黄→红）填色
4. **存在问题**：`#stPrep` 侧栏块 —— 数据获取 / 数据预处理 的自查提醒（系统已备好数据，自己做或让 AI 做要注意）

- 数据：`school_tracts.geojson`（212 小区；`median_income` 哨兵码置 null；`crime_count / crime_per_km2` 由 **`crime_pt_2021.geojson`** 5408 警情点按点面叠加算得，5369 有效点、落入 5370 次/含边界重复计数说明；`poll_count / poll_haz / poll_brown / poll_per_km2` 由 **`pollution_risk.geojson`** 195 条（175 点 + 20 无几何）按点面叠加算得，174 个落入小区、70 个小区有污染点，1 个 Ogden 点在县外）；
  `schools.geojson`（247 公立 K–12 学校，level/enroll/district）；`st_pollution_mini.json`（175 点 `[lon,lat,isHaz]`）
- 数据准备示例：`tracts` 中 `total==0` 的 1 个小区不参与评分；min–max 只在 `total>0` 样本上做
- 交互：点学校/小区 → `#stPop` 属性卡（小区含犯罪密度与犯罪数）；排行点击 → fit + 弹窗
- `window.__ST__ = { state: STO, draw: stoDraw }` 调试导出；`stoZoom` 已移除（步骤切换不改视野）
- 验证：212 小区 / 247 学校 / 4 张小地图均有 OL 视图；默认权重 top1=1135.28（67 分）；需求 100 时 top1 得分 100；半径 800 → 98/113；全站回归 OK
- 宽屏（≥1024px）：底部字幕条 + 步骤条（`width:470px`，`left: calc(50% - 150px)` 相对舞台 → 地图区居中）；窄屏回落侧栏
- 取色：综合得分与单因子统一冷→暖 `#3b6ea5 → #5fb0d4 → #f2d98b → #e0803a → #d9534f`

## 快速上手（quickstart）：拉斐特综合案例（已上线）

**子项 `qs-flow`**（`META.quickstart.subs[0].live = true`）→ 视图 `data-demo="quickstart" data-sub="qs-flow"`，
布局/样式复用核密度页（`.ss-stage / .ss-side / .ss-ctrl-stack / .ss-drawer / .ss-legendbar`），地图用 OpenLayers（`mkMap('qsMap')`）。

- **数据** `assets/analysis/quickstart/`（WGS84，来自 SpatialTurn 教学仓库：Foundations + CaseStudies）：
  `tracts.geojson`（43 个普查区，ACS 2024 人口/收入/户数；另挂 `store_count / supermarket_count` 由点面叠加算出）、
  `stores.geojson`（64 家食品店：Supermarket 17 / Convenience 45 / Wholesale 2）、`parks.geojson`（68 个公园）、
  `county.geojson`（Tippecanoe County 县界）、`study.geojson`（Lafayette / West Lafayette 城市边界）。
  注：median_income 的 Census 哨兵码（-666666666）在 `qsLoad()` 里置 null。
- **交互**：步骤条 `#qsSteps`（1 加载查看 → 2 按属性筛选 → 3 生成缓冲 → 4 按位置选择 → 5 统计）；图层开关 `#qsLayers`；
  设色字段 `#qsField`（total_pop / median_income / households / store_count，5 级离散色带 `QS_CLASSES`）；
  业态筛选 `#qsTypes`；缓冲距离 `#qsDist`（400–3200 m，默认 1600 ≈ 1 英里）；读数 `#qsStats`。点击普查区/商铺 → `#qsPop` 属性弹窗
  （商铺优先，hitTolerance 6）。
- **空间逻辑**：缓冲圈 = 28 边形（3857 米）→ `turf.union` 逐个并成 MultiPolygon；普查区与缓冲相交判断 `qsIntersects`
  （bbox 预筛 + 顶点/中心/圈顶点 + 7×7 网格采样）；选中区金色 2.6px 描边 + 其余区透明度 0.18 淡出。
- **验证**：全部 43 区 / 189,071 人 / 64 商铺 17 超市；筛选超市 17 家 + 1600 m → 34/43 区（79%）；3200 m → 40/43（93%）；
  点 Census Tract 102.06 弹出属性；`__QS__` 调试导出。全站回归 OK。

## 空间分析：10 个空间统计教学演示

`空间分析` 下 6 个 live 子项：核密度、方向分布、LISA、克里金插值、**网络分析（ana-net）**、**影像分类**（「最近邻指数 ana-nni」已删除）。

> 2026-12 更新：**网络分析（ana-net）双数据源**（`#ssNetSrc`：虚拟城市 / 拉斐特路网，`NET_SRC` 表 + `netLoadSrc()`）：
> - 虚拟城市：`assets/analysis/demo_city_network.json`（165 节点 / 319 边）
> - 拉斐特：`assets/analysis/lafayette_network.json`（TIGER `roads.geojson` 3466 条 MultiLineString → 顶点在「被 ≥2 条线共享」处打断 →
>   端点 snap 2m → **10477 节点 / 18075 边**，`[a,b,kind]` kind∈main/secondary/local；另有 64 家 `grocery_stores` 吸附到最近节点 `stores[]`；
>   真实路网只有「距离」阻抗 → 切到该源自动回 km 并置灰 时间/通行费/车速；服务区默认阈值 2 km、步长 0.5）
> - 性能：`netDijkstra` n>2000 走二叉堆（4.9 万节点 25ms vs O(V²) 4.3s）；真实路网服务区只保留 main/secondary 覆盖边、
>   环节点每 6 取 1、环凸包用「dist ≤ 上环界」累积节点、环描边只画凸包（不画逐节点圈）；`netDraw` 大图按 kind 批量 stroke、节点只画选中/路径上的；
>   点击容差大图 8px/5px（小图 20px/8px）

后 6 个与前面共用 `.ss-*` 框架 + `mkMap/mkOverlay/ramp`，数据用虚拟 `DEMO_PTS`：
- Moran：格网 count → I/z/散点图；NNI：E[r]=0.5·√(A/n) 标准式；克里金：模型（指数/高斯/球状）+ 变程 a 滑杆，普通克里金方程组解 λ（krigVario / krigSolve / krigPredict），方差→透明度
- 叠加：A=东城区（独立 fetch geojson）、B=椭圆，turf.intersect/union/difference
- 缓冲：中心 (116.44,39.92)，多环 1r/2r/3r；网络：9×9 道路网 + Dijkstra

## 影像分类（ana-classify）：高程分级 + 地物分类

克里金后新增第 6 个 live 子项，两 tab（`#ssClsMode`）：

- **数据**（`assets/classification/`，EPSG:4326，geotiff.js 读取，**未裁剪用原始大小**）：
  - `medellin_dem.tif`：麦德林 DEM，743×854 Int16，高程 1376–3143 m，约 22×25 km（山谷城市+两侧山地）
  - `bcn_RGB/NDVI/MNDWI/NDBI.tif`：巴塞罗那 Landsat 9 SR 2026-09-03（云量 0.01%），347×248，四个同网格文件
  - 来源：在线通道全被封（USGS 直链 302 跳 ERS 登录、AWS landsat-pds/usgs-landsat 403 Requester Pays、GCS 只有 L1 DN），用户提供算好的数据
- **高程分级**：分级数 3–10（`#ssClsLevels`，input 60ms 节流 + change 立即应用）；
  **单条多断点滑杆** `#ssClsThMulti`（`.ss-mth`）：轨道 `.ss-mth-track`（渐变绿→黄→棕）上放 n-1 个 `.ss-mth-dot` 手柄
  （编号 1..n-1，left=(值-min)/(max-min)*100%），两端 `.ss-mth-axis` 标 min/max；
  pointerdown/move 拖拽按 track 宽度换算、`clsThRange` 夹紧（相邻断点±1）只更新样式不重建 DOM；
  下方 `#ssClsThGrid` 只留 `input[type=number][data-thn]` 数值输入行（与手柄一一对应，同步夹紧）；
  **不要用 input[type=range]**（原生填充条与圆点错位，用户反馈过）；
  断点必须严格递增：`clsThRange(D, idx)` 给 [前断点+1, 后断点-1]（首尾 min+1/max-1）；
  `#ssClsEqBtn`「等间距重置」把断点恢复均分；`clsDemEqualThs(levels)` 均分；
  `CLS_DEM_COLORS` 10 色调色板；统计面板给每级高程区间+占比
  - **滑杆填充同步（坑）**：全局 `input[type=range]` 的橙黄填充段由 `--p` 变量决定（`linear-gradient(90deg, var(--brass-lo) var(--p,50%), 灰 …)`），
    不设就停在 50%/旧值、与圆点脱节；`clsSyncFill(el)` 设 `--p=(v-min)/(max-min)*100%`，
    `clsInit` 对两个 pane 事件委托 `input`，`clsRenderLuTh` 生成后也 foreach 一次
  - `.ss-th-row` 名称列 86px（地物阈值「水域阈 MNDWI」等不再被省略）
- **地物分类（逐级推进的决策树）**：级数 1/2/3（`#ssClsTier`）+ 阈值拖杆（`data-lth`，随级数显示该级用到的）：
  - 1 级：`MNDWI > water(0.20)` → 水域 / 非水域
  - 2 级：水域不变；非水域内 `NDVI > ndvi(0.35)` → 植被 / 非植被
  - 3 级：植被 `NDVI > forest(0.60)` → 林地 / 草地；非植被 `NDBI > built(0.10)` → 建筑用地 / 裸地
  - 阈值行切换：`clsRenderLuTh` 按 tier 只显示该级用到的阈值（1:water → 2:+ndvi → 3:+forest,+built），切级时先 render 再 rebuild
  - **决策二叉树** `#ssClsTree`（`.ss-tree`，`clsRenderTree()`，`clsRenderLuTh` 末尾重渲染）：
    竖排缩进树（`padding-left = depth*14px` + 「└」树线）——根「影像像元」→ 判断「MNDWI > water ?」→ 水域/非水域 →
    非水域（branch 标签）→ 判断 NDVI → 植被/非植被 →（3 级）判断 NDVI>forest → 林地/草地、判断 NDBI>built → 建筑/裸地；
    判断节点是 `<button>[data-tkey]`，点击高亮（.is-active）并滚动/高亮下方对应阈值行（`.ss-th-row.is-hi`）；
    1 级 4 节点 / 2 级 7 节点 / 3 级 11 节点；叶节点带色块（`.ss-tr-leaf i`）
  - **宽屏 ENVI 风格决策树** `#ssClsTreeWide`（`.ss-cls-wide`，`clsRenderTreeWide()`，>1100px 才显示，居中悬浮在地图下方底部；
    窄屏 `@media(max-width:1100px) { display:none }`，树回到右侧面板 `#ssClsTree`）：
    层式二叉树 `.ss-cw-layer`（宽屏 `ss-cw-abs` 绝对定位，**Reingold-Tilford 简化版**：
    `childOf` 按「judge 各吃下一层 2 个孩子、叶不吃」建父子关系；叶层均匀排开 SIB=148；
    自底向上父=两孩子中点；兄弟中心距 <SIB 时右者子树平移并重算父（迭代 ≤8 轮）；
    根居树中心。层序两两归并是错的——同一节点有「父的对称+子的对称」双重约束会冲突）；
    窄屏 mini 仍用 flex 居中 → 层间 `.ss-cw-wire`
    （JS 量节点 rect 后画 SVG path + 是/否文字，绝对定位布局自动跟随）；
    判断卡与叶卡**统一 118×54**；判断卡 `.ss-cw-judge`（`MNDWI > 0.2 ?` 标签 12.5px **水平居中** + 阈值 chip 底部居中 +
    直方图 canvas 24 bins + `.ss-cw-thline` 可拖阈值线）；
    叶卡 `.ss-cw-leaf`（**整卡着类别色**：`--lf-bg` 类别色 22% 渐变底 + `--lf-line` 同色 55% 边框，hex 需展开成
    `rgb(r g b / a)` —— `rgb(#hex / 22%)` 是无效语法；色块 + 名称 12.5px + 百分比，`data-cw-leaf` 拖动刷新）；
    直方图 `clsHistogram(vals, -0.6, 1.0, 24)`：water=全部 mndwi / ndvi=非水域 ndvi / forest=植被 ndvi / built=非植被 ndbi；
    拖动：`CLSO._cwDrag` 期间只刷叶百分比不重建 DOM，pointerup 写回 `input[data-lth]` 并 dispatch input 同步两树 + 右面板
  - `#ssClsStepHint`（.ss-step-hint 黄铜提示条）显示「当前级在分什么」；统计/图例按级重排
  - **宽屏侧栏去重**：`#ssClsLuPane` 内分级按钮行 / `#ssClsTree` / `#ssClsLuGrid` 加 `data-wide-hide`，
    `@media(min-width:1101px)` 下 `display:none !important`（浮动树已含分级与可拖阈值）；
    隐藏的 `input[data-lth]` 仍在 DOM → 树拖动写回联动不受影响；窄屏（≤1100）侧栏完整显示
  - **栅格图层勾选**（GEE 风格）：`#ssClsIdxChks` 四行复选框 —— 首行「分类结果」（`data-idx="lu"` →
    `CLSO.lu.showLu`，`clsRebuild` 里 `if (L.showLu !== false) map.addLayer(L.layer)`，取消勾选即隐藏分类层只留指数图+底图）
    + NDVI/MNDWI/NDBI 各自独立栅格层（`CLSO.lu.showIdxLayers` + `idxLayers[]`，`clsIdxCanvas(key)` 单指数灰度图，
    opacity 0.55 垫在分类层下）
  - **像元值查询 + 决策树路径高亮**：控件栈顶部 `#ssClsProbeBtn` 切换取点（地图 `.is-probing` 十字光标，
    `map.on('click')` → `clsPixelIndex(lonLat)→px/py/i` → `clsClassifyPixel(i)` 按当前级数/阈值逐级判定
    `{leaf,label,path:[{judge,yes}],vals}`）；右上浮卡 `#ssClsProbeCard`（经纬度+三指数值+分类结果+像元坐标）；
    路径高亮：画线时 svg path 带 `data-from`(父 judge key)/`data-branch`(stem/yes/no)，
    `clsApplyPathHighlight(box,cls)` 加 `.ss-cw-path` + 容器 `.ss-cw-tracing`（非路径淡出 .42），
    宽屏树与窄屏 mini 树通用；`clsRefreshProbe()` 在 clsRebuild 末尾（阈值/级数联动）；
    树重建后 `clsRenderTreeWide` 末尾重挂高亮；`clsProbeOff()` 复位
  - **卷帘对比（Swipe）**：控件栈 `#ssClsSwipeBtn`（探针按钮下、底图按钮上；26px 方块，`.is-on` 用 aria-pressed 高亮）
    打开后 **左=底图 / 右=分类结果**，中间一条 1.5px 黄铜色分界线 + 26px 圆形手柄（`#ssClsSwipeLine` / `#ssClsSwipeHandle`，
    role=slider）；交互：拖手柄（pointer capture，任意点按同效）、←→ 4% 微调、双击复位 50%、Esc 关闭。
    实现（OL 10.10 瓦片层不支持 setExtent 裁剪 → 用快照 + clip-path）：
    - 主地图 `#ssClsMap` 用 `clip-path: inset(0 0 0 xpx)` 只露切线右侧（分类结果）；左侧由 `.ss-cls-clip`（宽=xpx，overflow hidden）
      里的 `canvas.ss-cls-snap`（底图快照）覆盖
    - 快照：`clsSwipeSnapNow()` 临时隐藏分类层+指数层 → rAF×3 等 OL 画完 → 拷主 canvas（只剩底图）到 snap → 恢复层并重渲染；
      地图 `rendercomplete` 后自动重画（防抖 300ms，`__swipeSnapRunning` 防自我触发）。底图切换/缩放/拖动时都会刷新
    - 卷帘开启期间指数层不挂（`clsRebuild` 里 `swipeOn` → idxOn 全 false），只对比「底图 vs 分类结果」；关闭后恢复
    - 状态 `CLSO.lu.swipe = { on, x }`（x∈0..1，默认 0.5）；`clsSwipeSet/Toggle/Sync/ApplyClip`；只在地物分类模式可用，
      切到高程分级自动关闭（`clsSwipeSet(false)`）；resize 时 `clsSwipeSync()` 重算切线像素
    - 注意：`.ss-cls-clip` 必须 z-index 4（高于 `.ss-ov`3、低于 `.ss-ctrl-stack`6）；clone 只作占位不再显示（`visibility:hidden`）
- **渲染管线**：`clsReadTiff`（geotiff.js → band/w/h/bbox）→ `clsDemCanvas/clsLuCanvas/clsIdxCanvas`（逐像元着色 → toDataURL）
  → `ol.layer.Image` + `ImageStatic`（projection:'EPSG:4326'，bbox 直接给，interpolate:DEM true / LU false）→ `clsRebuild` 重建
- 交互：模式切换换视野（DEM 麦德林 -75.55,6.235 zoom 11.3）；首次进页 fit DEM bbox（maxZoom 12）；左上抽屉讲决策树原理
- **GEE 式上下分栏（`#ssClsSplit`）**：宽屏 `.ss-mapwrap`（上）+ `#ssClsSplitBar` 拖动横杆（row-resize、
  键盘 ↑↓/双击恢复）+ `#ssClsTreeWide`（下）三行 grid（`1fr 6px auto`）；拖动改第一行像素高并
  `updateSize()+clsCenterLu()`；DEM 模式收起分栏地图独占；窄屏（≤1100）横杆与树格隐藏、树回右栏 mini。
  树不再悬浮 → `clsCenterLu` 就是四边 16px padding 居中 fit（无 treeH/gap 计算了）
- **地物分类视野 `clsCenterLu()`（`view.fit` 按决策树高度留底部 padding，勿用 setZoom 半高偏移）**：
  先 `CLSO.map.updateSize()`；宽屏（>1100）先 `clsRenderTreeWide()` 让树显示 → 量 `treeH` 与 `gap = wrap.bottom - tree.bottom`（树 CSS `bottom:34px`，这段也必须算进 padding，漏了会差 ~22px 仍压住）→ `view.fit(ext,{padding:[16,16,treeH+gap+12,16],maxZoom:12})`；窄屏（≤1100）树上无浮动 → `view.fit(ext,{padding:[16,16,16,16],maxZoom:12})` 居中。resize 宽窄切换时 `CLSO._lastWide` 变了就重定位
- `ssInitSub` 加 `ana-classify` 分支；`window.__CLS__` 导出 CLSO

## 空间分析：4 个空间统计教学演示

`空间分析` 下新增 4 个 live 子项（都在 `assets/index.html` 内）：
**核密度（ana-kde）· 方向分布（ana-dir）· LISA（ana-lisa）· 热点分析（ana-hot）**

- 共用 `.ss-*` CSS 框架 + JS 里的 `mkMap()`（OL + Esri World Imagery 底图）和 `mkOverlay()`（DPR canvas）
- 数据：虚拟点集（北京城区 ~102 点，固定种子 `20241217`），`window.__SS__` 暴露算法函数便于测试
- KDE：屏幕逐格高斯核 + ImageData 着色；SDE：协方差→特征值→椭圆；LISA：局部 Moran I + 四象限；Gi*：3×3 邻域 z 得分
- 都挂 `gislab:view-analysis` 事件懒初始化，`ssInitSub(sub)` 分发

### 坑
- `getPixelFromCoordinate` 可能返回 null → 每个 draw 里 guard（`if (!p00 || !p11) continue`）
- `.ss-side` 不要用 `.stage-panel`（绝对定位浮层）
- LISA 用 count 值（有 HL/LH），Hot 用 KDE 值（有冷热）
- 窄屏 760px 下 `.ss-main` 改单列

### 步骤 1 = 矢量与栅格（融合，原「矢量/栅格」两步合一）

> 2026-12 合并：原 5 步（矢量 / 栅格 / 栅格化 / 代价 / 等高线）→ **4 步**（矢量与栅格 / 栅格化 / 代价 / 等高线）。
> `setStep` / `renderMain` / `renderPanel` / `volSetStep` 的 step 编号都按 `0,1→0；2→1；3→2；4→3` 重映射；COG 参数块并入 pane0。
> 测试时读 `window.__VRG__.step`（`V` 是 IIFE 局部变量）。

### 步骤 2「栅格化」：OpenLayers + 3 张真实 GeoTIFF

- `assets/vrg/raster/raster{5,10,30}.tif`（湖面 PolygonToRaster，EPSG:2056，值 1=湖 / 0=NoData，37×32 / 18×16 / 6×5）
- `GRD` 状态 + `#vrgRasMap`（`.vrg-olmap` 同款）：`GRD.map`（OL，投影 VOL_PROJ，Esri **Imagery** 底图）
  - geotiff.js 读 tif → 蓝色 canvas → `ImageStatic(bbox 直接是 2056, interpolate:false)`（不插值）
  - 顶部 rulebar 按钮 = 分辨率 5m/10m/30m（data-res）→ `grdSetRes(k)` 切层 + 对比卡
  - 底图默认 Imagery：World_Dark_Gray_Base 在 z16+ 是占位图（Map data not yet available）
- **底图不做任何遮罩/裁剪**（用户明确要求「底图不要处理」）：`grdSetBase()` 只切第 0 层底图；
  栅格 ImageStatic 本身在 tif 外透明，底图照常显示（bbox 外仍能看到影像 / 暗灰）
- **像元格子线**：`GRD.gridSrc` / `GRD.gridLayer`（`zIndex: 30`，高于栅格与湖矢量 → 压在像元上面）；
  `grdBuildGrid(k)` 遍历像元，值为 0（NoData）跳过，只给有效像元画四条边（上/右/下/左）→ 空处不显示格子；
  `GRD.meta[k].band` 保留像元值数组；线宽 `GRD.gridW` 随像元尺寸 0.8–2；切分辨率时随 `grdSetRes` 重建
  - **行方向**：band 第 0 行是最北（maxY）→ `yb = y1 - j*dy, ya = yb - dy`（j 越大 y 越小），否则网格南北翻转
  - 湖矢量层 `fill` 透明（只留白色虚线轮廓），不遮像元
- **渔网（格网）**：**5/10/30 三档各自成层**（`zIndex` 40 / 40.1 / 40.2 最上层：湖 20 < 像元网格 30 < 渔网 40）：
  `GRD.fishLayers {5,10,30}`、`GRD.fishSrcs`、`GRD.fishCount3`、`GRD.fishOn3 {5:true,10:true,30:true}`、`GRD.fishBuilt`
  - 三档由 `grdBuildFish(k)` 各建一次（`grdBuildFishAll()` 把已加载分辨率的都补建；`grdSetRes` 按需补建当前档）
  - 可见性：**每个复选框只控制自己那一档，不再按「当前分辨率」互斥锁定**（`grdApplyLayers(k)` 里直接 `F.setVisible(!!fishOn3[fk])`；
    以前的 `&& fk === k` 会让人勾 10m/30m 永远不显示）；`grdBuildFish` 结尾也只按 `fishOn3[mKey]` 设可见性
  - 控制条 `#vrgRulebar` 三个复选框：`#vrgFish5Chk` / `#vrgFish10Chk` / `#vrgFish30Chk`（`.vrg-opt` checkbox）
    切换 `GRD.fishOn3[fk]` 后 `grdApplyLayers(GRD.res)`；外框与内部线同宽 0.9px（外围不加粗）
  - **配色（同一类同一色调，按档明度区别；定义在 `GRD_SNAP_FILES` 后）**：
    渔网 `GRD_FISH_GRAY` = 浅/中/深灰 `rgba(224,228,232|150,156,164|58,64,72,`（alpha：外框 .92 / core .62 / 扩线 .32 / 填充 .14；30m 深灰清晰）；
    湖泊 `GRD_LAKE_RGB` = 亮蓝 130,200,255 / 中蓝 50,140,245 / 深蓝 16,68,170；
    道路 `GRD_ROAD_RGB` = 浅棕黄 222,176,96 / 深棕黄 140,96,40；
    道路 snap `GRD_SNAP_RGB` = 浅橙棕 248,200,120 / 深橙棕 168,116,44；
    渔网样式由 `fishStyleFor(kk)` 生成，`grdLoadTiles` 的 rgb 支持 `{5,10}` 对象按档取色
  - **矢量层开关（控制条最上方两个复选框）**：`#vrgLakeVecChk`「湖泊矢量」→ `GRD.lakeVecOn` → `GRD.lakeLayer`（白虚线轮廓）；
    `#vrgRoadVecChk`「道路矢量」→ `GRD.roadVecOn` → `GRD.roadVecLayer`（红线）；默认都关；都不再跟随「道路5m」开关
  - **像元网格线归「湖泊」档管**：`GRD.gridLayer`（zIndex 30）由 `grdApplyLayers` 里 `setVisible(!!(lake5||lake10||lake30))` 控制，
    初始 `visible:false` —— 否则什么也不勾时它还会自己显示格网（用户反馈过）
  - 控制条共 12 个 checkbox（去掉 `.vrg-rlabel`「图层（可叠加）」标题）：湖泊矢量 / 道路矢量 / 渔网5m / 渔网10m / 渔网30m /
    道路5m / 道路10m / 道路5m(snap) / 道路10m(snap) / 湖泊5m / 湖泊10m / 湖泊30m
  - 默认勾选：**只勾 渔网5m / 道路5m(snap) / 湖泊5m**（`fishOn3={5:true,10:false,30:false}`、`layerOn={road5snap:true,lake5:true}`）
  - **与像元对齐**（ArcGIS Extent 环境原则：原点 = 指定范围左下角、宽高为像元大小整数倍）：
    同一 `x0 = bbox[0]`、`yTop = bbox[3]`、`F = (bbox[2]-bbox[0])/w`（5/10/30 m）→ 渔网格子与像元 1:1 重合
  - **一个连续渔网**：先求被两个湖覆盖的格（`grdSegRect` 边穿过 + 顶点落入），取并集行列范围外扩 2 格
    （`GRD_FISH_PAD`），裁到 tif `[0..w-1]×[0..h-1]`；整张网 = 一个矩形 `Polygon`（fill 0.12 金 + 2px 外框）
    + 内部 `LineString` 线（穿 core 的线 α 0.62，外扩线 α 0.32）—— 不要每格各画一个 Polygon（会叠出重线）
  - `grdSetRes` 切换分辨率时按当前档 `grdBuildFish(k)` 补建（5m 1184 格 / 10m 304 格 / 30m 42 格）；
    三档互不影响，缺档时 `grdBuildFishAll()` 补齐
  - 分辨率切换入口：右侧对比卡 `#vrgCompare .vrg-cmp-card`（点 5m/10m/30m 卡片 → `grdSetRes(rk)`）；
    原 `.vrg-rule[data-res]` 按钮已不在 DOM（`grdSetRes` 里的 `aria-pressed` 循环是空转，保留无害）
  - 外扩微调：`kk_res` 为本次构建的分辨率 —— 10m 右边（+i）多一列；30m 右边（+i）和上边（pj0-1）各多一列
    （在裁到 tif 范围之后执行，允许超出 tif 一格；外框照画，超出部分没有影像）
  - **陷阱**：别把当前分辨率变量命名为 `k`，会被后面的 `for (var k = 0…)` 覆盖成 2
- **湖矢量来自 OSM**：Overpass（`overpass.osm.ch/api/interpreter`）查 raster bbox 内
  `way["natural"="water"]; out geom;` → 2 个 way（229175773 lake 33 pts / 1322881933 water 11 pts）
  → `assets/vrg/lakes_raster.geojson` → `GRD.lakeSrc`/`GRD.lakeLayer`（白色虚线 1.6px lineDash [5,4]），
  坐标 `volFromLL` 转 EPSG:2056 后建 `ol.geom.Polygon` 叠在栅格上
- **切换分辨率不移动地图**：`grdSetRes` 里 fit 只在 `!GRD.fitted` 时执行一次（`volSetStep` 首次进入 showRas 同），
  之后 5/10/30m 切换只改可见性 + 对比卡，视野 center/zoom 不变
- 左上角「展开/收拢」说明抽屉：`#vrgDrawer`（`.vrg-drawer` 32px 圆按钮 + `.vrg-note` 面板，参考透视投影 pp-drawer），
  文案分两段（`.vrg-note-sec` 有上边线分隔）：
  ①「全部要素的外接矩形左下角为输出栅格的左下角的起始点，行平行于坐标系的 y 轴，列平行于 x 轴。」
  ②「同一地物可用矢量或栅格两种数据模型表达，二者可互相转换。矢量数据相邻节点之间是直线，无法完全表现真实地物；同样，栅格以像元为不可分割的最小单元，边界会出现锯齿，也无法完全表现真实地物。多数情况下，同一地物的矢量和栅格是不会完全匹配的，只能增加节点或用更小的像元来尽量表达真实地物，但这需要在表达精度与存储、计算代价之间取得平衡。」
  `volSetStep` 里 `hidden = !showRas`；默认收起（aria-expanded=false，`.is-open` 展开）
  ③「数据获取的途径」思维导图 `.vrg-mmap`（第三段 `.vrg-note-sec`）：SVG 有机树形 —— `#vrgMmapSvg` 三列
  绝对定位（根 | 枝 | 叶）+ `vrgMmLayout()`（抽屉打开时调用）量宽布点画**三次贝塞尔**连线
  （根→枝中性线、枝→叶分支色线）；根 = 黄铜胶囊，枝 = 发光色点 + 标签（栅格蓝/矢量绿），
  叶 = 左色条行（类型 + **具体来源名**，无途径词无页面用例）+ hover 右移；
  窄屏（≤760）叶来源小字隐藏；抽屉高度用 `--vrg-note-max` 变量（打开时按 canvas-wrap 高设置）限内部滚动
- 缩放按钮在右上角底图按钮（暗灰/影像）下方：`.vrg-olmap .ol-zoom { position:absolute; top:46px; right:10px; flex-direction:column }`
- 左上分辨率按钮组 `.vrg-rulebar` 从 top:10 移到 left:18/top:56（让开抽屉按钮）；「栅格分辨率」文字已删
- `renderMain` 对 step 0/1 都 return；`window.__GRD__` 暴露

### 步骤 1 地图融合（矢量 + 栅格同屏）

- 步骤 1（矢量）和步骤 2（栅格）**共用一个 OL 地图、同屏都显示** `realLayer` + `cogLayer`（`volSetRealVisibility`/`volSetCogVisibility` 都是 `step===0||step===1`）
- 两组悬浮控件在两步都显示：`#vrgFloatVec`（图层/节点/属性表）+ `#vrgFloatRas`（DEM/拉伸/马赛克/透明度/像元值）
- 门控都放宽到 step 0 或 1（pixVals 重绘、顶点层、地图点选、属性表、像元画布）
- 视野：step1 fit 整个 Valais（栅格是中间的小方块）；step2 fit 到 COG bbox

### 步骤 1 悬浮「图层列表」（类 ArcGIS Pro / QGIS）

- `.vrg-layers`（218px）：头「图层」+ 6 个 `.vrg-lyr` 行（data-lyr: polygon/lake/line/point/vertex/cog）
  - 每行 = 复选框（控可见性）+ 名称 + `.vrg-lyr-kind`（面/线/点/栅格）+ 齿轮 `.vrg-gear`
  - 齿轮点击展开该层下方 `.vrg-lyr-body`（meta/desc；cog 行的 body 是 `#vrgFloatRas` 全部栅格设置）
  - `#vrgCogChk` 控 cogLayer 可见性（`VOL.cogVisible`）；「属性表」按钮在图层列表下方
  - 参考 CineEarth 的图标按钮模式（aria-expanded + 高亮）

### 步骤 1 悬浮控件（节点 / 属性表）

- `.vrg-float`（地图左上，仅步骤 1 显示）：`显示节点（顶点）` 复选框 → `VOL.vertexLayer`（独立 Vector 层，从 realSrc 生成 4994 个顶点）；`属性表 16` 按钮 → `.vrg-attr` 面板
- 属性表 3 个 tab：点（名称/经纬度/来源）、线（名称/编号/顶点数/来源）、面（类型/名称/顶点数/来源）
- **属性表 ↔ 地图联动**（GIS 惯例）：单击行选中（高亮 + 其余变淡 + 地图名称标签）；双击行 `fit` 定位；地图单击要素 → 自动打开属性表并切 tab 高亮该行；地图点空白取消选中
- `volSetStep` 切步骤时：隐藏 float / 重置属性表 / vertexLayer 只在 step0 显示
- 步骤1 悬浮「图层」复选框组（辖区 polygon / 湖泊 lake / 道路 line / 点 point）→ `VOL.layerVis[kind]=false` 时样式函数返回 null（不绘制）；隐藏选中要素时清空选中

## 矢量与栅格：步骤 1/2 真实数据（在线矢量 + 真实 COG）

数据在 `assets/vrg/`（**Weisshorn（魏斯峰）**，bbox 中心 7.713882, 46.09834）：
- `weisshorn_vectors.geojson` — 16 要素：Valais 州面 + Weisshorn 峰点 + 7 城镇点 + 4 大湖（Le Léman、Lac de Neuchâtel、Thunersee、Brienzersee）+ 3 条单线连续主路（A9 2271 / A12 769 / A21 186 pts，取 east 方向去双线）
- `dem_weisshorn.tif` — Terrarium（~6 m，717×458）；`dem_weisshorn_copernicus.tif`（Copernicus GLO-30，221×98）；`dem_weisshorn_srtm.tif`（SRTM GL1，222×98）—— 步骤2 悬浮 DEM 源按钮可切换，面板数据动态更新
- 步骤2 悬浮复选框「马赛克（不插值）」→ `ImageStatic` 的 `interpolate: false`（最近邻硬边，默认关闭/平滑）
  - **OpenLayers 加载栅格数据时需设 `interpolate: false` 才显示马赛克效果，否则默认双线性平滑插值、显示为渐变效果；且只有像元在屏幕上足够大（如 30m 的 Copernicus/SRTM）才看得出差异——6m 的 Terrarium 像元仅 1px，两种设置看起来一样**
- 步骤2 悬浮复选框「显示像元值」→ 覆盖 canvas 在每个像元中心绘制高程值；按像元屏幕尺寸 ≥40px 的门槛才画（放大后才显示），否则显示提示；maxZoom 提到 24
- 步骤2 悬浮「拉伸」分段按钮（全值域 / 2–98% / 均衡，默认全值域）→ 参考 prjtest：`volCogStats`(p01/p99) + `volCogHistLUT`(256 级均衡 LUT) + `volPaintCog()` 重着色重建 ImageStatic；切换 DEM 后保持
- 中心 `7.713882, 46.09834`；步骤1 fit 到整个 Valais 州、步骤2 fit 到 COG bbox
- **视图投影 EPSG:2056（瑞士斜轴墨卡托 LV95）**（proj4 somerc defs 带 `+over` + `ol.proj.proj4.register` + `setGetPointResolution`）；底图仍为 Esri XYZ（World_Dark_Gray_Base / World_Imagery，源显式 `projection:'EPSG:3857'` + `reprojectionErrorThreshold:0.8`，OL 在 2056 视图下重投影）

代码：
- `volLoadReal()` → fetch GeoJSON → `VOL.realLayer`（点青/线青/面黄铜）；`volLoadCog()` 用 geotiff.js 读 COG
- COG → `getBoundingBox()` → canvas 着色（深绿→青→黄橙）→ `ol.source.ImageStatic`
- 步骤 1 显示 realLayer、步骤 2 显示 cogLayer；合成的 `vecLayer`/`gridLayer` 隐藏
- 步骤 1 面板：`#vrgFeatList` 真实要素列表（点/线/面）
- 步骤 2 面板：`#vrgGiGrid` 768×512、`#vrgGiSize` ~50 m、`#vrgGiCount` 393,216、`#vrgGiElev` 14–115 m
- `renderJson()` 显示真实 GeoJSON

### 坑
- 资源路径是 `assets/vrg/...`（服务 root = gislab 根）
- geotiff.js 的 `getFileDirectory()` 是懒对象，取不到 ModelTransformation → 用 `getBoundingBox()`
- `ImageStatic` 的 `imageExtent` 为 null → OL 内部报 reading '2'
- 网络：OSM/Overpass/raw.githubusercontent 不通；通的是 DataV、Esri、AWS S3、gcore.jsdelivr.net、api.github.com

## 矢量与栅格（步骤 1-2 用 OpenLayers 真实底图）

「矢量与栅格」页的**步骤 1（矢量）和步骤 2（栅格）合并到同一张 OpenLayers 地图**上：

- `ol.Map` + Esri XYZ 底图（**暗灰 / 影像**可切换，右上按钮组 `.vrg-bm`）
- 步骤 1：`ol.source.Vector` 放面 + 6 个顶点（**顶点可拖**，拖完同步坐标列表 / JSON / 坐标浮标）
- 步骤 2：`ol.source.Vector` 放 21×21=441 个像元（内部实心黄、接触半透），顶点隐藏
- 步骤 3/4/5 仍走旧 canvas（`renderMain` 对 step 0/1 直接 return）
- 模型坐标 → 经纬度：`lon = 116.40 + x*0.08`，`lat = 39.90 + y*0.06`（北京）

### 三个坑

1. **`makeBaseLayer` 不在 vrg 的 IIFE 里** → 在 `volInit` 里自己 `mkBase()` 构造 Tile
2. **`setStep` 末尾的 `cv2d.style.visibility='visible'` 会覆盖 OL 显示** →
   `volSetStep(n)` 必须放在 `renderAll()` 之后
3. **`renderMain` 的跳过条件误写成 step 0/1/2** → 步骤 3 黑屏 → 只跳过 0/1

## 常用处理（含 OpenLayers 真 GIS 版）

右上角有 **「演示版 / 真 GIS 版」** 切换按钮（`#cmMode`）：

| 版本 | 实现 | 坐标 | 用途 |
|---|---|---|---|
| **演示版**（默认） | Canvas 2D + 自写几何 | 模型坐标 0..1 | 教学抽象，4 个工具 |
| **真 GIS 版** | **OpenLayers** `ol.Map` + `ol.source.Vector` | 真实经纬度（长沙·湘江）| 底图 + 真实要素 |

### 真 GIS 版做了什么

- `ol.Map` + `makeBaseLayer('dark')`（Dark Gray 底图）
- 4 个要素用 `ol.proj.fromLonLat` 转成 EPSG:3857（**不转会全挤在 0,0 附近**）
- **点击要素选中**（`forEachFeatureAtPixel`）+ 选中样式金色描边
- **DragBox 框选**（`ol.interaction.DragBox`，条件 = 按住 Ctrl 拖）
- 右侧面板切到 OL 专用 pane（`data-pane="ol"`），显示要素数/已选中/选中名

### 切换时要做的事

- 切 OL：`cmoInit()` → `map.updateSize()`、隐藏 canvas、显示 OL pane、清掉工具高亮
- 切演示：隐藏 OL、`renderAll()`、显示当前 `CM.tool` 的 pane

### 坑

1. **忘了投影** → 要素在 3857 下坐标只有 0.001（经度当米用了），全挤在地图原点。
   必须 `ol.proj.fromLonLat([lon, lat])`。

2. **这个 ol.js 没有 `ol.extent.toLonLat`**：调试时要用 `ol.proj.transformExtent(ext, 'EPSG:3857', 'EPSG:4326')`。

3. **演示版的 `CM.tool` 和 OL 的 pane 打架**：切到 OL 时要把 `.cm-tool` 的 `aria-selected` 全清掉，
   否则工具条还亮着但面板是 OL 的。

## 常用处理演示（数据编辑 → 常用处理）

四个工具，OpenLayers + Turf.js + geotiff.js（前者在 vendor 里已有，turf 新加）：

| 工具 | 技术 | 交互 |
|---|---|---|
| **栅格运算** | Canvas ImageData 逐像元 | 选算子（＋－×÷＞）+ 常数滑杆，实时看变化 |
| **栅格掩膜** | 画矩形 → 像素掩膜 | 罩内保留 / 罩外保留，NOData 显示为淡灰网格 |
| **矢量选择** | OL 要素 + 属性表 | 属性筛选（选列/条件/值）+ 空间框选（拖框） |
| **矢量裁剪** | `turf.intersect` | 两个面的交集，青绿色高亮 |

### 内置数据（开箱即用）

- 合成 DEM：64×64，3 个高斯山包 + 噪声，0..1000 米
- 5 个带属性的多边形：林地/耕地/水体/建成区/草地（含 面积、高程、类型）

### 拖入文件

支持 GeoTIFF / GeoJSON / SHP（`GS.ShpIO`），拖到舞台上即可。
GeoTIFF 用 `window.GeoTIFF`（vendor），GeoJSON/SHP 归一化到 0..1 模型坐标。

### 踩的坑

1. **栅格着色范围错**：`colorOfRaster(v, -1e9, 1e9)` 导致全图一片黄绿。
   要先用运算后的实际 min/max 归一化。
2. **裁剪结果为空**：两个面本来就不相交 → `turf.intersect` 返回 null。
   给裁剪工具专门准备一对重叠面（CLIP_A / CLIP_B），不是从选择结果里拿。
3. **切到裁剪工具不触发计算**：`runClip()` 只在点模式按钮时调用。
   在 `setTool` 里补一句 `if (tool === 'clip') runClip()`。
4. **掩膜「罩外保留」统计不更新**：`updateStats` 里 `保留比例` 写死了罩内，
   按 `mask.mode` 区分后才是 21% / 79%。

### 验证

- 栅格运算：mul 结果范围 0–1000；gt 命中像元计数
- 掩膜：罩内 841 / 罩外 3255，保留比例 21% ↔ 79%
- 属性选择：面积>8 → 选中 3 个（林地/耕地/建成区）
- 空间框选：选中 2 个
- 裁剪：交集 5 顶点，青绿 L 形高亮
- 拖入 GeoJSON：2 个要素成功载入
- 9 章节切换全通，QA 0 报错；三端无横向滚动

## 透视投影页的左上悬浮解读（抽屉式）

左上角一个**圆形按钮**（`.pp-drawer-btn`，32px），图标是「虚线框 + 斜箭头」：
收起态箭头朝右下（点开看），展开态箭头朝左上（可收起），两态用 `.pp-ico-out` / `.pp-ico-in` 切换，点一下**向右滑出**面板
（`.pp-drawer` 加 `.is-open`，opacity + translateX 0.18s 过渡）。

- 默认**收起**；**只有再点圆形 ⓘ 按钮才收起**（点画布/平移/旋转都不收起）
- 展开动画：**弹性回弹** `transform-origin: 0 0` + `scale(.9→1)` 曲线
  `cubic-bezier(.34,1.56,.64,1)` 0.34s（过冲约 1.01 再回落）；配 `clip-path`
  `inset(0 100% 0 0)` → `inset(0 0 0 0)` 0.3s easeOut 从按钮边「擦出」
- 内容 **stagger** 逐项浮现：`opacity 0→1 + translateY(7px→0)` .26s，
  `nth-child` 延迟 22ms 递增（.02/.045/.07/…/.195）
- 展开时面板有暖色微光 `box-shadow: 0 8px 24px -10px rgba(226,185,121,.28)`，
  按钮展开态也有 `box-shadow` 光晕
- 括号线 **描线**：`.pp-scope-line { transform: scaleX(0) }` → 步骤链 `.is-open`
  时 `scaleX(1)`（从中心向两边画开，0.32s，延迟 .14s）；窄屏改 `scaleY`
- `aria-expanded` / `aria-label` / `title` 随状态切换
- `prefers-reduced-motion: reduce` 时关掉过渡（只留 opacity 瞬切）
- 面板内部还是原来的解读内容（含步骤链 + 括号）
- 窄屏（≤760px）按钮 + 面板都在 `top:12px; left:12px; right:64px`，面板 flex:1
- ⚠️ 2026-12-22 起「操作说明」弹层与「沉浸模式」按钮已整体删除（详见下方「外壳 float-ops」）

## 透视投影页的左上悬浮解读

在「02 地理坐标与投影坐标 → 透视投影」页左上角加了一块**半透明悬浮解读**：

> **光源把球面上的每一点（比如 P′）映到切平面上（比如 P）——国界线就是这么来的**
> 投影的本质：**(x, y) = f(λ, φ)**，把经纬度化为平面坐标  ⓘ
>    ┌ (λ, φ) 经纬度 → (X, Y, Z) 空间直角坐标 → (x, y) 平面坐标 ┐  （点 ⓘ 展开）
> 透视投影适合用来理解投影，实际制图中并不常用。

- `.pp-anchor`（`pointer-events:none` 不挡操作）
- 第四行 `.pp-anchor-note` 用 `border-top` 隔开
- 公式行 `.pp-anchor-formula` 里有个 **ⓘ 按钮** `#ppFExpand`
  → 点击展开/收起 `#ppSteps`（`.is-open` class + `opacity` 0.16s 过渡）
  → 3 段步骤链：`(λ, φ)` → `(X, Y, Z)` → `(x, y)`，各带中文标签
- 桌面横向（grid 5 列），窄屏（≤620px）**竖向**（单列），箭头转 90°
- 窄屏 `.pp-anchor` 的 right 改 `64px` 给竖向工具条让位（否则 ⓘ 被挡）

### 投影函数作用范围括号

步骤链下方加了范围括号，**标在 `(X, Y, Z) → (x, y)` 这一步**：

```
 (λ, φ)    →    (X, Y, Z)    →    (x, y)
  经纬度        空间直角坐标        平面坐标
          └—— 投影函数作用在这一步 ——┘
```

- `.pp-scope` 用 grid `grid-column: 3 / -1` 跨 `(X,Y,Z)`→`(x,y)`，
  再由 JS `alignScope()` **按文字外缘**设 `--scope-l/--scope-r`（正 margin 收缩）：
  实测 scope 左 489 = `(X,Y,Z)` 文字左缘、右 670 = `(x,y)` 文字右缘
- 窄屏（≤620px）跳过 alignScope（竖向布局，括号自己居中）
- 括号用两条 `1px` 直线 + 两端 `::before/::after` 竖钩
- 第二个箭头 `.pp-arrow-proj` 用黄铜色（强调"这一步"）
- 窄屏括号改竖向（`flex-direction: column`）
- 跟着 `.pp-steps.is-open` 一起展开/收起

### 窄屏

`@media (max-width: 760px)`：解读从 `top:14px;left:18px` 挪到
`top:12px; left:12px; right:64px`。

### 外壳 float-ops（2026-12-22 精简）

原 `#float-ops` 三个按钮（打开目录 / 操作说明 / 沉浸模式）→ **只剩 `#nav-toggle`「打开目录」**：
- 删除了 `#help-pop` 操作说明弹层（只有 projection 一段，其它页是空弹层）、`#cAnchor` 显示解读开关（`--pp-anchor-off`、`localStorage["gislab.anchor"]`）、
  `#help-toggle` / `#help-close` / `setHelp` 逻辑
- 删除了沉浸模式：`#immersive-toggle`、`#immersive-exit`、`setImmersive`、`body.immersive*` 全部 CSS、`#immersive` 哈希入口
- 连带删除 `.stage-hint` / `#stageHint`（只在沉浸模式下显示）、`body.immersive .float-ops` 规则

## 空间关系演示（空间分析 → 空间关系）

**DE-9IM 九交模型**交互：两个多边形 A/B，各自拆成内部(I)/边界(B)/外部(E)，
3×3 矩阵实时显示两两相交的维数（2=面, 1=线, 0=点, -1=空）。

纯前端内联（无外部依赖），几何自己算：

| 能力 | 实现 |
|---|---|
| 点是否在多边形内 | 射线法 `ptInPoly` |
| 交集面积 | Sutherland–Hodgman `clipPoly` |
| 共享边界 | `hasSharedEdge`（平行+共线+重叠） |
| 边界距离 | `polyPolyDist`（点-线段距离最小值） |

### 交互

- **4 个预设**：重叠 / 相接 / 包含 / 相离
- **拖动 B** 移动整体，或拖任意**顶点**改形 → 矩阵实时重算
- **点击矩阵格子** → 左侧画布高亮对应交集区域
- 拖动后自动清掉预设高亮（表示已自定义）

### 四个坑

1. **Sutherland–Hodgman 的 side 符号**：clip 多边形是逆时针 → 内侧在左边 →
   叉积 `> 0`，我一开始写成 `<= 0` 导致交集面积为 0。
2. **`hasSharedEdge` 只判叉积不为 0** → 平行但不共线的边（A 顶边 vs B 底边）
   被误判成共享边。必须再验证 `b1` 在 `a1-a2` 直线上。
3. **`inside === A.length` 把两个方向混在一起**：`inside` 统计了「A 顶点在 B 内」
   +「B 顶点在 A 内」的总数，B 在 A 里时也等于 4 → 误判「A 在 B 内」。
   改成分别算 `A_in_B` / `B_in_A`。
4. **float-ops 挡住预设按钮** → `.sr-head` 加 `padding-right: 150px`。

### 验证

- 4 个预设矩阵：overlap `212101212` / touch `112111212` / contain `2121F1FF2` / disjoint `FF2FF1212`
- 拖 B 出 A：包含 → 相离，预设高亮自动清空
- 8 章节切换全通，QA 报错无
- PC / 手机端无横向滚动

## 栅格编辑演示（数据编辑 → 栅格编辑）

内嵌 `assets/rs-edit/index.html`（640KB 单文件，自包含 geotiff.js + wasm）。

左上角「展开/收拢」说明抽屉：`#reDrawer`（`.re-drawer` 同 ls-drawer 规格）放在**主页面** `#reBody` 内（iframe 外层、`#reLoading` 之前，z:7 压在 iframe 上）；文案：「栅格编辑是对像元值的修改，如重分类、滑动窗口运算、重采样、裁剪与掩膜。」；绑定在 `reInit()` 的 `reLoad()` 之前；窄屏断点 700px。

来源：`rasteredit/栅格编辑实验室.html`，原样拷贝，**没改一行**——它本身就是深色主题
（`#14161a` + `#f0b35a` 黄铜），和 GISLab 一致。

**功能**：载入 GeoTIFF / 内置 demo → 波段统计 → 整波段四则运算 → 局部 AOI 像元编辑 →
撤销重做 → 导出 GeoTIFF。支持 8/16/32 位 int/float、自动识别 NoData。

### 接入要点

- iframe 加载（和 rs-pixel/rs-cube 同套路），进视图才加载
- 加路由 `rs-edit/` 到 `export_service.py`
- **`.re-body` 顶部要留 `margin-top: 62px`**：float-ops 是 fixed 右上角（38px 高），
  而这个 iframe 从 `top: 13` 开始会盖住「打开/演示数据」按钮。
  （遥感影像不重叠是因为它上面有 63px 的切换标签栏顶着）

### 验证

- 侧栏顺序：矢量编辑 → **栅格编辑** → 几何校正 ✓
- demo-dem.tif 载入成功（64×64、int16、EPSG:4326）
- 7 个章节切换全通，QA 0 报错
- PC / 手机端无横向滚动

## 矢量与栅格演示（数据获取与生成 → 矢量与栅格）

**四步学习**，让小白理解「矢量是坐标序列、栅格是一格一值、两者怎么转换、代价是什么」。

| 步骤 | 内容 | 核心交互 |
|---|---|---|
| 1 矢量 | 一个面 = 一串坐标 | 拖动顶点 → 坐标实时跳动 + JSON 预览 |
| 2 栅格 | 一格一值 | 点格子 → 放大看「连续地表被压成一个数」 |
| 3 栅格化 | 同一片地两种烧录 | 切换中心规则 / 全接触规则，看多糊了半格 |

> 2026-12 更新：核密度（KDE）也换成加州地震目录（`assets/analysis/CA_earthquakes.min.json`）+ 加州县界
> `assets/analysis/ca_counties.geojson`；控件 `#ssKdeR`（10/25/50/100 km）、`#ssKdeMagMin`、`#ssKdeWeight`（默认按 10^(M−4) 震级加权）、
> `#ssKdePoi`；读数含 总权重 / 震级≥5 事件 / 最高权重占比；图例随加权切换「能量释放密度 / 事件密度」。
>
> 2026-12 更新：方向分布（SDE）已换成**多伦多命案** —— 数据加载 `DIR_DATA_URLS`：
> **优先 OSS `https://gislab.oss-cn-shanghai.aliyuncs.com/toronto_homicides.json`（公共读 + CORS 已开），失败回退本地 `assets/analysis/toronto_homicides.json`**；
> `dirLoadNext()` 逐个尝试，状态栏失败文案同步改「OSS 与本地文件都读不到」→ `assets/analysis/toronto_homicides.json`
> （Toronto Police open data，1553 条受害者记录 → 按「案件」口径 event_id+日期+坐标 去重后 **1460 起**，2004–2026）。
> 年代段 `DIR_SEGS`：**2005–2009 / 2010–2014 / 2015–2019 / 2020–2024**（各 346/274/341/367 起）；
> 按钮 `#ssDirSeg`（全部 + 四段 = 高亮段）、标准差层级 `#ssDirSigBtns`（1σ/2σ/3σ，`DIRO.sig`）；
> **投影**：SDE 在 **UTM 17N（EPSG:32617，`UTM17.fwd/inv`）** 上算（单位 km，北向 +Y），地图仍 Web 墨卡托显示，
> 椭圆采样 `dirEllipseLonLat` 用 UTM 坐标→经纬度→地图往返；椭圆方向角 `az = 90 − θ·deg`（数学角→北顺时针方位角）。
> 四段中心按时间顺序用金色折线 + 箭头相连（`dirArrow`），中心点彼此只差数像素 → 标签按圆周 4 斜向（`labelDirs`）+
> 引线铺开；全部模式高亮全部椭圆（不画总椭圆）、四段中心小点 + 总体中心大金点；
> 读数含 段名/起数/平均中心/长短半轴（按 σ 缩放）/方向角/长宽比 + 四段速览表 `.ss-dir-tbl`；
> 点云按 `HOMICIDE_TYPE` 着色；`window.__DIR__()` 导出调试数值；`window.__SS__.sdeParams` 旧函数仅保留兼容。
> 数据口径注意：2026 年只到 9 月（27 起，未纳入）；2025 年 45 起（偏低但完整）；同一 `EVENT_UNIQUE_ID` 多行 = 多人受害，
> 不能按「完全重复」删；`GO-2018104863` 这组 ID 跨 2010–2017 多处，三元组去重保留 7 条（不误吞）。
>
> 2026-12 更新：克里金页（ana-krig）**只保留旧金山湾区雨量**（其余 iowa / ukno2 / meuse / jura / madison 五套已删除，数据文件同时移除）。
> - `assets/analysis/krig_sfbay.json`（旧金山湾区 9 县 450 个雨量站年均降水量，英寸，19–94，均值 41.1；
>   由 PyGIS 插值教程 `sf_bay_rainfall` / `sf_bay_counties` 两个 WGS84 shapefile 经 ogr2ogr 导出，
>   县界 41 个环 Douglas-Peucker 抽稀 0.003° 后存为 `rings:[[sign,[[lon,lat],…]],…]`）。
> - 经纬度数据，以视野中心等距平面 km 计算；参数：变程默认 25 km（滑杆 5–80）、块金 0（0–500）、球状模型、基台 500；
>   `sfInRings(lon,lat,rings)` 射线法（even-odd，含洞）按 9 县轮廓裁剪插值面，绑定时描 9 县金色边界；
>   `view.center [-122.33,37.85]` z8.3。侧栏只有：渲染（Canvas / OL 图层）、模型、变程、块金、读数、说明；
>   没有「数据源」切换行、没有「插值范围」行（madison 专属，已删）。
> - **右下角「图层」按钮** `#ssKrigLy`（控件栈内；面板 3 个复选框：插值图层 interp / 研究区边界 bound / 站点 pts，状态 `KRIGO.show`），
>   关 interp 时跳过网格计算、关 bound 不描金线、关 pts 不画白点；图例 `#ssKrigLegend` 随 interp 淡出（opacity .28）；点外部 / Esc 收起。
> - 克里金页控件栈同时有底图切换 `.ss-bm[data-ssbm="ssKrigMap"]`（在图层按钮上方；`.ss-bm + .ss-ly .ss-ly-toggle` 底部圆角）。
> - **渲染方式**切换（侧栏 `#ssKrigEng` + 控件栈快切 `#ssKrigEngStack`（三角+圆点图标，单选面板），双向同步；`KRIGO.eng`）：
>   默认叠加 canvas（`krigDraw`→`krigPaintGrid`，5px 步长逐格预测→离屏着色→9 县裁剪→描边→白点）；
>   可切**真正的 OL 图层**（`krigDrawOL`）：挂 3 个 OL 层到 `ssKrigMap` —— `interp`（`ol.layer.Image` + `ol.source.ImageStatic`，
>   url 为本次栅格 canvas 的 dataURL，每次换新源；zIndex 8）、`bound`（Vector，9 县 GeoJSON 金线，z9）、`pts`（Vector 圆点，z10）。
>   `krigOlRasterFast` 生成「视野栅格」（粗格 step 5px + 高梯度自适应细分 fr=2；映射/掩膜缓存 `_olMapCache`、
>   预测缓存 `_olCache`，键含 源|a|model|c0|sill|视野|尺寸|迭代号 `_olIt`）；视野小幅变化（<2000 单位）只 `setImageExtent`，
>   `moveend` 再重算。图层显隐仍走 `KRIGO.show`（`setVisible`）。性能：OL 首算 ~1.2s。
>   图标语义：底图=叠层、图层=四宫格、渲染=三角+圆点（`is-ol` 时点亮 brass）。
> - 调试导出 `window.__KRIG__ = { srcs, state, predict }`
>
> 2026-12 更新：LISA 页面换成真实数据 + **双数据源切换**（`#ssLisaSrc`：芝加哥 / 英国脱欧，`LISA_SRC` 表）：
> - 芝加哥 `assets/analysis/community_crime_2025.geojson`（77 个 Community Area，`total`/`violent`，视野 (-87.74, 41.84) z10.4）
> - 英国 `assets/analysis/uk_brexit_lad.geojson`（380 个 LAD，由 `local_authority_districts.geojson` 391 区 ×
>   `brexit_vote.csv` 按 `lad16cd=Area_Code` 合并，去掉无投票数据的 11 个北爱尔兰区与 GI/N92000002 两个代码；
>   字段 `name/code/region/leave_pct/remain_pct/turnout/electorate/remain/leave/cx/cy`；指标 `leave_pct`/`remain_pct`；
>   视野 (-2.6, 54.2) z5.4）。注意：脱欧投票是 2016 年，与 2025 芝加哥不是同期，别混读。
> - 指标按钮 `#ssLisaVar` 按数据源动态重建（`lisaBuildVars`）；Queen/Rook 邻接按 `src|varGroup|nb` 缓存（英国 380 多边形首次邻接 ~1s，
>   切指标不再重算）；默认全部显示（不显著淡色），勾「只显示显著」按 p<0.05 过滤。
> - 英国数据校验：380 区、938 条 Queen 邻接边、6 个无邻居（Isles of Scilly/Orkney/Shetland + 小岛）、7 个连通分量；
>   脱欧 % 均值 53.1%；显著 p<0.05 共 73 个（HH 30 / LL 43）。
| 4 代价 | 格网越细代价越大 | 格边长滑杆 + 最近邻/双线性重采样对比 |
| 5 等高线 | 水平面切山体，交线投到平面 | **三维（Three.js iframe）**：切面数量/等高距/高度/显示开关 |

### 纯前端，不依赖任何数据源

整个演示是内联在 `index.html` 里的（没有 iframe、没有 fetch），
几何算法从 `rastervecortest` 搬过来：`area`（鞋带）、`pointInPoly`（射线法）、
`segDist`（线段距离）、`cellRel`（格与多边形关系）、`rasterize`。

四步共用同一个 L 形多边形，共享 `V.poly`。

### 步骤 5 的三维版（Three.js iframe）

**2D 降级 + 3D 优先** 的双轨：

| 环境 | 走什么 |
|---|---|
| http（服务托管） | iframe 加载 `assets/rs-contour/`，**隐藏外层 2D 面板**，全屏交给 iframe |
| file:// | 退回 2D Canvas 版，顶部显示引导卡片 |

**为什么用 iframe**：Three.js 是 ES module，`file://` 下加载不了。和 rs-cube 同一套路。

### 页面结构（assets/rs-contour/）

- `index.html` — 左舞台（canvas + 高程刻度轴）+ 右控制面板
- `css/app.css` — 深色 + brass，和 gislab 一致
- `js/app.js` — 全部逻辑（约 500 行）

**复用 rs-cube 的 vendor**（`../../rs-cube/vendor/three.module.js`），不复制 670KB。

### 真实感地形（2026-12-15 改）

DEM 从「几个光滑高斯山包」升级为**分形山地**：

| 手法 | 作用 |
|---|---|
| 指数衰减山体（`exp(-r/s)`） | 山顶尖、山坡陡 |
| **ridged noise**（`1-|2n-1|` 平方） | 真实山地的山脊与沟谷 |
| fbm 细节 + 高频微沟 | 粗糙度 |
| **高程分带着色** | 低地深绿(植被) → 灌丛 → 裸土 → 岩石 → 高山裸岩 → 雪 |
| 光照：环境 0.55 + 主光 1.15 + 补光 | 山坡明暗对比 |

### 底面平面（默认开启）

像参考图那样：山体下方有一个**隔开**的平面，四角用**虚线垂线**连下来，
平面上画所有等高线（当前高度那条金色）。

- 底面 y=-0.62（山体盒子底部 -0.05），尺寸 1.10
- `LineDashedMaterial` + `computeLineDistances()` 做虚线
- 相机 HOME 拉远到 (2.15, 2.15, 2.15)，target (0,-0.30,0) 才看得到底面

### 关键实现

| 部分 | 做法 |
|---|---|
| DEM | 96×96，4 个高斯山包 + 噪声，内联 |
| 地形 | `BufferGeometry` 顶点置高 + 顶点色（jet 变体）|
| 切平面 | `PlaneGeometry(1.06)` + `MeshBasicMaterial({transparent, depthWrite:false})` |
| 等高线 | Marching Squares → `BufferGeometry` 线段，`depthTest:false` 浮在平面上 |
| 刻度轴 | HTML 标签 + 投影 `Vector3.project(camera)` 实时定位，带斜线连接 |
| 底面投影 | 与地形同尺寸、同 x/z，y=-0.075 贴合山体下方 |

### 五个坑

1. **服务没重启**：改完 `export_service.py` 路由后忘了重启，rs-contour 全 404。
2. **3D iframe 加载后外层 2D 面板仍显示** → 两套面板重叠。
   进入步骤 5 且 http 时要 `display:none` 隐藏 `.vrg-panel`，并把 grid 改 `1fr`。
3. **切平面遮住等高线** → 等高线 `depthTest:false` 才能浮在透明面上。
4. **底面投影与山体对不齐** → 底面 `PlaneGeometry` 用 1.04 而不是 1.18，位置 y=-0.075（贴合）
   而不是 -0.62（太远被相机裁掉）。
5. **多切面时当前层没和滑杆联动** → 只让"离滑杆最近的那层"用 `curLevel`，其余均分。

### 验证

- 切面 1/3/5/7 正常；等高距 4 档；高度滑杆联动
- 底面投影（ckBase）开关正常
- 五步切换 + 6 章节切换全通，QA 0 报错

### 步骤 5：DEM → 等高线（Marching Squares）

- **合成 DEM**：4 个高斯山包 + 轻噪声，48×48，内联在 JS 里（不依赖任何外部文件）
- **Marching Squares**：逐格比较 4 角高程与切面高度，16 种情况插值连线段
- **渲染**：等轴测投影（`isoPoint`）画 3D 山体 + 高程着色（jet 变体）
  - 白色高亮线 = 当前切面高度的等高线（随滑杆上下移动）
  - 底面等高线用**同一个 isoPoint 变换**（z=0）投影，才和山体对齐
  - 橙色高亮 = 离当前切面最近的那一条
- **三个控制**：切面高度（0..100）、等高距（4 档 750/375/225/150 m）、压成平面

#### 坑

1. **底面投影起初用了另一套等轴测缩放（bsize ≠ size）**，导致等高线和山体错位。
   必须用同一组 `ox,oy,size`，只换基准点。
2. **`contourInterval()` 里 `V.intervalIdx || 2`** 把 0 当假值吞了 → 滑杆拉到 0
   仍显示档位 2。改成 typeof 判断。
3. **「压成平面」后画布上半片空白**：底面固定在 `H*0.30` 偏移处。
   压平后中心移到 `H*0.50` 并放大到 0.78。

### 踩的坑

1. **float-ops 挡住第 4 个步骤按钮**。这个全局悬浮条固定在右上角（1300~1440），
   顶栏要 `margin-right: 148px` 才能避开。光加 `padding-right` 没用，
   因为 `.vrg-step-line { flex: 1 }` 会把按钮推到最右。
2. **格线太淡、烧录格连成一片**，看不出「一格一格」。解决：给格子留 1px 缝，
   内部实心、仅接触半透明，一格一格才看得见。
3. **重采样滑杆方向写反**：`resIdx` 越大格边长应该越小、格数应该越多，
   原来写成 `21 + (50-resIdx)/50*30` 导致拉到最右反而格数变 5。
4. **滑杆默认值与显示文字不一致**：HTML 写 `value=50` 显示 30m，
   但公式算出 24m。改成线性分档 `[120,90,60,30,15,5]` 后 50 正好是 30。

### 验证

- 拖动顶点：坐标 116.422400 → 116.429367，列表同步
- 四步切换正常，锚点文案随步骤变
- 规则切换：中心 86 格 / 全接触 101 格，半透明边缘格可见
- 滑杆 0→120m、50→30m、100→5m，格数 441→2601
- 三端布局正常（手机步骤换行、面板下沉）
- 章节切换 6 个全通，QA 0 报错

## 遥感影像演示（数据获取与生成 → 遥感影像）

**同一份数据的两种看法**，用 iframe 内嵌两个独立应用，顶部切换：

左上角「展开/收拢」说明抽屉：`#rsDrawer`（`.rs-drawer` 同 ls-drawer 规格）放在 **`#rsBody` 内容区内**（不放 rs-stage 顶层——顶部 rs-switch 两个大 tab 会盖住按钮）；面板类名用 `.rs-note-panel`（`rs-note` 已被底部说明条占用）。
文案：「遥感影像以栅格记录地表电磁辐射信息，具有四个指标：①空间分辨率指单个像元对应的实际地面大小，以长度为单位（如 30 m）；②时间分辨率指获取同一区域影像的周期，以时间为单位（如 16 天）；③光谱分辨率指波段之间能分辨的最小波长间隔，常以微米（μm）或波段数量表示；④辐射分辨率指影像区分电磁辐射强度差异的能力，以量化位数表示（如 8 bit 对应 256 个灰度级）。」
交互在模块 `bind()` 末尾：`rsDrawerBtn` click → toggle `is-open` + aria-expanded。

| 视角 | 来源 | 技术 | 体积 |
|---|---|---|---|
| 像素视角 | `spectrumtest` | 单文件，内嵌 d3 + 数据 | 732KB |
| 数据立方 | `spectrumtest1` | Three.js + ES module + fetch | 808KB（不含体数据） |

### 为什么用 iframe 而不是内联

两个应用各自带 d3 / Three.js，都往 `window` 上挂东西。主页面已经有
`GS`、`ol`、`maplibregl`，直接内联必然冲突。iframe 天然隔离。

代价是读不到父页面的主题，所以两个子页面都被改成**强制深色**（原本跟随系统）。

### 体数据怎么办（关键决策）

`cube.bin` 6.3MB，且立方体用 `fetch` 加载——**`file://` 下必然失败**。

分层策略：

| 场景 | 结果 |
|---|---|
| 服务托管（`start.vbs`） | 两个视角都可用 |
| `file://` 直接双击 | 像素视角可用；立方体显示引导卡片 |
| 发布到市场 | 体数据走 OSS，页面设 `window.RS_CUBE_BASE` |

代码里已经做好判断：

```js
if (mode === 'cube' && !isHttp()) { 显示引导卡片 }
```

CI/打包时排除 `cube.bin`（见 `.gitignore`），技能包只多 1.5MB。

### 换 OSS 地址

发布前把 `assets/rs-cube/js/app.js` 里的 `dataBase()` 用到 `window.RS_CUBE_BASE`，
或者在宿主页里设：

```js
window.RS_CUBE_BASE = 'https://your-bucket.oss-cn-xxx.aliyuncs.com/rs-cube/'
```

留空 = 用本地 `./data/`（开发与离线）。

### 实现踩的坑

1. **服务托管 `.html` 必须给 `Content-Type: text/html`**。我一开始漏了，
   被当成 `application/octet-stream` → iframe 里是空文档、`onload` 也不触发，
   表现为「一直正在载入」。这个坑很隐蔽，因为 curl 看内容完全正常。
2. **iframe 的 `onload` 要在设 `src` 之前赋**（我是先赋 onload 再赋 src，没问题；
   但如果反过来在某些浏览器会漏掉首次 load）。
3. **子页面主题**：`spectrum.html` 原本是 `@media (prefers-color-scheme:dark)`，
   iframe 里跟随系统而不是父页 → 强制写死深色，配色向 GISLab 的 brass 靠拢。
4. **3D 视口白底**：`.stage` 的径向渐变是白的，JS 里没有 setClearColor，
   真凶是 CSS 不是 Three.js。
5. **散点图默认太小**：`CAM = { zoom: 1 }` 是按窄容器设计的，
   嵌入宽容器后要调到 1.4。

### 验证

- 服务托管下两个视角都载入成功（像素 743KB DOM / 立方体 6.7KB DOM）
- 深色统一：两个子页面 body 背景 `rgb(11,15,18)`，与 GISLab 一致
- 手机端切换堆叠为上下两栏，无横向滚动
- 章节切换：遥感影像 / Landsat / 矢量编辑 / 几何校正 / 版式与图例 全部正常
- QA 8 项 0 报错

## 几何校正演示（数据编辑 → 几何校正）

**GeoRegistration：双图采点 → 实时解算 RMS → 输出校正成果**。

### 架构：引擎复用 + UI 重写

引擎来自 `geo-registration-studio` 技能，完整搬入 `assets/landsat/geo-engine.js`（2434 行，100KB）：

| 模块 | 职责 |
|---|---|
| `GS.Core` | 数值格式化、长度单位换算 |
| `GS.Math` | 最小二乘、一/二/三阶多项式、薄板样条 TPS、残差与精度评定 |
| `GS.CRS` | WKT/EPSG 解析、坐标转换 |
| `GS.RasterIO` | 影像解码（PNG/JPG/GeoTIFF） |
| `GS.Geo` | GeoTIFF 地理参考读写 |
| `GS.VectorIO` / `GS.ShpIO` | GeoJSON / Shapefile 读写、模型套用 |
| `GS.Resample` | 反算重采样（最近邻/双线性/三次卷积） |

原技能自带的 2284 行 UI（`11-ui.js`）**不用**，按 GIS Lab 设计语言重写。

### 三方库（必须打包，不能用 CDN）

| 库 | 大小 | 用途 |
|---|---|---|
| `shp.js` | 98KB | Shapefile 解析（UMD，挂 `window.shp`） |
| `geotiff.js` | 538KB | GeoTIFF 读（`GeoTIFF.fromArrayBuffer`） |
| `proj4.js` | 133KB | 坐标转换 |

都在 `assets/landsat/vendor/`，vendor 总计 2.9MB。

### 界面

- **上下可拖拽分区**（`geoDrag`，26%–84%，支持方向键），比例存 `G.splitPct`
- **上半区**：双图（待校正橙 `#f0b775` / 参考青 `#7fd1e8`，共用 `G.view` 天然联动）
  或叠加模式（透明度滑杆 + A/B 闪烁对比）
- **载入**：拖放（自动判槽位、SHP 整组一起收），或点画面上方的 **「+ 待校正」/「+ 参考」**

### 载入入口演进（改了两轮，最终定稿）

| 版本 | 形态 | 问题 |
|---|---|---|
| v1 | 工具栏 `+` 弹四入口菜单 | 太啰嗦，还要用户自己分辨「待校正影像/参考矢量」 |
| v2 | 标签下拉，影像/矢量二选一 | 多一步点击，仍要用户判断类型 |
| **v3（定稿）** | **「+ 待校正」「+ 参考」，一点直接开文件框** | 一个入口走天下 |

**类型按扩展名自动判断**（`accept` 全写进去，`.shp/.dbf/.shx/.prj/.zip` 走 ShpIO，
其余交 `loadFile` 分流）。用户不需要先声明「我要加载影像还是矢量」。

**“+” 图标放在文字前面**，明确传达“这里可以添加数据”。
工具栏上的 `+` 已删除（功能已由标签承接，留着会造成两个入口）。

### 工具条 tooltip 方向

全局 `.tip` 是向左展开的（给贴右缘的面板用），几何校正的工具条贴**左缘**，
必须覆盖成向右展开，否则 tooltip 会飞出画布外：

```css
.geo-tools .tip::after { right: auto; left: calc(100% + 9px); }
```
- **采点**：左图点一次 → 右图点同一地物 = 一个 GCP；也可手输坐标
- **下半区**：GCP 表（残差染色 >8% 黄、>20% 红）+ 参数（模型/重采样/点位精度）
- **输出**：三路自动分流
  - 仅矢量 → `rectified-vector.geojson`
  - 影像 → `georectified-result.zip`（PNG + GeoTIFF + control-points.csv）
  - 无控制点 → 按钮保持 disabled（不弹错误）

### 重采样管线（关键）

`GS.Resample.run` 的签名容易踩坑：

```js
R.run({ plan, model, method, gray, w, h, onProgress })  // → Promise<{data,w,h,holes,ms}>
```

- 参数必须是**对象**，不是 `run(plan)`
- 返回 **Promise**，不是同步结果
- 结果是**灰度 Uint8Array + 宽高**，不是 canvas
- `gray` 要自己传 `GS.RasterIO.gray(raster)`

完整链路（复刻参考工程 `buildOutputs`）：

```
plan(raster, model) → gray → run({...}) → ImageData → canvas
→ Pack.canvasPNG(cv) → PNG 字节
→ Geo.writeGeoTIFF({width,height,data,...}) → TIFF
→ Pack.zip([png, tif, csv]) → 一次下载
```

**用 zip 而不是连续触发两次下载**：浏览器会拦截多文件下载。

### 彩色重采样（引擎外补充）

引擎 `run` 只做单通道灰度，彩色原图会丢颜色。`runColorResample()` 在引擎**外部**实现：

- 逐输出像元 `model.inv(X,Y)` 逆映射回原图取 RGB，支持 nearest/bilinear
- `grabRGB()` 先检测真彩色（三通道差异 >6 的采样点 ≥3 个），纯灰度退回引擎原管线
- GeoTIFF 仍写单通道：彩色先按 `0.299/0.587/0.114` 转灰度

**不需要任何长驻服务**——投影向导要服务是因为它用 GDAL 做重投影，
几何校正的数学与编解码这个引擎全在浏览器里。

### 关键坑

1. **`ShpIO.read` 返回 `{ fc, crs, crsSource, ... }` 不是裸 FeatureCollection**，
   必须取 `res.fc`，否则 `Cannot read properties of undefined`。
2. **SHP 必须带 `.prj`**：缺 `.prj` 时 `normalize` 内部会抛错。拖放时要一次收齐
   `.shp/.dbf/.shx/.prj`（或整个 `.zip`）。
3. **`hidden` 属性会被 `display:flex` 覆盖**：`.geo-stage [hidden]{display:none!important}`
   必须显式写，否则叠加面板与双图会同时显示。
4. **视图路由要按 `data-sub` 精确匹配**：同一 `data-demo` 下多个 live 演示时，
   未声明 `data-sub` 的视图（如投影演示）必须按 `data-demo` 兜底，否则初始页面全空。
5. **归一化坐标的残差要换单位**：0..1 空间里没有物理单位，用「占全图百分比」显示；
   有 bbox 时按内容范围换算成经纬度/米。
6. **GCP 表要显示各自图面的真实坐标**：`toWorld(G.src, ...)` 而不是 `toWorld(g.src, ...)`
   （后者传的是坐标数组，会退化成归一化值）。

### GeoJSON 输出的坐标系问题（重要，QGIS 用户必踩）

**症状**：导出的 `rectified-vector.geojson` 拖进 QGIS，**属性表有、地图上看不见**。

**原因链**：
1. 数据是投影坐标（米，如 X≈-4460639），而 RFC 7946 规定 GeoJSON **默认按 WGS84
   经纬度**解释 → QGIS 把 -4460639 当经度，图层跑到地球外几十万圈
2. 我早期还把内部用的 `_bbox` 写进了文件（不是规范成员）
3. `attachVec` 没接收 `ShpIO` 返回的 `crs`，坐标系信息一路丢到底

**修法**（`buildGeoJSON()`）：

| 情况 | 写法 |
|---|---|
| 有 EPSG 且是投影坐标 | `crs: {type:'name', properties:{name:'EPSG:4526'}}` |
| **自定义投影（无 AUTHORITY 码）** | **`crs.name` 直接写完整 WKT** |
| 经纬度 | **不写** `crs`（默认就是 WGS84，写了多余） |

第二种是关键：`ProjWiz_Custom_Albers` 这类自定义投影推不出 EPSG，但 WKT 本身
足够让 GDAL/QGIS 正确解释。实测 `ogrinfo` 能解析成
`PROJCRS["ProjWiz_Custom_Albers", ...]`。

**注意**：RFC 7946 已删除 `crs` 成员（2008 版有），但 GDAL/QGIS/ArcGIS 仍读它。
在「严格合规」和「能被 QGIS 正确打开」之间，我选后者——教学场景下打不开就是废纸。

### 属性中文乱码排查结论

用户报 `NAME` 显示 `������`。查 `.dbf` 原始字节发现是 `\xef\xbf\xbd`（UTF-8 的
U+FFFD 替换字符），说明**源 SHP 在生成时就已损坏**，不是解码问题。
（三种编码 UTF-8 / GBK / 936 解出来都一样，因为字节本身就是替换符。）

### 控制点必须存世界坐标（架构性修正）

**症状**：Albers 投影（米）数据，控制点残差却显示 `1.2 mm`；点「校正输出」结果看起来没变。

**根因**：`pick()` 里把点击位置算成**归一化坐标（0~1）**就直接存进 GCP 了。

`nx = (clientX - vr.x) / vr.w` —— 这是「在图上的相对位置」，不是地图坐标。
后果连锁：

1. **残差无量纲**：模型在 0~1 空间拟合，残差也就 0.00x 量级。
   `GS.Core.len(v, 'm')` 看到 `v < 0.01` 就输出 `(v*1000).toFixed(1) + ' mm'`
   → 于是 0.0000012 被显示成「1.2 mm」，看着像是毫米级精度，其实是假的。
2. **校正模型错位**：模型建立在「0~1 空间」，真实坐标（百万级米）进去后
   映射完全不合理，输出看起来「没变化」。

**修法**：采点那一刻就转成世界坐标。

```js
var world = toWorld(side === 'src' ? G.src : G.ref, nx, ny);
G.gcps.push({ src: worldA, dst: worldB });   // 存米/度，不存 0~1
```

绘制时再用 `toNorm()` 转回来（`toWorld` 的逆运算）。手输坐标本来就是世界坐标，
直接用不再归一化。

**验证**（abc.shp，自定义 Albers，bbox 4.8M×4.0M 米）：
- 残差从假 `1.2 mm` → 真实 `2.383 km`（测试点故意偏 2.4km）
- 首点 `[-732098.63, 865354.64]` → `[-725415.56, 859143.28]`，位移 9.1km，
  与控制点偏移量级吻合

### 内置示例

`loadDemo()` 生成一对虚构矢量：参考层是干净地物，待校正层施加上**平移 + 旋转 + 缩放**
（`dx=0.055, dy=-0.042, rot=0.035, sc=1.012`），用户点「载入示例数据」即可开玩。

## 导出：双通道（这是用户反馈最多的地方）

**问题现象**：点「校正输出」没反应，没有文件落盘。

**根因**：预览面板用 `<iframe>` 加载页面，若没开 `allow-downloads`，
`<a download>.click()` 会被**静默拦截**——不报错、不弹窗、什么都没有。
（CSP 这边其实放行了 `blob:`，所以我最初的 `<a download>` 写法本身没错，
是 sandbox 属性挡的，页面侧无法绕过。）

**结论：不需要长驻服务也能用，但要落盘到指定文件夹就需要一个小服务。**

### 双通道设计

```
点「校正输出」
   ├ 有服务 + 选了目录 → POST /save 字节 → 直接写进那个文件夹
   └ 否则            → <a download> 浏览器下载（可能被拦，状态栏会提示）
```

界面上是「输出位置」一行：显示「浏览器下载」或「…/某/目录」。

### 本地服务 `scripts/export_service.py`

**只做落盘，不做任何 GIS 计算**——数学、重采样、编解码全在浏览器。

| 接口 | 作用 |
|---|---|
| `GET /ping` | 探测（前端启动时静默探测，失败就降级） |
| `GET /` | 托管页面本身（服务与页面同生共死） |
| `GET /landsat/*` | 托管 vendor 脚本（http 下相对路径会 404，必须提供） |
| `GET /list?path=` | 目录内容，给页面里的目录浏览器用 |
| `POST /save?dir=&name=` | 写文件，body 是字节 |
| `GET /reveal?path=` | 资源管理器里定位文件 |

安全：只监听 `127.0.0.1`；拒绝盘符根/系统目录；**绝不覆盖**（自动 `_2`）；
先写 `.part` 再 `os.replace` 原子替换。

启动：`python scripts/export_service.py --port 19920`
或双击 `scripts/start.vbs`（无窗口，顺带打开页面）。

### 实现这个功能踩的坑

1. **`pkill -f` 在 Windows 上杀不掉 Python 进程**，端口被旧进程占着，
   新进程启动失败但端口探测仍返回旧服务 → 代码改了没生效，看起来像 bug。
   用 `taskkill` / `Get-NetTCPConnection` 精确找 PID 再停。
2. **服务托管页面时必须一并托管 `landsat/` 静态资源**，否则 http 打开时
   `ol is not defined`（`file://` 下没这问题，容易漏测）。
3. **多文件下载会被浏览器拦**，所以影像结果打成单个 zip
   （PNG + GeoTIFF + GCP 表）。
4. 服务不在线时，「输出位置」按钮点击要**给出可读提示**而不是静默无反应。
5. **目录浏览器「上一级」的边界**：`idx <= 2` 会让 `C://Users` 卡住，要到 `C://` 必须
   判断 `^[A-Za-z]:$` 并补回反斜杠。
6. **确认按钮不能用缓存的 `picked`**，要用「当前所在目录」`cur`。否则用户一进来
   直接点确认会存到初始目录（我实测存错到 `C://Users//Administrator` 才发现）。
7. **换盘要给人快的路**：只靠「上一级」从 C 盘跳到 G 盘得点十来次，
   加一条盘符快切栏（读 `/drives`）。

### 验证

| 场景 | 结果 |
|---|---|
| http + 服务在线 + 选目录 | `G://ws2026//gislab-out//georectified-result.zip`（184KB，含 3 文件）✓ |
| 同上，矢量 | `rectified-vector.geojson`（2.4KB）✓ |
| 服务不在线 | 标签变「浏览器下载」，点按钮给出启动提示 ✓ |
| 保存安全 | 盘符根/系统目录拒绝、不覆盖（自动 `_2`）、无 `.part` 残留 ✓ |

## 地图版面演示（地图可视化 → 版式与图例）

**Map Layout：纸张 + 标尺 + 可拖拽元素 + 导出 PNG**（设计对齐 CTEarth 的 `features/layout`，
但不引入 `@scena/react-ruler`——标尺用 canvas 自绘，零依赖）。

### 能力

| 能力 | 说明 |
|---|---|
| 纸张 | A4 横（297×210）/ A4 纵（210×297）/ A3 横（420×297），mm 定义 |
| 标尺 | 四周 canvas 自绘，10/20/50/100mm 自适应刻度，选中「好看间隔」保证 ≥26px |
| 元素 | 标题 / 地图框 / 指北针 / 比例尺 / 图例（5 个，可显隐、拖动、右下角缩放） |
| 地图框 | 内嵌 MapLibre，可拖动平移、滚轮缩放 |
| 比例尺 | **真实计算**：地面米/纸面mm × 1000 = 比例尺分母 |
| 对齐吸附 | 拖动时吸附其他元素边/中 + 纸张中线，显示橙色参考线 |
| 导出 | 4 px/mm（≈300dpi）PNG，含地图快照 |

### 坐标模型

元素用 **mm 坐标**存 rect，渲染时乘 `pxPerMm` 换算成 px。
换纸张 / 窗口缩放时布局不丢，只重算 `pxPerMm`。

### 关键坑（踩了很久）

1. **MapLibre 5.x 的 `preserveDrawingBuffer` 不是顶层选项**
   要写成 `canvasContextAttributes: { preserveDrawingBuffer: true }`，
   否则 `drawImage(mapCanvas)` 拿到全白（WebGL 缓冲已被清空）。
2. **导出要现抓最新帧**：`triggerRepaint()` → 等两个 rAF → 同步复制 canvas。
   直接读 canvas 或读缓存都可能拿到未渲染完的画面，导出图会出现 `#dfe3e6` 灰块。
3. **MapLibre canvas 尺寸不会自动跟随容器**：必须手动 `map.resize()`，
   且要双 rAF（布局下一帧才稳定）。用 `ResizeObserver` 监听宿主元素。
4. **`ol.control.Zoom({ className })` 不要传 className**——会覆盖 `ol-zoom` 类，
   导致 OL 的 `position:absolute` 失效（这条同样适用于矢量编辑）。
5. **`.lo-scale-inner` 用 `width:100%` 会叠加父级 border 宽度**，改成
   `position:absolute; left:0; right:0` 才不溢出。
6. **图例字号要随纸张缩放**：`syncLegendFont()` 按可用高度反推字号（4.5–8.5px），
   否则手机上（纸张仅 239px 高）44px 的图例框装不下 4 条内容。
7. **图例自动撑高只能跑一次**：放在 `render()` 里若每帧都改 rect 会打断地图渲染，
   必须用 `dataset.fitted` 标记。
8. **面板避让写进 `.lo-board-wrap` 的 padding**，不要同时在 JS 里重复扣减面板尺寸。
9. **媒体查询里的 `display` 会被后写的同优先级规则覆盖**：基础样式（`display:none`）
   要写在前，媒体查询写在后。
10. **`html { overflow-x: hidden }`**：`body{overflow:hidden}` 不足以阻止
    移动端横向滚动（浏览器会算上 `position:fixed` 元素的初始位置）。

### 导出质量

1188×840 px（A4 横向，4px/mm）。实测成品包含：标题、卫星影像、指北针、
比例尺（数值真实）、图例，可直接作为制图作业/报告插图。

## 矢量编辑演示（数据编辑 → 矢量编辑）

**OpenLayers 交互式矢量绘制与编辑**（设计对齐 CTEarth 的 digitize 模块）：

左上角「展开/收拢」说明抽屉：`#vcDrawer`（`.vc-drawer` 同 ls-drawer 规格）放在 `#vcMapWrap`（position:relative 地图容器）内、`#vcMap` 之后；
文案：「矢量编辑是对点、线、面要素的几何与属性进行增加、删除、修改的过程。」；
绑定在 `[data-vtool]` 循环后：`vcDrawerBtn` click → toggle `is-open` + aria-expanded。

- **绘制**：点 / 线 / 面三种工具，单击落点、双击或回车结束、Esc 取消
- **节点编辑**：`ol/interaction/Modify` 拖拽顶点改形状；`Select` 点选要素高亮
- **捕捉（双源）**：两个 `ol/interaction/Snap` 同时生效，容差 **14px**（对齐 CTEarth）
  - 编辑层：吸附到当前要素的顶点/边
  - **参考层**：吸附到只读参考要素（青色虚线地块），用于沿已有地物对齐
  - OL 的 Snap 默认 `vertex:true, edge:true`，顶点和边都能吸
- **追踪**（`traceEnabled`，对齐 CTEarth）：画面时若首尾端点贴着已有边界，
  沿边界自动补齐中间段，使相邻面共用完全一致的边；补齐后
  `synchronizeSharedBoundaries()` 同步相邻面顶点，保证拓扑一致
  - 实现在 `assets/landsat/vector-topology.js`（纯函数，不依赖 OL）：
    `geometryTopologyService` + `boundaryNodingService` + `sharedBoundaryService`
  - 补齐算法：首尾找最近边界点 → 打断建立节点图 → Dijkstra 找最短路 → 拼接闭合环 → 环拓扑校验
  - 容差按 `resolution × 18` 换算（CTEarth 原值）
- **撤销**：操作前快照压栈（`mark()`），比 CTEarth 的 session base/commit 简化但语义一致
- **要素列表**：左侧浮层，点击定位并选中
- **导出 GeoJSON**：`ol.format.GeoJSON` 写为 EPSG:4326，可直接进格式转换章节
- **图层顺序**：底图栅格 → 可编辑矢量层 → 绘制临时层
- **样式**：brass `#e2b979` 主色，绘制中 cyan `#7fd1e8` 虚线，选中 `#f2d9a8` 加粗

### 拓扑服务的移植要点

| 服务 | 作用 | 关键函数 |
|---|---|---|
| geometryTopology | 线段求交/最近点/环校验 | `segmentContact`（touch/overlap/cross 三态） |
| boundaryNoding | 在交点处打断，建立共享节点 | `nodeBoundaryRings` |
| sharedBoundary | 公共边补齐 | `completeSharedBoundary` + Dijkstra |

**`completeSharedBoundary` 的入参是「开放折线」不是闭合环**——首尾必须是两个不同点，
否则 `samePosition(start, end)` 直接返回 null。它的语义是「绘制线 + 沿边界补齐的那段 = 闭合环」。

### 工具栏一览

| 按钮 | 作用 | 默认 |
|---|---|---|
| 点/线/面 | 绘制几何 | 关 |
| 节点编辑 | Modify 拖顶点 + Select 选中 | 关 |
| 捕捉 | 双源吸附（编辑层 + 参考层），14px | **开** |
| 追踪（自动完成） | **选「面」+ 开启后，绘制改为线，双击沿边界闭合成面** | 关 |
| 撤销 / 清空 | 快照回滚 | — |
| 载入参考 | 加载 2 个相邻参考地块（练习追踪用） | 关 |
| 底图 影像/暗灰 | 切换底图 | 影像 |

缩放控件在**左中**（`bottom: max(120px, 46%)`，避开变高的参数面板），
双击**不缩放**地图（双击专用于结束绘制，`interactions: { doubleClickZoom: false }`）。

### 自动完成（ArcMap 式，重要）

**必须「面」+「追踪」两个都开启**才进入自动完成模式。逻辑：

```js
var autoComplete = (type === 'Polygon' && VC.tracing);
var drawType = autoComplete ? 'LineString' : type;   // 关键：画线不画面
```

- 绘制中只显示**开放折线**（LineString），不会有虚假的头尾闭合连线
- 双击结束 → `completeByLine()` 沿已有边界补齐 → 转成闭合 Polygon
- 补不成面时降级为线要素，并提示原因

**与旧实现的区别**：旧版用 `Draw({type:'Polygon'})`，OL 的多边形预览会自动
把首尾连起来，用户看到「头尾连线还在」，且必须等 drawend 才能修。新版从一开始
就是线，符合 ArcMap 自动完成的交互直觉。

**用法**：
1. 点「载入参考」→ 载入两个相邻的青虚参考地块
2. 开启「追踪」（捕捉建议也开）
3. 选「面」→ 工具栏状态显示「自动完成模式」
4. 沿参考边界起笔，画出面剩下的边，双击结束 → 自动闭合成面

**注意**：首尾要贴住同一片已有面/参考层的边界，且能沿边界走通。

### 关键坑（必须记住）

1. **`VectorSource.refresh()` 会清空要素**——OL 10 里调用它会重建 id 索引，
   未带有效索引的要素被丢弃。**改用 `changed()`**。这个坑排查了很久：
   `addFeature` 后 `getFeatures().length` 是 1，`refresh()` 之后变成 0。
2. **OL 容器必须有高度**：`#vcMap { position:absolute; inset:0 }`，
   否则 height:0 导致 canvas 建不出来（虽然 OL 会创建 `.ol-viewport`，但不可见）
3. **视图切换要等一帧**：`requestAnimationFrame` 后再 `initVc()`，
   否则容器刚从 `display:none` 变 `flex`，尺寸为 0
4. **`python -c` 里 `$` 会被 bash 展开**：写含 `$id(...)` 的代码要用 heredoc
   （`python3 - <<'PYEOF'`），否则 `$id` 变空字符串，产生极难发现的 bug
5. **追踪必须配合捕捉**：手绘很难精确点中已有边界，端点偏几像素 `completeSharedBoundary`
   就判定超容差返回 null。两者要一起开才有实际效果
6. **`ol.control.Zoom({ className })` 会覆盖 `ol-zoom` 类**：一旦自定义 className，
   OL 默认的 `.ol-control{position:absolute}` 就失效，控件会塌成横条。
   不要传 className，用 `#vcMap .ol-zoom` 选择器覆盖样式
7. **`.ol-control` 默认 `position:absolute`**：自定义位置时必须自己写 `position:absolute`，
   否则 `top/bottom` 不生效
8. **双击缩放会打断绘制**：`ol.interaction.defaults.defaults({ doubleClickZoom: false })`

### OSS 迁移点

OpenLayers UMD（`ol.js`，1.0 MB）与 MapLibre 同策略放在 `assets/landsat/vendor/`。
上架时改 index.html 里的 `<script src="landsat/vendor/ol.js">` 为 OSS URL 即可。

## Landsat 影像检索演示（数据获取与生成 → Landsat 影像检索）

**MapLibre 地图 + WRS-2 轨道分幅格网**（逻辑对齐 landsat-imagery-tutor 技能）：

- **地图**：MapLibre GL 5.24.1，底图 Esri World Imagery / Dark Gray（可切换，
  栅格参数压低饱和度避免被当成检索结果）
- **WRS-2 格网**：全球 28,892 分幅，gzip+base64 内嵌（`assets/landsat/wrs2-data.js`，1.4 MB），
  `DecompressionStream` 运行时解压，定点整数坐标（×10³）须 `normalizeWrs()` 还原
- **渲染**：只画视口内的格子（`visibleWrsFeatures()`，`moveend` 重算），
  否则一次画 2.9 万个多边形会卡死
- **样式**：紫线 `#b98cff` + 暗衬线双层（卫星底图明暗跨度大，单线会消失）；
  悬停格淡紫高亮，点选格 `#d9c4f5` 亮边 + 填充
- **交互**：悬停读 `P118 R038`；点击选中并自动填入参数面板的 Path/Row
- **大文件处理（上架 OSS 前的过渡方案）**：MapLibre 与 wrs2-data 都在
  `assets/landsat/` 目录随包分发（合计约 2.6 MB）；上 OSS 时改
  index.html 尾部的 `<script src>` 为 OSS URL，`WRS_SRC` 常量同步改即可
- **懒加载**：切到该视图才初始化地图（`gislab:view-acquire` 事件钩子）

### 将来接入真实检索（STAC）

- **Path/Row 标签**：`wrs-label` 符号层（`minzoom: 5`，`LS_LABEL_MINZOOM_ZOOM` / `LS_LABEL_MINZOOM`），缩放 ≥ 5 时
  `refreshWrsLabels()` 把 `visibleWrsFeatures()` 每格中心的 `wrsLabel(props)`（P### R###）画进格内；
  `text-font:['Open Sans Semibold']` 走本地字形（无需 glyphs URL）；`text-allow-overlap:true` 防只显示少数几个；
  只对**可见范围内**的格网显示（格子中心须落在 `map.getBounds()` 内）
- 左上角「展开/收拢」说明抽屉 `#lsDrawer`（同 vrg-drawer 规格）：文案「Landsat 4–9 影像采用 WRS-2 编号，用 Path 定东西、Row 定南北，类似列号和行号。每景影像长宽均约为 185 公里，相邻景影像有重叠。」
参数面板已预留 Path/Row、云量、时间范围、最多景数与「检索 / 清除」按钮；
接 STAC 时把检索按钮指向 Planetary Computer 的
`landsat-c2-l2` collection 即可（参考 landsat-imagery-tutor 的 search 实现）。

## 页面结构（照搬 GeoLab 地学实验室骨架）

| 区域 | 实现 |
|---|---|
| 侧栏宽度 | 桌面 284px 常驻；`Ctrl/Cmd+B` 或「‹」收拢，收拢态存 localStorage，左缘中部把手展开 |
| 侧栏结构 | 品牌「GIS 教学实验室」→ Tab（目录 / 设置）→ 搜索框 → 目录分组 |
| 配色 | 深底 `#0b0c0e` + 三套强调色主题（纯黑白 / 黑橙 / 黑蓝），设置页切换，存 localStorage |
| 平板 768–1023px | 左抽屉 320px，汉堡 + 遮罩 |
| 手机竖屏 | 抽屉 `min(80vw, 340px)`；横屏 `min(58vw, 320px)` |
| 演示区悬浮控件 | 38×38、圆角 12px、毛玻璃深底（`--op-glass`），与 GeoLab 演示自带按钮同规格 |

## 地图投影演示（内容区）

- **舞台**：Canvas 2D 正交三维投影，球体（经纬网 + 世界轮廓）+ 切平面 + 光源 C + 点 P + 投影射线
- **国界/经纬网按「相机前后半球」动态淡化**（只依据相机方向，与切点无关）：
  - **近侧**（面向用户那半球）→ `rgba(160,205,245,0.10)`、0.8px **淡化**，
    它挡在视线前面，淡下去用户才能透过球体看到远侧
  - **远侧**（背向用户那半球）→ **不淡化**，保持 `rgba(226,244,255,0.72)`、1.05px，
    由 `farBackLines()` 在球体绘制后补画（否则被不透明球体挡住）
  - 判定用 `d = dot(p, CAM.dir)`，线段两端点同侧才归属该侧（跨轮廓段归远侧），
    避免横穿圆盘的错线；**旋转时两半球实时互换，淡化区域跟着视角走**
- **切平面配色**（对齐参考实现）：暖棕渐变填充 `rgba(74,44,20,0.78)`→`rgba(34,20,11,0.90)` + 橙描边 `rgba(255,168,86,0.60)` 1.2px，与冷色球体形成冷暖对比
- **投影国界**：饱和暖橙 `rgba(255,158,74,0.85)` 1.15px（球前）；遮挡重画层 `rgba(255,178,100,0.90)` 虚线
- **透视遮挡区**（默认开启，同时控制背面透视层与投影国界补画层）：投影平面上被球体挡住的国界线会在球体之后裁剪到球内补画（`rgba(255,178,100,0.90)` 虚线）。判定：屏幕点在球内（`r² < 0.985S²`）且该平面点在球心之后（`dot(q, camdir) < 0`）
- 球体配色对齐参考实现的深蓝（`rgba(10,18,30)` ~ `rgba(78,124,176)`），而非亮青
- **切点 T**：绿色 `#7af0a0` 实心点 + 55% 外圈 + 直角标记（示意球面与平面垂直相切）；
  默认视角下切点位于球背面，改用「透视」版：虚线环 + 低透明度填充，表示可见但被球体遮挡
- **悬浮几何参数面板**（横跨舞台底部，多列排列，无标题，与平移缩放控件同风格）：
  第一列切点 φ₀/λ₀、第二列点 P φ/λ、第三列光源距离 d + 四档位按钮（球心/对跖点/球外/无穷远，
  按钮只显示档位名，投影类型名画在画布左上角），
  右侧显示开关（光线/经纬网/国界/**吸附国界**/**透视遮挡区**/缓动）
- **吸附国界**：勾选后点 P 自动吸附到最近的国界线（限朝向切平面的半球、10° 内才吸附），
  吸附成功时 P 外圈出现金色细环，并把吸附后的经纬度写回滑杆
- **舞台工具条**（右上竖排）：复位视角 / 正对切面 / 自转 / 平移 均为 30×30 **纯图标按钮**，
  文字通过悬停 tooltip 显示（触屏自动隐藏）；下方为**垂直缩放滑杆**
- 交互：拖动旋转、滚轮缩放、平移模式、键盘方向键微调、`prefers-reduced-motion` 尊重

### 地图投影 · 六度分带（`proj-td`，三维地球）

- 目录 `META.projection.subs` 加 `{ id: "proj-td", label: "六度分带", live: true }`；透视投影视图加 `data-sub="proj-vp"`，
  新视图 `.view[data-sub="proj-td"]`（`#tdStage` / `#tdCv`），布局完全沿用透视投影：
  `.pp-drawer`（左上解读）、`.stage-params`（底部悬浮面板）、`.stage-tools`（右上工具条）、`.stage-panel` 玻璃材质
- 只做了参考页「三维地球」模式（不做分带展开 / 平面地图两个模式）：
  - 画布：球体 + 分带楔形（隔带淡色）+ 经纬网 + 带界经线 + 国界（`RAW_STR` 同源）+ 研究区（橙 20%）+ 研究区边界经线 +
    中央经线（虚线）+ 点选高亮带（含「第 N 带」浮标）+ 赤道 + UTM 限界(84N/80S 虚线) + 带号（研究区涉及带橙色加粗）
  - 底部面板：带宽 6°/3°（`#tdSegW`）、带号体系 高斯-克吕格 / UTM（`#tdSegB`，3° 时 UTM 禁用）、
    研究区西/东界线滑块（`#tdLonA`/`#tdLonB`，0.5° 步长，A>B 自动交换）、开关 国界/经纬网/带号/中央经线/UTM 限界
  - 读数浮卡 `#tdReadout`（右下，贴底部面板上方；`updateReadout` 里按 `.stage-params` 的实际高度动态设 `bottom`）：
    带宽 / 全球带数 / 带号体系 / 研究区宽 / 涉及带 / 最大偏移 / 已点选带 + 判定（单带内 / 跨两带多数或均分 / 跨 3+ 带 → 建议 Albers/Lambert）
  - 交互：拖动旋转（az/el）、滚轮或右侧滑杆缩放（0.62–2.4）、点击带高亮（`hitZone` 球面反算）、复位、自转、左上抽屉解读
  - 初始视角 `cam = { az: 120, el: 18, zoom: 1 }`（对准研究区 119–121°E）；`aimGlobe()` 复位时回到研究区中点
  - 初始化：`window.addEventListener('gislab:view-projection')` 里按 `data-sub="proj-td"` 判断 → `initTD()`；
    再次进入只 `resize()+draw()`；`window.__TD__` 导出调试（S/cam/setView/draw/readout/hitZone）
  - **左上抽屉里的「分带选择方案」思维导图**（仿栅格化 `vrg-mmap` 体系：`.vrg-mm-root/.vrg-mm-branch/.vrg-mm-leaf/.vrg-mm-wires`）：
    根「研究区跨几个带？」→ 3 枝 → 叶：`在 1 个带内`（直接用该带参数）/ `跨 2 个带`（2.1 使用标准带·大部分面积所在带、
    2.2 自定义中央经线、2.3 改用无带投影 Albers/Lambert）/ `跨 3 个带及以上`（弃用 UTM·改用无带投影）。
    `tdMmLayout()`：三列绝对定位 + 三次贝塞尔连线（根→枝中性色、枝→叶按枝色 td1 蓝 / td2 琥珀 / td3 珊瑚）；
    抽屉打开时 `setTimeout(tdMmLayout, 420)` + 700ms 兜底（等 `.pp-anchor` 过渡结束，否则 scale 让端点错位）；
    抽屉加宽到刚好装下导图（`#tdNote` maxWidth 上限 `wtMaxW()` = 画布宽-102 夹 430..620，1440 宽时 620、导图 595 不滚动）

## 扩展：新增一章演示

1. 在页面 JS 的 `META` 对象中加一项（`label` / `icon` / `subs[]`）
2. 在 `#views` 中复制一个 `.view` 块，改 `data-demo`，内填演示画布与悬浮面板
3. 每章自持渲染逻辑；共享外壳的侧栏 / 主题 / 响应式（沉浸模式已于 2026-12-22 删除）

## 布局规则（不可破坏）

| 场景 | 行为 |
|---|---|
| 桌面 ≥1024px | 侧栏 284px 常驻；收拢后演示占满全宽 |
| 平板 768–1023px | 抽屉 320px + 遮罩 |
| 手机 <768px | 抽屉 `min(80vw, 340px)`，点选后自动收起 |
| 沉浸模式 | （已删除：2026-12-22 去除 `immersive` 按钮与 `#immersive` 哈希） |
| 手机悬浮控件 | 缩至 30px、圆角 10px，保持右上角不下沉 |

Esc 依次退出：沉浸 → 抽屉。`pointer: coarse` 下导航目标 ≥44px。

## 资源清单

| 资源 | 用途 |
|---|---|
| `assets/index.html` | **唯一交付物**：零依赖单文件，直接双击 / 用浏览器打开即可 |
| `scripts/serve.py` | 仅开发调试：可选 HTTP 服务 |
| `scripts/start.vbs` | 仅开发调试：无窗口启动（pythonw） |
| `scripts/stop.py` | 仅开发调试：停止服务 |
| `references/design-spec.md` | 设计令牌、响应式矩阵、验证清单 |
| `verify/*.png` | PC / 平板 / 手机三档验证截图 |

## 约束

- 不引入任何 CDN、字体下载、构建链；图标一律内联 SVG
- 不改动投影数学（Snyder 透视投影通式 ρ = (d+1)sin c / (d+cos c)）
- 世界轮廓数据为 Natural Earth 110m 简化版，内嵌分发，体积控制在 110KB 内

## 网络分析（ana-net）：最短路径 + 服务区

- 数据 `assets/analysis/demo_city_network.json`：165 节点（15×11 网格 + 斜向联络）· 319 边
  `{a,b,kind:main|secondary|local,km,tmin,toll}`（main 55kmh / sec 38 / local 22；toll: main 2.5元·km…）
- 布局与核密度页同构：`#ssNetStage .ss-main` = `.ss-mapwrap`（`#ssNetMap` + `.ss-ctrl-stack` 底图切换 +
  `#ssNetOv` + `#ssNetLegend` + `#ssNetDrawer` 原理说明）+ `.ss-side`（数据名 / 模式 / 阻抗 / 方向 / 车速 /
  服务区阈值 / 环数 / `.ss-ops` 计算分析·清除结果 / 结果统计 / note）
- JS `NETO`：`netDijkstra`（O(V²)，按 `imp` 权重：km | tmin×拥堵2.2 | toll；`dir`: both | one 按 a→b | none）→
  `netServiceArea`（阈值分环 + 覆盖边 + `netConvexHull` 凸包面）/ `netDraw`（道路绿黄灰、阻断灰虚线、
  路径白描边+蓝光晕+箭头、服务区蓝→紫环面 + 环色覆盖边 + 节点环描边、A/B/F 圆标）/ `netUpdateUI` 统计 /
  `map.on('click')` 节点优先(20px) → 边(8px)切阻断 `NETO.blocked{}`（自动 `netRunIfReady` 重算）；
  `window.__NETO` 导出。默认服务区阈值按阻抗 km5 / min8 / 元6（切阻抗自动重置）。
- **全局布局修复**（与网络分析一并）：`.ss-stage { flex:1 1 0% }`、`.ss-main { grid-template-rows:minmax(0,1fr) }`、
  `#views:not(:has(.view.is-active)) { display:none }` —— 原 `#views` 空容器与 `.view.is-active` 平分 flex 高度
  （页面只 ~666-735 高），且 stats 内容变多会把舞台撑高致地图跳变；修复后所有 ss 页 viewH=900 且稳定。
