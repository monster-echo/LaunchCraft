# LaunchCraft 飞鸟

翅膀来自三张向外展开的截图，飞鸟胸前的折线保留了旧纸飞机的轮廓。字标中 L 的斜切与翅膀的倾角呼应，f 和 t 共用一条横笔。

## 文件维护

主图形、浏览器小图标和字标的源文件分别是 `public/mark.svg`、`public/favicon.svg` 和 `docs/brand/wordmark.svg`。小图标加宽了翅膀间的留白，去掉渐变。社交分享图沿用首页的 `public/showcase/sky.webp`。

修改源文件后，在仓库根目录运行 `node scripts/brand-assets.mjs` 重新导出组合标志和位图。打开 `docs/brand/index.html` 检查效果。部署到其他域名时，同步更新 `index.html` 的 og:image 地址。

## 概念稿

使用内置 imagegen 生成四个飞鸟方向。选用左上方案，手工绘制 SVG 和 LaunchCraft 字形。以下为概念稿提示词。

> Use case: logo-brand. An exploration sheet of four different exceptional vector symbol designs for LaunchCraft, an app store screenshot design tool. 2x2 grid of four variations, equally sized, pure white background, no text, no labels. The idea is a beautiful, distinctive origami swift bird flying up to the right, halfway between a folded paper plane and a darting bird. Wings are overlapping sheets of blue paper suggesting a fanned-out stack of screenshots. A compact dynamic near-square silhouette, graphic and friendly. Use 2 to 4 bold shapes only per symbol, with one clever white negative space cut, some slightly softened corners, strong cobalt blue #155dfc, deep blue folds and one bright sky cyan upper surface. Simple iconic logo design with handcrafted curves and bold geometry. Each concept should work at 16x16 pixels. Explore a different silhouette in each quadrant. No circles or containers, no mockups, no eyes, no decoration, no shadows, no letters or typography.
