# 云音乐播放器 - Cloudflare Pages 部署版本

这是一个基于 HTML、CSS 和 JavaScript 的在线音乐播放器，可以轻松部署到 Cloudflare Pages 上。
默认搜索维基共享资源中的公有领域或 CC0 录音，可用 `piano`、`Beethoven` 等关键词检索、播放并下载原文件。华语流行歌曲可切换至「网易云音乐 · GD音乐台」。两个曲库内容不同。
## 功能特性

- 搜索开放录音，以及 GD音乐台当前支持的网易云音乐、JOOX 和哔哩哔哩
- 播放音乐和显示歌词
- 创建和管理播放列表
- 响应式设计，支持移动端
- 音频可视化效果
- 支持多种音质选择

## 部署到 Cloudflare Pages

### 方法一：通过 Git 部署（推荐）

1. 将此项目推送到 GitHub、GitLab 或 Bitbucket 仓库
2. 登录到 [Cloudflare Dashboard](https://dash.cloudflare.com/)
3. 选择 "Pages" 服务
4. 点击 "Create a project"
5. 选择你的 Git 仓库
6. 配置以下设置：
   - **Project name**: music-player
   - **Production branch**: main
   - **Build command**: 留空
   - **Build output directory**: / (根目录)
7. 点击 "Save and Deploy"

### 方法二：直接上传部署

在仓库根目录执行 `npx wrangler pages deploy . --branch main`。不要只拖入 HTML：搜索和音频路由依赖 Pages Functions。

## 本地开发

在仓库根目录执行 `npx wrangler pages dev .`，打开终端打印的地址。普通静态服务器只能预览页面，不会运行 `/api/proxy`。

## 技术栈

- HTML5
- CSS3 (包含响应式设计和动画效果)
- JavaScript (ES6+)
- FontAwesome 图标库
- Cloudflare Pages 静态托管

## API 说明

浏览器通过同源 `/api/proxy` 搜索和解析媒体地址。维基共享资源的音频由 Pages 流式转发，支持分段播放和下载。[GD音乐台](https://music.gdstudio.xyz/) 的音频由浏览器直接向媒体 CDN 请求；按其[接口说明](https://music-api.gdstudio.xyz/api.php)仅供学习播放，不提供下载。上游限流、地区限制或撤回录音时，能搜索不代表能播放。

## 浏览器兼容性

- Chrome (推荐)
- Firefox
- Safari
- Edge

## 注意事项

1. 由于浏览器安全策略，文件协议（file://）无法正常使用，必须通过 HTTP 服务器访问
2. 某些功能可能需要 HTTPS 环境才能正常工作
3. 移动端使用时，可能需要用户手动点击播放按钮才能开始播放音频

## 许可证

本项目仅供个人学习和研究使用，请遵守相关法律法规，不要用于商业用途。