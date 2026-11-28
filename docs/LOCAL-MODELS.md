# PolyStrata 自部署模型

模型配置页的“自部署模型”已改为集成 `simplexai-labs/PolyStrata`，固定 `v0.2.20-poly.4-hotfix` / `36e654b1b7eb4cb462202445be296ba012c75edf`。下载清单、大小、SHA-256 和独立 Python 的来源保存在 `plugins/local-models/release.json`。应用运行官方源码安装器，为每个模型创建独立的源码副本和 Python 虚拟环境。

## 使用

1. 查看本机系统、CPU、内存、显卡、显存、驱动和依赖检测结果。
2. 选择存储盘或本机绝对目录。应用在其中创建 `mli-polystrata`，存放模型、运行环境、缓存和恢复记录。
3. 按家族、模型或量化版本搜索并选择模型，设置上下文，再检查磁盘空间并点击“一键部署”。
4. 下载中可暂停并继续；已完成的固定文件先校验本地缓存，无需联网测速。
5. 安装完成后启动回环服务，验证 `/v1/models` 并完成一次最小推理，成功后自动写入 OpenAI 兼容 API 地址、凭据和模型配置。当前选中的聊天模型不变。
6. 多个模型依次部署，每次只运行一个；已部署模型可单独启动、停止或删除。

原 Strata 的安装目录和 `local-models.json` 记录保留。PolyStrata 使用独立的 `polystrata-local-models.json` 和安装目录；两个项目的引擎和模型目录不混用，不自动搬移旧权重。

## 模型与上下文

离线目录从固定提交的官方 `terminal/setup.py` 和 Hy4 表静态提取，不执行上游 Python。当前共 22 个家族、77 个量化版本，包含 PolyStrata 的 `strata-poly` 模型以及其继承的 Strata 引擎模型：GLM 5.3 Flash、DeepSeek V4 Flash、LFM2.5、Flint、Kolibri、Groot、Qwen3.6、Clover、Ornith、Gemma 4、Tiel Coder、MiniCPM-V、Inkling 和 Qwen3.8 等。Qwen3.6 的 PolyStrata 与 Strata 引擎路径分开列出。

上下文预设随所选模型调整，提供 8K、16K、32K、64K、128K、200K、256K、384K、512K，以及 PolyStrata 路径的 1M；可输入自定义整数 token 数。PolyStrata 安装器允许最高 1,048,576；Hy4 仍按其官方 128K 限制校验。多个模型一起部署时取最严格的上限。超出官方常用预设时显示提示：可接受的参数范围不代表训练长度或完整长文本效果已经验证。上下文会增加实际内存需求。

首版关闭图像和推测解码，自动注册的模型能力为文本与代码。模型是否在当前显卡上可运行，仍由官方安装器和 API 验证复核。目录不把实验性 Metal 支持标记为已经完成真机验收。

维护目录：

```sh
python3 scripts/sync-polystrata-catalog.py
# 或指定该固定提交的源码目录，离线提取
python3 scripts/sync-polystrata-catalog.py --source-dir /path/to/verified-source
```

## 下载与国内网络

- GitHub 官方源与两条公共加速线路用于 Python、源码和引擎；页面允许编辑每类最多六条 HTTPS 线路。
- 模型候选线路为 HF Mirror、Hugging Face 与 ModelScope。下载前测试目标文件的有界范围读取，按吞吐与首字节时间排序，失败时切换备用线路。
- Python、PolyStrata 源码和发布引擎均按本地清单的固定大小和 SHA-256 验证。已有完整缓存先校验，再决定是否联网。损坏文件不视为已安装。
- 模型走回环下载网关，保留仓库、revision、Range 和 Content-Range，由官方安装器执行文件校验和下载账本恢复。ModelScope 文件必须与原固定文件一致，内容不一致会校验失败。
- Python 依赖采用官方锁定 requirements，提供清华、阿里云和 PyPI 线路，失败可回退。pip 缓存位于模型受管目录。此类包的解析与下载交给 pip，不将其目录页测速冒充实际 wheel 吞吐。
- 官方安装器可能另外下载平台运行库或编译依赖。这些特定厂商源不保证都有国内镜像；下载失败显示官方日志并保留可恢复文件。
- 支持系统环境代理与 Windows 系统 HTTP 代理。公共镜像是否可用取决于当前网络。
- 页面显示安装包进度、当前文件、线路结果和官方日志；模型准备阶段的网络传输量不等同于已校验完成的权重大小。
- 重启后未完成任务为暂停，需要点击继续。

## 环境与生命周期

固定独立 CPython 自动安装到受管目录；每个模型创建虚拟环境并检测 Python 包，缺失时自动安装补全。不会覆盖系统 Python。模型安装流程使用 PolyStrata 的官方 `setup.py --no-start`，随后由应用启动并管理官方 API 服务。

NVIDIA 检查 CUDA 13 发布包所需的 580+ 驱动；AMD 只开放已识别的型号，Inkling 的 AMD 路径仍阻止部署。PolyStrata 的非 macOS 引擎需要 x64；Apple Silicon 要求 macOS 15+ 和 Apple Command Line Tools。Mac 的 Metal 引擎由官方安装器构建，CMake/Ninja 可由受管 Python 补全；系统显卡驱动与 Apple 编译工具需要先通过系统安装，页面显示缺失原因。

模型服务仅监听 `127.0.0.1`，凭据不出现在启动命令参数中。应用退出会停止受管进程；额外的父进程监控在桌面进程意外退出时终止服务进程树。服务未成功启动或最小推理失败时，不写入 API 配置。

- 删除模型：停止服务，移除该模型的权重、源码、虚拟环境及 API 配置。
- 清理缓存：移除共享安装包与 pip 缓存，保留模型下载恢复记录。
- 卸载运行时：移除共享 Python、源码缓存及模型虚拟环境/源码，保留权重和 API 配置；下次启动重新补全。
- 完全卸载：删除所有登记的受管文件和 API 配置。用户选中的父目录和未知文件保留。

删除检查目录归属、路径和符号链接。安装与卸载不能并发，管理接口只允许本机同源应用调用，云模式禁用。

## 验证

```sh
node --test test/local-models.test.mjs test/speech-download.test.mjs test/model-profiles.test.mjs test/export-client.test.mjs
npm run build:web
```

测试覆盖模型表、上下文、下载镜像、断点恢复、哈希、目录归属、依赖隔离、官方安装参数、回环服务配置、API 验证、幂等注册、保存回滚、暂停、卸载和客户端导出。另已在 macOS ARM64 实际验证独立 Python 下载/解压和固定源码的 `setup.py --help`。尚未下载大型权重，Windows/Linux 和真实 GPU 推理仍需目标机器验收。

官方来源：
- https://github.com/simplexai-labs/PolyStrata/tree/v0.2.20-poly.4-hotfix
- https://github.com/simplexai-labs/PolyStrata/blob/v0.2.20-poly.4-hotfix/docs/INSTALL.md
- https://github.com/simplexai-labs/PolyStrata/blob/v0.2.20-poly.4-hotfix/docs/DEEPSEEK.md
- https://github.com/astral-sh/python-build-standalone/releases/tag/20261009
