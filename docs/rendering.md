# Shadow Lab · 渲染与实验笔记

[返回项目首页](../README.md) · [下载单文件离线版](https://github.com/ImAlien/ShadowMapScene/raw/refs/heads/master/dist/ShadowLab.html)

这里记录每张截图的复现条件、测量方法，以及不同参数在渲染管线里生效的位置。运行 `npm test` 可以在本机重新测量檐口边缘。

## 如何做单变量对比

在左下角相机菜单里选 **檐口对照**，即可复现下图机位。这个预设会重置参数，切换到 1024 分辨率、太阳方位角 288°、高度角 42°，并打开分屏。左侧使用单级原版 PCSS，右侧只开 CSM。拖动白色分隔线，可以反复查看同一段投影。

![左侧使用单级原版 PCSS，右侧同时开启 CSM 和改进版过滤](../csm-comparison.png)

上图记录了按 **5** 后的右侧与左侧基准的差异。选择 **PCSS** 后，面板中有两个独立开关。分屏时各有左、右两列，改动一侧的开关不会改变另一侧。两侧共用相机、太阳、贴图分辨率和偏移。按 **R** 恢复默认庭院，两个开关均开启。按 **C** 可直接比较单级原版和两项全开。

| 快捷键 | CSM 三级级联 | 改进版 PCSS | 观察重点 |
| --- | --- | --- | --- |
| 3 | 关 | 关 | 单级原版，作为基准 |
| 7 | 开 | 关 | 保持原版过滤，只提高近、中距离的阴影纹素密度 |
| 6 | 关 | 开 | 保持单张全场贴图，只换遮挡搜索和半影过滤 |
| 5 | 开 | 开 | 观察两项叠加的效果 |

**原版接触抗锯齿** 只控制原版 PCSS。**最小过滤半径** 只控制改进版 PCSS，默认 2 纹素。调大可以平滑窄半影，也会模糊细节。两种过滤都支持单级和级联贴图。

在左下角选择 **级联分区** 可查看近、中、远级的范围与过渡。开启 CSM 后选择 **深度贴图**，点击左上角的近、中、远按钮切换贴图。按钮上的毫米数表示光源投影平面中一个纹素所覆盖的宽度。

### 檐口实测

![同一檐口四种组合，横向切换 CSM，纵向切换 PCSS 过滤](../pcss-factors.png)

**这段檐口的锯齿改善主要来自 CSM。** 上图按列切换贴图，按行切换过滤。1024 时，仅开 CSM 让边缘起伏减少约 59%，仅改 PCSS 减少约 30%，同时开启减少约 71%。CSM 减小了近处一个纹素覆盖的世界范围，改进版过滤进一步平滑残余齿纹。两项效果有重叠，百分比不能相加。

| 每张贴图分辨率 | 单级原版 | 仅开 CSM | 仅改 PCSS | 同时开启 |
| ---: | ---: | ---: | ---: | ---: |
| 512 | 2.517 | 0.895 | 2.506 | 0.626 |
| 1024 | 1.087 | 0.444 | 0.756 | 0.311 |
| 2048 | 0.554 | 0.219 | 0.390 | 0.153 |
| 4096 | 0.274 | 0.056 | 0.191 | 0.077 |

表中数值是边缘起伏的均方根偏差，单位为屏幕像素，越小越平直。在 1280 × 800 窗口下保持面板展开，用「仅看阴影」提取同一段檐口上 50% 可见度的边界，拟合直线后计算纵向偏差。光源角半径为 1.5°，深度偏移 4 mm，投射端与接收端法线偏移均为 0，原版接触抗锯齿开启，改进版最小过滤半径为 2 纹素。结果只适用于该机位和参数，衡量的是静态直边的平直度，无法衡量半影宽度和运动稳定性。4096 时仅开 CSM 的偏差已低至 0.056 像素。

### 怎样量出不到一个像素的起伏

[测试脚本](../scripts/test.js) 直接读取 WebGL 帧缓冲。对画面第 260 到 759 列的每一列，它会在目标檐口附近找到从暗到亮、跨过 50% 可见度的两个相邻像素，再用线性插值得到边界坐标。把这些点拟合为一条直线，再计算它们沿屏幕纵向偏离直线的均方根值。

这样可以把边界的整体平移和锯齿分开。假设把整条投影往上挪了两像素，拟合线会跟着移动，边缘本身的起伏仍然一样。比较不同显卡或窗口时，请同时记录视口大小、设备像素比和面板是否展开。

## 区分檐口锯齿和自阴影

![同一机位下对比 PCSS 的接收端法线偏移、接触抗锯齿和贴图分辨率](../pcss-comparison.png)

按 R 恢复默认太阳角度，按 3 选择原版 PCSS，选择 **檐口细节**，将分辨率设为 512。关闭 **原版接触抗锯齿**，可以看到檐下投影的阶梯。此时一个阴影纹素约覆盖光源投影平面上的 44 毫米，近距离投影的半影可能只宽几毫米。开启接触抗锯齿后，原版 PCSS 对窄半影使用 3×3 加权过滤，在 1.25 到 1.65 个纹素的半径之间平滑过渡到圆盘采样。512 下边缘会偏软，2048 或 4096 更能保留细节。

### 投射端与接收端偏移

| 控件 | 单位 | 生效位置 |
| --- | --- | --- |
| 投射端法线偏移 · Unity | 当前级的阴影纹素 | 生成深度贴图时沿顶点法线反方向移动投射顶点，主相机几何保持原位。 |
| 接收端法线偏移 | 毫米 | 原有的法线偏移。沿接收面的几何法线正方向移动查询点，改变查询 UV 和深度。 |
| 深度偏移 | 毫米 | 只调整查询时的比较深度。 |

投射端采用 Unity 2021.3 Built-in 方向光的 `UnityClipSpaceShadowCasterPos` 规则。对单位顶点法线 N 和指向光源的单位向量 L，每级使用自己的投影宽度计算世界空间位移。

```text
texelSize = (right - left) / resolution
sinTheta  = sqrt(max(0, 1 - dot(N, L)²))
Pcaster   = P - N * normalBias * texelSize * sinTheta
```

两种法线偏移默认为 0，分屏两侧共用。要验证投射端偏移，可以打开「深度贴图」，将投射端从 0 调至 0.4 纹素，逐级观察深度图。接收端偏移不改变深度图。偏移可缓解表面错误遮挡自身引起的条纹。过大的投射偏移可能缩小阴影，硬边上法线不连续的相邻面还可能漏光。详见 [Unity 的 shadowNormalBias 说明](https://docs.unity3d.com/cn/2022.2/ScriptReference/Light-shadowNormalBias.html)及[阴影故障排除](https://docs.unity3d.com/cn/2021.3/Manual/ShadowPerformance.html)。

### 檐口仍有齿纹时

选「檐口对照」，再按 **5**，右侧即可看到 CSM 和改进版 PCSS 同时开启的效果。以该机位的檐口中段为例，凸梁伸出约 95 毫米。沿光线从墙面到投影轮廓约 134 毫米，太阳角半径 1.5° 对应的物理半影半径约 3.5 毫米。1024 的近级每纹素约 8.9 毫米，物理半影半径仅约 0.4 纹素。此时最小过滤半径决定了实际过滤宽度。

![同一局部放大两倍，比较投射偏移、分辨率与最小过滤半径。偏移与半径的单位均为纹素。](../normal-bias-comparison.png)

上排将投射偏移从 0 调到 0.4 纹素，阴影边界平均上移约 0.51 像素，边缘起伏从 0.311 变为 0.309 像素。下排保持偏移为零，每级提高到 2048 后起伏降到 0.153 像素，将最小过滤半径由 2 调到 2.5 后进一步降至 0.090 像素。提高分辨率会增加绘制和显存开销，增大最小半径会柔化窄半影。这些数字只描述上面的固定机位。

## 渲染实现

庭院使用米作为世界单位。太阳使用覆盖 22.6 米宽场景的正交相机。分辨率影响每个阴影纹素覆盖的世界尺寸。深度偏移以毫米显示，过大会让投影与物体脱离。

| 算法 | 实现和观察重点 |
| --- | --- |
| Hard | 单点比较，容易观察锯齿和低分辨率下的跳动。 |
| PCF | 固定纹素半径，圆盘内 40 次双线性深度比较，逐纹素校正接收面斜率。 |
| PCSS | 28 次遮挡物搜索，按平均遮挡距离乘以光源角半径的正切估算半影，复用 PCF。搜索距离按 5.5 米限制。 |
| VSM | 在 RG32F 中储存深度的一阶矩和二阶矩，分两次高斯过滤后估计光照可见度。需要浏览器支持 EXT_color_buffer_float。 |
| 改进版 PCSS | 通过 28 次锥形遮挡搜索估算半影，窄半影使用确定性加权过滤，宽半影使用 40 次圆盘采样。 |

**级联划分** 按相机视深在 5.8 米和 10.5 米处分级，在近级和中级各自末尾的 14% 区间平滑混合相邻级的可见度。近、中级用包围球确定正交投影宽度，中心在光源空间对齐到整纹素。远级复用覆盖 22.6 米的全场投影。超宽视口下，当局部投影覆盖宽度达到全场宽度时，该级直接复用全场贴图。

**改进版 PCSS** 对搜索和过滤半径都设置下限。默认最小半径为 2 纹素，对应 5×5 加权核。在 2 到 2.4 纹素之间过渡到圆盘过滤。宽半影采样时沿光锥朝光源方向调整比较深度，限制前移量，减少近距离漏光。

**仅看阴影** 显示直接光的可见度，白色表示可见，黑色表示被遮挡。**深度贴图** 显示太阳视角的深度，越近越亮。普通渲染额外使用静态顶点环境遮蔽和天空可见度，因此选择无阴影时凹陷处仍有明暗变化。山海为远景贴图，不参与阴影计算。

分辨率按每级计算。开启 CSM 最多使用三张同尺寸深度图，显存和绘制开销高于单级方案。相机移动时只重绘投影变化的局部级联。两侧都未使用 CSM 时释放局部贴图。场景静止时会复用深度图和 VSM 过滤结果。左上角 FPS 反映当前显示帧率，受屏幕刷新率限制。开启太阳自动旋转可让每帧都重新生成深度图。

## 重新烘焙庭院

调整几何体位置、顶点顺序或雕像模型后，需要重新烘焙 `public/ambient.bin`。只改着色器、太阳角度或界面时可跳过这一步。以下命令使用 Python 虚拟环境。

```powershell
python -m venv .work/venv
.work/venv/Scripts/python.exe -m pip install numpy embreex==4.4.0.post1
npm.cmd run geometry
.work/venv/Scripts/python.exe scripts/bake.py .work/courtyard.bin public/ambient.bin --samples 256
npm.cmd run build
```

## 美术资源

- 丹麦国家美术馆 SMK [《Head of David》KAS2232](https://open.smk.dk/en/artwork/image/KAS2232)，[扫描件镜像](https://commons.wikimedia.org/wiki/File:Michelangelo_Buonarroti,_Hoved_fra_statuen_af_David,_,_KAS2232,_Statens_Museum_for_Kunst,_3D_model.stl)，Public Domain Mark 1.0。本项目已简化为 165,000 个三角形，调整方向和尺寸后重算法线，保存为 `public/models/david.glb`。
- 地面使用 Rob Tuytel 的 [Floor Tiles 02](https://polyhaven.com/a/floor_tiles_02)。石材使用 [Travertine 009](https://ambientcg.com/a/Travertine009) 的颜色与 Rob Tuytel 的 [White Plaster 02](https://polyhaven.com/a/white_plaster_02) 的微表面法线。三套纹理均为 CC0。
- [海岸远景](../public/textures/coast.png) 由 ImageGen 生成。原始提示词保留在下方。

<details>
<summary>远景贴图生成提示词</summary>

> Use case: photorealistic-natural. A wide 3:1 panoramic photograph for the distant background texture of a 3D Mediterranean courtyard above the Amalfi coast. From a high viewpoint looking out across the sea. The whole lower half is calm sunlit deep turquoise blue saltwater with delicate ripples. Along the horizon, hazy layered mountainous Italian islands and coastal limestone headlands, pine groves and tiny warm cream hillside villages in the distance. The left and right headlands reach inwards; an open misty gap directly in the middle. Upper half is luminous pale blue sky with a few wispy clouds. Bright warm late afternoon light from the left, sun outside frame, soft aerial perspective, photographic detail, natural colors. Wide level horizontal panorama, perfectly straight horizon at mid height. Only distant landscape, sea and sky. No elements in foreground, no railings, never show the actual courtyard. No text or logos.

</details>
