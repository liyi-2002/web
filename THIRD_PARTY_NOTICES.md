# 素材来源与第三方说明

本次核查日期为 2026-12-10，范围包括当前工作区和 Astro 静态发布包。公开仓库的历史核查记录见文末。

## 当前发布的摄影素材

- 首页猫咪照片由 Justin DoCanto 拍摄，已裁切并转换为桌面和移动端 WebP。默认分享预览也使用这张照片。来源记录在 `public/licenses/sunlit-cat.txt`。[Unsplash 原图页面](https://unsplash.com/photos/short-furred-white-and-black-cat-on-brown-textile-ZpxpMEbFGY4) · [Unsplash License](https://unsplash.com/license)
- 分享和手记使用 Jametlene Reskp 的海岸岩拱照片，桌面和竖屏版本均做了柔焦处理。原始文件和下载记录可追溯至 Unsplash，核查时作品详情页要求浏览器验证，该作品的具体许可仍待确认。[作品页面](https://unsplash.com/photos/rocky-coastal-mountain-with-natural-arch-AzRCNjCBmk4) · [原始下载](https://images.unsplash.com/photo-1786543894219-f160c2f77da4)
- 摄影页的黑灰色单反照片由 Hanny Naibaho 拍摄。桌面版保留横幅构图，竖屏版保留完整机身并延展上下背景。[Unsplash 原图页面](https://unsplash.com/photos/black-and-gray-slr-camera-on-floor--3savqescr8) · [Unsplash License](https://unsplash.com/license)
- Luca Calderone 的银河原图、压缩图和来源说明归档在本地 `asset-library/backgrounds/wellington/`。[Unsplash 原图页面](https://unsplash.com/photos/a-night-sky-filled-with-lots-of-stars-ar2wBygqRQc)
- 备用夕阳雪山：**Marek Piwnicki**，[Unsplash 原图页面](https://unsplash.com/photos/golden-light-illuminates-rugged-snow-capped-mountains-during-sunset-mac7AaETQX0)，同样适用 Unsplash License。目前只保存在本地 `asset-library/backgrounds/dolomites/`，未发布。

## 分享配图

- Evo 2 导读封面由 Arc Institute 创作，取自项目仓库。机构在 EurekAlert! 的图片详情页标注 CC BY-SA，未注明版本号。本站对原图进行了缩放和格式转换，文章封面、响应式图片与社交预览图均沿用 CC BY-SA。文章正文也提供署名和授权链接。[图片授权说明](https://www.eurekalert.org/multimedia/1117355) · [项目原图](https://github.com/ArcInstitute/evo2/blob/53f195997257c56c00e5ef8d33a54f5baad143a6/evo2.jpg)
- RNA-seq 文章使用项目随文提供的模拟火山图。工作区原件与文章中的 PNG 内容一致，文章已标明数据为模拟示例。

## 代码与模板

项目从 [Astro Blog Starter](https://github.com/withastro/astro/tree/main/examples/blog) 开始开发。初始样式表记录了 Bear Blog 默认 CSS 的具体版本。该版本采用 MIT 许可，署名为 Herman Martinus。本站随构建附上当时的署名和许可全文，文件为 `public/licenses/bear-blog.txt`。[固定版本的样式](https://github.com/HermanMartinus/bearblog/blob/297026a877bc2ab2b3bdfbd6b9f7961c350917dd/templates/styles/blog/default.css) · [同一版本的许可证](https://github.com/HermanMartinus/bearblog/blob/297026a877bc2ab2b3bdfbd6b9f7961c350917dd/LICENSE.md)

本次从正式构建的浏览器 JS 模块清单核实了 React 渲染器、React、React DOM、Scheduler、Three.js，以及 Vite 预加载和 Rolldown 运行时辅助代码。构建前的 `scripts/write-license-notices.mjs` 按安装版本收集这些包、Astro 模板及其 React 集成的许可，包含 Vite 和 Rolldown 随包附带的第三方声明，发布在 `/licenses/runtime-libraries.txt`。包版本固定在锁文件中。如果以后引入新的浏览器依赖，需要相应更新清单。

## 视觉参考与核查范围

设计迭代参考过 Sasshi 的纸张与留白。章节切换使用 Web Animations API。

对 [Sasshi 固定版本](https://github.com/qzz0518/sasshi/tree/944b5e825ce53be4df5ab770afa86ba363dc63f7) 的 App、Shell、layout、app.css 与当前相关实现进行了有限对照，未发现直接引入其核心代码或素材的证据。该项目的 [AGPL-3.0 许可证](https://github.com/qzz0518/sasshi/blob/944b5e825ce53be4df5ab770afa86ba363dc63f7/LICENSE) 不应被当作可无条件复制的模板许可。

对视觉参考的核查限于源码中的引用、依赖、资源和已有的有限比对。全网相似代码和全部上游作者的权利链不在本次可核实的范围内。

## 图标与字体

当前 `favicon.svg` 是本项目直接用基础路径绘制的 LI 字母与星点，不使用第三方图标素材。页面调用访客设备已有的新罗马、行楷或后备字体，不打包或下载商业字体文件。

## 公开仓库历史

2026 年 11 月 29 日核查时，发布包中已移除旧校标、旧研究配图及旧字体。背景原图归档在本地 `asset-library/`，部署工作流只上传 `dist/`。

2026 年 11 月 29 日已清理公开仓库 `liyi-2002/web` 的 `main` 历史。原有 18 个提交中的退役图片和字体已移除，包括研究配图、校标、个人照片、旧图标和模板占位图。历史改写后，旧提交的直链、他人的克隆或缓存仍可能保留副本。[GitHub 对历史改写的说明](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)
