# LiYi's Channel

## 代码结构

| 目录 | 用途 |
| --- | --- |
| [src/pages](src/pages) | 首页、栏目页和文章页的路由，以及 RSS 和全文搜索索引的入口 |
| [src/layouts](src/layouts) · [src/components](src/components) | 栏目和文章的布局，以及导航、搜索框和照片查看器等组件 |
| [src/content](src/content) · [src/data](src/data) | 文章与摄影条目的源文件，以及生成内容目录和搜索段落的逻辑 |
| [src/scripts](src/scripts) · [src/scene](src/scene) | 栏目切换、搜索、照片浏览和首页背景视差 |
| [src/styles](src/styles) · [src/assets](src/assets) · [public](public) | 样式表、文章配图，以及直接发布的背景图和站点图标 |
| [tests](tests) · [.github/workflows](.github/workflows) | 搜索与发布测试和网站部署流程 |

## 技术栈

- **Astro** 将 Markdown 文章生成为静态页面，并输出 RSS 订阅和站点地图。
- **TypeScript 和 CSS** 实现站内搜索、栏目切换和响应式布局。首页在支持指针交互且允许动态效果时按需加载 **Three.js** 场景。
- **Node.js** 提供构建环境，**Sharp** 处理图片。**GitHub Actions** 运行测试、构建网站，并将产物发布到 **GitHub Pages**。

## 发布内容

文章放在 `src/content/blog/`，摄影条目放在 `src/content/photography/`，本地图片放在 `src/assets/` 并用相对路径引用。设置 `draft: true` 后，构建会排除该条目和仅由它引用的图片。`public/` 中的文件会原样发布，草稿标记也不会隐藏 Git 仓库中的源文件。
