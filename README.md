<h1 align="center"><img src="docs/mark.svg" width="32" height="32" alt=""> Shadow Lab · 实时阴影实验室</h1>

<p align="center"><strong>同一束阳光，为什么栏杆的影子在脚边清晰，在几米外却散开了？</strong></p>

<p align="center">
  <a href="https://github.com/ImAlien/ShadowMapScene/raw/refs/heads/master/dist/ShadowLab.html"><strong>下载离线版 · 13.9 MiB</strong></a>
  &nbsp; · &nbsp; <a href="#从一条檐口开始">复现檐口实验</a>
  &nbsp; · &nbsp; <a href="docs/rendering.md">渲染笔记</a>
  &nbsp; · &nbsp; <a href="#本地开发">本地开发</a>
</p>

![实机分屏演示，分隔线扫过大卫头像、半圆台阶和格栅投影。左侧 Hard，右侧 CSM 加改进版 PCSS](docs/split-demo.gif)

<p align="center"><sub>实机录制　左侧 Hard　·　右侧 CSM + 改进版 PCSS　·　每张贴图 512²　·　太阳角半径 3.5°</sub></p>

Shadow Lab 是一个用 **Three.js、WebGL 2 和 GLSL** 搭建的实时阴影实验场。拖动白线，让两种算法先后画出同一块石阶。镜头、几何和阳光都保持一致，你能看清阴影从哪儿开始变软，也能看清为了柔和的边缘牺牲了多少细节。

**右键点击顶部的「下载离线版」，选择「链接另存为」**，保存为 `ShadowLab.html`，然后双击打开。如果浏览器直接显示源码，按 `Ctrl + S` 保存，保留 `.html` 扩展名。

模型、纹理、着色器和预烘焙数据都在文件里，有支持 WebGL 2 的浏览器就能断网运行。也可以[下载整个仓库的 ZIP 包](https://github.com/ImAlien/ShadowMapScene/archive/refs/heads/master.zip)，解压后双击根目录的 `index.html`。

## 从一条檐口开始

石檐的边是直的，投在墙上的影子却长出一排小齿。把光源调大，齿纹淡了，雕像底座的接触阴影也糊了。能不能只把檐口画得更准？

1. 在左下角相机菜单选择 **檐口对照**。预设会重置参数并打开分屏，左侧保留单级原版 PCSS，右侧只开启 CSM。
2. 按 **`7` → `6` → `5`**，右侧依次切换为仅开级联、仅改过滤、两项全开。来回拖动分隔线，盯住同一段檐口。
3. 切换到 **仅看阴影**，石材纹理和环境光会消失。再把贴图从 1024 调到 2048，观察齿纹的间距和阴影的宽度分别怎样变化。

![四组檐口实测，左列为单级、右列为 CSM，上排为原版 PCSS、下排为改进版 PCSS](pcss-factors.png)

| 每张贴图 1024² | 单级 | 三级 CSM |
| --- | ---: | ---: |
| 原版 PCSS | `3`　1.087 px | `7`　0.444 px |
| 改进版 PCSS | `6`　0.756 px | `5`　**0.311 px** |

**在这个机位，CSM 对檐口直边的改善更大。** 单独提高近处的阴影纹素密度，边缘起伏减少约 59%。只改 PCSS 过滤，减少约 30%。两项全开，减少约 71%。

这个数字只衡量静态边缘的平直度。测试在 1280 × 800 视口下拟合 50% 可见度边界，表中为纵向偏差的均方根值。CSM 最多使用三张同尺寸深度图，显存和绘制成本也更高。[查看四档分辨率、测量方法和偏移实验](docs/rendering.md)

> **试着把投射端法线偏移从 0 调到 0.4 纹素。** 在这个机位，两项全开时阴影边界移动了约半个像素，起伏却只从 0.311 变到 0.309 px。仔细看，投影位置和边缘平滑程度是两件事。[查看放大对比](normal-bias-comparison.png)

## 在庭院里找三种阴影

![Shadow Lab 主界面，地中海庭院、大卫头像和实时阴影参数](preview.jpg)

| 选择机位 | 动手试试 | 观察哪里 |
| --- | --- | --- |
| **台阶俯视** | 按 `C` 分屏，左选 PCF，右选原版 PCSS，把太阳角半径调到 3° | 沿底座接触地面的地方向外看。PCF 的过滤半径固定，PCSS 的半影随遮挡距离变化。 |
| **雕像特写** | 选 Hard，降低深度偏移，再逐渐增加投射端法线偏移 | 看鼻梁、眼窝和卷发。偏移能缓解自阴影条纹，过大时细小投影会缩短。 |
| **柱廊侧视** | 选 VSM，降到 512，先增大模糊半径，再提高漏光抑制 | 找到栏杆和叶片后方本该很暗的区域，观察漏光和暗部细节怎样一起变化。 |

这里的 **VSM** 指方差阴影贴图（Variance Shadow Maps）。它需要 `EXT_color_buffer_float`，不支持该扩展时对应按钮会禁用。

### 看看光源看到了什么

| 仅看阴影 | 级联分区 | 深度贴图 |
| :---: | :---: | :---: |
| ![直接光可见度](docs/visibility.jpg) | ![按相机视深着色的三级分区](docs/cascades.jpg) | ![从太阳方向看到的中级深度](docs/depth.jpg) |
| 白色受光，黑色遮挡 | 青绿、橙、蓝分别代表近、中、远级 | 越亮越靠近太阳相机 |

左下角视图菜单可以切换这些画面。级联分区和深度贴图会退出分屏。开启 CSM 后，点击深度图左上角的 **近 / 中 / 远**，可以读出每个纹素在光源投影平面上覆盖多少毫米。

## 操作速查

| 操作 | 效果 |
| --- | --- |
| 左键拖动 / 右键拖动 / 滚轮 | 旋转 / 平移 / 缩放 |
| `C` | 开关分屏。上方两个菜单可分别选算法，也可选择无阴影作为基准 |
| 拖动分隔线手柄，或聚焦后按 `←` `→` | 移动对照位置，方向键每次微调可用宽度的 2% |
| `1` / `2` / `4` | Hard / PCF / VSM |
| `3` / `7` / `6` / `5` | 原版 PCSS / 仅开 CSM / 仅改 PCSS / 两项全开 |
| 空格 | 旋转或暂停太阳。手动修改方位角会停止旋转 |
| `H` / `F` / `R` | 收起面板 / 全屏 / 恢复默认视角和参数 |

分屏时数字键控制右侧。面板里的 **CSM 三级级联** 和 **改进版 PCSS** 各有左右两个开关。两侧共用太阳、分辨率和偏移参数。

## 本地开发

运行离线版不需要安装依赖。修改源码时，建议使用 Node.js 22.12 或更高版本。

```bash
git clone https://github.com/ImAlien/ShadowMapScene.git
cd ShadowMapScene
npm ci
npm run dev
```

开发服务器实时读取 `src/`。修改后重新构建，根目录的 `index.html` 在本地双击时才会载入新版。

```bash
npm run build
npm test
```

测试先验证级联覆盖、纹素对齐和缓存，再通过本机 Chrome 断网打开构建产物，读取 WebGL 帧缓冲，检查分屏一致性、两种法线偏移、四档分辨率和檐口起伏。Windows PowerShell 可使用 `npm.cmd`，设置 `$env:BROWSER='msedge'` 可改用 Edge。

### 从哪里读代码

| 想了解的问题 | 源码入口 |
| --- | --- |
| 石柱、格栅、雕像和植被是怎么组成庭院的？ | [courtyard.js](src/courtyard.js) · [环境遮蔽烘焙](scripts/bake.py) |
| 太阳从哪里看场景，哪些阴影贴图需要重画？ | [renderer.js](src/renderer.js) · [cascades.js](src/cascades.js) |
| 如何搜索遮挡物、估计半影并切换过滤核？ | [shaders.js](src/shaders.js) · [pcss-plus.js](src/pcss-plus.js) |
| 四组 PCSS 实验如何共用相机并独立切换？ | [pcss-modes.js](src/pcss-modes.js) · [ui.js](src/ui.js) |
| 如何量出不到一个像素的边缘起伏？ | [test.js](scripts/test.js) · [级联测试](scripts/cascades.test.js) |

## 致谢

庭院中央的《大卫头像》来自丹麦国家美术馆 [SMK · KAS2232](https://open.smk.dk/en/artwork/image/KAS2232)。石材与地面使用 [Poly Haven](https://polyhaven.com/) 和 [ambientCG](https://ambientcg.com/) 的 CC0 纹理。远景由 ImageGen 生成。离线版内含 Three.js 的许可声明。

[查看模型来源、纹理作者、加工说明与远景提示词](docs/rendering.md#美术资源)
