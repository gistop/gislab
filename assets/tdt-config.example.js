/* 天地图代理配置模板 —— 复制成 assets/tdt-config.local.js（不进 git）并填入地址。
   本技能页面默认读 window.GISLAB_TDT：base = 代理前缀（如 https://your-proxy.example/tile），
   token = 代理校验串。两者都非空才启用天地图底图；
   未启用时底图下拉只剩「Esri 影像 / Esri 暗灰」，不会发出失败请求。
   后端代理本身（key 留在服务端）部署说明见 gislab 仓库外的部署脚本或 map-projection-wizard。 */
window.GISLAB_TDT = {
  base: 'https://YOUR-PROXY-HOST/tile',
  token: 'YOUR_PROXY_TOKEN'
};
