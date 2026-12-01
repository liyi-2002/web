# 素材来源与第三方说明

核查日期为 2026-11-29。范围包括当前 Git 工作区、Astro 浏览器构建产物和公开仓库可追溯的旧提交。

## 当前发布的摄影素材

- 银河背景与分享图：**Luca Calderone**，[Unsplash 原图页面](https://unsplash.com/photos/a-night-sky-filled-with-lots-of-stars-ar2wBygqRQc)。页面明确适用 [Unsplash License](https://unsplash.com/license)，允许免费用于商业及非商业网站。原图只做尺寸缩放和 WebP 压缩；页面效果由 CSS 和 Three.js 叠加。详细来源随网站保存在 `public/licenses/wellington-stars.txt`。
- 备用夕阳雪山：**Marek Piwnicki**，[Unsplash 原图页面](https://unsplash.com/photos/golden-light-illuminates-rugged-snow-capped-mountains-during-sunset-mac7AaETQX0)，同样适用 Unsplash License。目前只保存在本地 `asset-library/backgrounds/dolomites/`，未发布。

## 分享配图

2026 年 11 月 30 日的 Evo 2 导读使用 Arc Institute 署名的插画作封面。机构新闻稿和项目仓库均可查到这幅配图，正文已标注来源。公开转载许可尚待确认。[机构新闻稿](https://www.eurekalert.org/news-releases/1118060) · [项目插画](https://github.com/ArcInstitute/evo2/blob/53f195997257c56c00e5ef8d33a54f5baad143a6/evo2.jpg)

## 代码与模板

项目从 [Astro Blog Starter](https://github.com/withastro/astro/tree/main/examples/blog) 开始开发。初始样式表记录了 Bear Blog 默认 CSS 的具体版本。该版本采用 MIT 许可，署名为 Herman Martinus。本站随构建附上当时的署名和许可全文，文件为 `public/licenses/bear-blog.txt`。[固定版本的样式](https://github.com/HermanMartinus/bearblog/blob/297026a877bc2ab2b3bdfbd6b9f7961c350917dd/templates/styles/blog/default.css) · [同一版本的许可证](https://github.com/HermanMartinus/bearblog/blob/297026a877bc2ab2b3bdfbd6b9f7961c350917dd/LICENSE.md)

本次从正式构建的浏览器 JS 模块清单核实了 React 渲染器、React、React DOM、Scheduler、Three.js，以及 Vite 预加载和 Rolldown 运行时辅助代码。构建前的 `scripts/write-license-notices.mjs` 按安装版本收集这些包、Astro 模板及其 React 集成的许可，包含 Vite 和 Rolldown 随包附带的第三方声明，发布在 `/licenses/runtime-libraries.txt`。包版本固定在锁文件中。如果以后引入新的浏览器依赖，需要相应更新清单。

## 视觉参考与核查范围

设计迭代参考过 Sasshi 的纸张与留白、Orchestrated 的粒子运动。章节切换使用 Web Animations API，卡纸拖动使用 Pointer Events，背景光点由 Canvas 绘制。

对 [Sasshi 固定版本](https://github.com/qzz0518/sasshi/tree/944b5e825ce53be4df5ab770afa86ba363dc63f7) 的 App、Shell、layout、app.css 与当前相关实现进行了有限对照，未发现直接引入其核心代码或素材的证据。该项目的 [AGPL-3.0 许可证](https://github.com/qzz0518/sasshi/blob/944b5e825ce53be4df5ab770afa86ba363dc63f7/LICENSE) 不应被当作可无条件复制的模板许可。

月相组件依据 Paul Schlyter 发表的日月轨道公式计算近似月相。TypeScript 源文件标注了作者和公式出处，农历日期通过浏览器的 `Intl.DateTimeFormat` 获取。参考资料未作为网页正文或插图分发。[月相计算方法](https://www.stjarnhimlen.se/comp/ppcomp.html)

对视觉参考的核查限于源码中的引用、依赖、资源和已有的有限比对。全网相似代码和全部上游作者的权利链不在本次可核实的范围内。

## 图标与字体

当前 `favicon.svg` 是本项目直接用基础路径绘制的 LI 字母与星点，不使用第三方图标素材。页面调用访客设备已有的新罗马、行楷或后备字体，不打包或下载商业字体文件。

## 公开仓库历史

2026 年 11 月 29 日核查时，发布包中已移除旧校标、旧研究配图及旧字体。本地 `asset-library/` 只保留银河与夕阳雪山两套背景及来源说明，部署工作流只上传 `dist/`。

2026 年 11 月 29 日已清理公开仓库 `liyi-2002/web` 的 `main` 历史。原有 18 个提交中的退役图片和字体已移除，包括研究配图、校标、个人照片、旧图标和模板占位图。历史改写后，旧提交的直链、他人的克隆或缓存仍可能保留副本。[GitHub 对历史改写的说明](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)
