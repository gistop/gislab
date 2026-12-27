# GIS Lab — GIS 专业教学演示站

面向 GIS / 地图学 / 大地测量课程的**交互式教学演示站**，打包成一个 Claude / Agent 技能（`SKILL.md` + 单文件页面）。
左侧是 7 章课程目录，右侧是交互演示：3D 地球透视投影、坐标与投影、栅格与矢量、数据编辑、
空间分析（核密度 / 方向分布 / LISA / 最近邻 / 克里金 / 网络分析 / 影像分类）、地图可视化。

## 快速开始

**直接打开**（零依赖，无需本地服务、无需 Python）：

```bash
start "" assets/index.html          # Windows
# open assets/index.html            # macOS
```

**开发调试**（可选，用本地服务托管，导出功能也更稳）：

```bash
python scripts/export_service.py --port 19920
# 然后打开 http://127.0.0.1:19920/
```

`scripts/start.vbs` 是无窗口启动（调 `pythonw.exe`，不弹命令行）；`scripts/stop.py` 按端口停服务。
说明：部分页面（空间分析 · 影像分类 · 网络分析等）通过 `fetch('assets/...')` 读数据，`file://` 下浏览器会拦，
这类页面请用本地服务打开。

## 目录结构

```
SKILL.md                 技能定义（agent 读的说明；含各页原理、坑与验证记录）
README.md                本文件
references/design-spec.md  设计规范
scripts/                 本地导出服务（export_service.py / start.vbs / stop.py）
assets/
  index.html             主页面（单文件，约 1MB，内联全部样式与逻辑）
  analysis/              空间分析数据（见下方「数据来源」）
  classification/        影像分类 GeoTIFF（麦德林 DEM、巴塞罗那 NDVI/MNDWI/NDBI）
  landsat/               Landsat 检索页（OpenLayers / MapLibre / geotiff / proj4 等 vendor）
  rs-cube/               高光谱立方体演示（data/cube.bin 体积 6.3MB，不入库，见下）
  rs-contour/ rs-edit/ rs-pixel/ rs-contour/  栅格专题演示子页面
  vrg/                   栅格化页面资源
  tdt-config.example.js  天地图代理配置模板（复制为 tdt-config.local.js，不入库）
verify/                  本地验证产物（截图/脚本），已 .gitignore，不进仓库
```

## 数据来源与归属

| 数据 | 来源 | 用途 |
|---|---|---|
| `assets/analysis/CA_earthquakes.min.json` | USGS ComCat（M ≥ 3.0，2010–2026） | 核密度（KDE） |
| `assets/analysis/ca_counties.geojson` | US Census / Natural Earth | KDE 县界 |
| `assets/analysis/toronto_homicides.json` | **Toronto Police Service** 公开数据（命案点，2004–2026，1553 条受害者记录） | 方向分布（SDE） |
| `assets/analysis/community_crime_2025.geojson` | **Chicago Data Portal**（77 个社区 2025 犯罪统计） | LISA（芝加哥） |
| `assets/analysis/uk_brexit_lad.geojson` | **UK Electoral Commission** 2016 脱欧公投（380 个地方政府区）+ ONS LAD 边界 | LISA（英国） |
| `assets/analysis/lafayette_network.json` | **US Census TIGER** 道路（拉斐特/西拉斐特）+ OpenStreetMap 杂货店 POI | 网络分析（真实路网） |
| `assets/analysis/krig_sfbay.json` | **PyGIS** 教材 Interpolation 章（`sf_bay_rainfall` / `sf_bay_counties`，WGS84） | 克里金插值（旧金山湾区雨量） |
| `assets/analysis/quickstart/*.geojson` | **SpatialTurn** 教学仓库（Foundations + CaseStudies，Tippecanoe County, IN） | 快速上手 · 学校选址评价（盐湖城，`school_tracts.geojson` / `schools.geojson`） |
| `assets/analysis/quickstart/school_tracts.geojson` 的 `crime_count/crime_per_km2` | **Salt Lake County** 2021 警情点（GIS 数据中心 `crime_pt_2021.geojson`，5408 点）按点面叠加聚合 | 学校选址第 4 因子「安全」 |
| `assets/analysis/quickstart/st_{schools,roads,crime}_mini.json` | 同上原始数据精简版（247 所学校点 / 2618 条道路线段（0.01° 去重）/ 5369 个犯罪点），由 `schools.geojson`、`roads.geojson`、`crime_pt_2021.geojson` 抽取 | 学校选址第 1 步「目标」原始数据小地图（学龄人口/学校/道路/犯罪点） |
| `assets/analysis/quickstart/school_tracts.geojson` 的 `poll_count/poll_per_km2` + `st_pollution_mini.json` | **Salt Lake County** EPA 棕地/危废点 `pollution_risk.geojson`（195 条，175 点 + 20 无几何；`risk_type` = haz_waste 98 / brownfield 77）按点面叠加聚合；174 个落入小区、70 个小区有污染点，1 个 Ogden 点在县外 | 学校选址第 5 因子「环境」 |
| `assets/classification/*.tif` | **USGS Landsat 9** SR 2026-09（巴塞罗那）+ Copernicus DEM（麦德林） | 影像分类 |
| `assets/landsat/vendor/*` | OpenLayers (BSD-2)、MapLibre (BSD-3)、geotiff.js、proj4js、shp.js、turf.js | 前端引擎（许可证见各目录） |
| 底图瓦片 | Esri World Imagery / World Dark Gray、© 天地图（走自建代理，可选） | 地图底图 |

> 请遵守各数据源的开放数据许可与署名要求（本页地图左下角与各页说明已标注 attribution）。
> 部分数据（如命案点位）涉及真实事件，仅用于统计教学演示；请勿做个人识别用途。

## 天地图底图（可选配置）

天地图底图走**自建代理**（天地图 key 留在服务端，页面只请求代理地址），配置**不进仓库**：

1. 复制 `assets/tdt-config.example.js` → `assets/tdt-config.local.js`，填入 `base`（代理前缀）和 `token`；
2. 不填 / 文件不存在 → 页面自动隐藏「天地图影像 / 天地图矢量」按钮，底图下拉只剩 Esri 影像 / Esri 暗灰，不会发出失败请求。

`assets/tdt-config.local.js` 已在 `.gitignore` 里。

## 缺失的大文件（需另行获取）

- `assets/rs-cube/data/cube.bin`（6.3MB，高光谱立方体体数据）**不入库**。克隆后如需使用「高光谱立方体」演示，
  请按 SKILL.md 里的说明从发布 channel（OSS）下载并放回 `assets/rs-cube/data/`。

## 许可

- 本项目代码：见仓库许可（未附 LICENSE 前请勿默认 MIT；如需沿用 OpenLayers 的实现请保留其 BSD-2 声明）。
- 第三方库与数据的许可归属见上表与各目录内的 LICENSE 文件。
