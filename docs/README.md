# 弧光 02｜离线产品概念片

一条由 Canvas 2D 原生绘制的 **18 秒、24 fps、432 帧**可配置产品介绍短片。虚构产品采用双段灯臂、三处圆形铰点、拉丝金属渐变和可转灯头；椭圆出光面沿自身光轴把柔和光锥投到按比例绘制的打开书页上。五个叙事段共用同一组连续运动几何，镜头固定，动作和高亮光线按帧确定。

解压后先对照根目录 INVENTORY.md 的 SHA-256。推荐先执行根目录说明中的只读验收命令。单独运行两个原始检查脚本时，时间戳会随运行时钟更新，建议在工作副本运行。

## 打开

在文件管理器中双击 `index.html`，无需 npm、构建步骤、服务器或网络。CSS、JS、画布内容和产品说明均在本目录；无图片、视频、音频或字体文件引用。建议用当前桌面版 Edge 或 Chrome 体验视频录制。页面不自动播放，也不请求麦克风或音频权限。

## 操作

1. 按 **Play** / **Pause** 播放或暂停；`−1`、`+1` 做单帧步进。
2. 拖动时间线定位到任意帧。五个分镜按钮分别定位到第 1、73、157、253、351 帧；按“↺”回到首帧并暂停，按 Play 即可从头播放。
3. 选择雾银、浅铜或青曜外壳，或拖动光感设定。更改会立刻重绘当前帧，不依赖播放历史。
4. 要保存图像或导出个性化版本，可用控制面板内的两个导出按钮。

## 浏览器端导出

- **导出封面 PNG** 会生成当前帧的静图。浏览器文件名里的编号按播放器的一基帧号标记。
- **下载无声短片** 优先使用浏览器内置的 WebCodecs VP8 编码器。程序按索引计算每一帧的微秒时间戳，限制队列长度，并在编码结束后核对 432 个数据块及顺序。单轨 WebM 封装、关键帧定位和时间索引由本目录的 `webm.js` 实现。视频不含声音。实际处理时间取决于设备，输出时间线固定为 18 秒。
- 页面右下方的操作区可取消逐帧导出，也可以按 Esc。完成或取消后回到原先的暂停帧，恢复控件。
- 如果浏览器不支持该编码器，页面会尝试 Canvas.captureStream 和 MediaRecorder 进行实时录制。若逐帧编码在启动后遇错，按页面提示再次点击下载即可尝试实时路径。此时请让页面停留在前台。设备负载会影响这份实时预览的帧数和时长，在平台不支持实时编码时仍可导出 PNG。
- 直接查看或复核标准成片请使用根目录的 `arc-02-silent-18s.mp4`，此文件独立由 Node 和 FFmpeg 生成。网页可单独运行，不需要读取 MP4。

技术参考为 [WebCodecs 编码接口](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder/encode)、[Matroska 元素定义](https://www.matroska.org/technical/elements.html)和 [WebM 容器说明](https://www.webmproject.org/docs/container/)。这些说明用于核对接口和数据字段。封装实现为本题编写，不分发规范原文、示例代码、编码器或外部库。

## 确定性单帧接口

浏览器打开页面后，可在开发者工具控制台调用：

```js
OrbitFilm.renderFrame(216, { palette: "bronze", brightness: 72 });
OrbitFilm.computePoseAtFrame(216);
```

`renderFrame(frame, config)` 将画布直接绘为该帧；它不读取当前时间或动画历史。`computePoseAtFrame(frame)` 是可在 Node 中运行的纯几何函数。固定渲染输出为 1440 × 810，展示区域按屏幕宽度缩放。手动改画布帧后，页面的交互读数不会自动同步；使用控件跳帧时会同步。

## 数值自测

需要 Node.js（仅标准库，无 `npm install`）：

```powershell
node scripts/selftest.cjs
```

脚本检查帧率与总时长、分镜边界覆盖、姿态边长、关节连续性、配置钳位和导出 MIME 候选。结果会打印并写入 `evidence/selftest-result.json`。这不是浏览器像素测试；视频解码由独立脚本核对，界面检查记录另见同目录的浏览器实测。

## 可选的原生帧与 H.264 导出

浏览器作品仍然不依赖 Node Canvas 或 ffmpeg。若本机已经安装 `@napi-rs/canvas` 和 Python 3.12 的 `imageio_ffmpeg`，可在 PowerShell 把 Canvas 模块路径作为临时环境变量传入（不要把机器上的绝对路径写入项目）：

```powershell
$env:ORBIT_CANVAS_MODULE = '<本机的 @napi-rs/canvas 模块目录>'
node scripts/inspect-frames.cjs --output-dir '<独立 QA 目录>'
node scripts/render-mp4.cjs --output '<新建的 MP4 输出路径>'
node scripts/verify-mp4.cjs --input '<已渲染 MP4>'
```

检查脚本只输出六帧联系表、一张 1440 × 810 帧和确定性报告。视频脚本直接将每帧 RGBA 从 Node Canvas 经标准输入流给 ffmpeg，不写磁盘中间帧，逐帧等待 stdin 写入回调以施加背压，并限制 x264 使用 2 个线程；精确使用 1440 × 810、24 fps、432 帧，输出无声 H.264 / yuv420p。默认将 Python 3.12 `imageio_ffmpeg.get_ffmpeg_exe()` 的路径给 ffmpeg；也可用 `--ffmpeg` 或 `ORBIT_FFMPEG_EXE` 显式提供。输出目标已存在时脚本拒绝覆盖。

`verify-mp4.cjs` 调用同一 FFmpeg 完整解码一遍，并检查 H.264、yuv420p、尺寸、帧率、持续时间、解码帧数和音轨；传入 `--copy` 时还会流式比较源文件与副本的 SHA-256。实测记录放在 `docs/视频实测.md` 与机器可读 JSON 中。

这次本机确认的可选工具为：`@napi-rs/canvas` 0.1.100（模块自带 metadata 标示 MIT，未复制到作品目录）；Python 3.12.10 + `imageio-ffmpeg` 0.8.1（BSD-2-Clause），其 bundled FFmpeg 9.0.2 essentials / Gyan.dev build 的 `-L` 声明 GPLv3。成品源码不会捆绑上述模块、ffmpeg 可执行文件、二进制字体或它们的代码。整片 MP4 的实际复核结果见 `docs/视频实测.md`。

## 文件

- `index.html` / `styles.css` / `app.js`：可离线打开的成品。
- `brief/原始委托.md`：为本题构造的原始委托及演进。
- `brief/creative-input.json`：完整创意输入和量化时间线；所有物理参数均为合成设定。
- `docs/RUBRIC.md`：逐条是 / 否验收规则。
- `docs/浏览器实测.md`：Edge 375 px 与桌面控件的复验路径和读数。
- `docs/来源与授权.md`：素材、代码和可授权范围说明。
- `scripts/selftest.cjs` / `evidence/selftest-result.json`：Node 测试脚本和真实运行结果。
- `scripts/inspect-frames.cjs` / `scripts/render-mp4.cjs`：可选 native Canvas 关键帧检查、无中间序列的 ffmpeg 流式导出脚本。
