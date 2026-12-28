# XEGE VS Code 插件：26.12 Native 候选版
本插件用于创建、构建和运行 [XEGE](https://xege.org) C++ 图形项目，内置根据正式核心标签构建、经过核验的 XEGE 26.12.0 预编译 SDK 与对应源码。插件版本与 EGE 库版本分开，确切版本、源码提交及压缩包 SHA256 记录在 sdk-pin.json。

## 使用
1. 在 VS Code 的扩展界面选择“从 VSIX 安装”，安装候选包。尚未上架 Marketplace。
2. 安装 CMake（3.13 或更高版本）和支持 C++17 的本机编译器。
3. 打开一个工作目录，执行 **EGE: 在当前项目中配置**（预编译 SDK）或者 **EGE: 在当前工作区中使用 EGE 源代码配置项目**，选择示例。
4. 执行“任务：运行任务”中的 Run Project (Release) 或 Run Project (Debug)，或打开单个 C++ 文件执行“EGE: 编译并运行当前文件”。均通过 Native CMake 构建，直接运行本机程序，不依赖 Wine 或 Unix 下的 MinGW 交叉编译。

旧项目的已有源码不会被覆盖。重新生成时，经用户确认后将冲突的配置文件及旧 EGE 目录备份到 .ege-backup/，不改其他文件，不自动 stash 或提交 Git。Native Debug/Release 使用各自 build 子目录；若已手动在这些目录使用旧工具链，可保留备份并清理对应构建目录后重新配置。

## 支持平台
- macOS 11+（Apple Clang/Xcode SDK 需包含 AVFAudio），Universal 静态库支持 Intel 和 Apple Silicon。
- Linux x86_64：GCC 或 Clang、CMake、pkg-config、Cairo、X11、线程；需要 X11 或 XWayland 图形会话。如 Debian/Ubuntu：`sudo apt install build-essential cmake pkg-config libcairo2-dev libx11-dev`。ARM 等其他架构可尝试源码模式，不承诺存在预编译库。
- Windows：MSVC v142 14.29+（VS 2019 16.11 或更新版本，安装 C++ 桌面开发工作负载）；MinGW x64 须选择 ABI 对应的 SDK 变体。不要混用不同 GCC/CRT/线程模式。

MinGW 用户在正确编译器位于 PATH 的环境中启动 VS Code，并设置 CMAKE_GENERATOR=MinGW Makefiles, CC=gcc, CXX=g++，按 SDK 的工具链元数据设置 `ege.mingwVariant`。单文件模式也支持 `ege.cmakeGenerator`；`ege.cmakePath` 可以指定 CMake 路径。调试依赖 C/C++ 扩展，Windows 可区分 MSVC 与 MinGW、Mac 使用 LLDB，Linux 使用 GDB。

## 下载、版本与旧配置
默认离线使用内置 SDK，版本化缓存属于插件自身，不会写入系统编译器路径。旧全局配置命令现在只准备私有 SDK 缓存；历史缓存和已安装的编译器文件不会被清理。
`ege.downloadFromOfficial` 仍保留，开启后只下载当前插件固定版本的 ZIP，必须匹配 sdk-pin.json 内 SHA256。`ege.sdkDownloadUrl` 可以指定提供相同字节的 HTTPS 镜像；旧 `ege.update_url` 保留但不用于 Native 下载，旧 1.0.3 插件的官网版本查询及 ZIP 接口不受影响。SDK 压缩包正式公开前请保持该下载开关关闭。

## 开发与验收
源码与 SDK 由固定 Git 提交生成，不重复提交巨大的二进制副本。根据 sdk-pin.json 获取对应 SDK 与带子模块的 XEGE 源码，然后运行：
```sh
python3 scripts/import-sdk.py --sdk /path/to/xege-sdk --core /path/to/xege
npm ci --ignore-scripts
npm test
npx vsce package --no-dependencies
```
真实扩展宿主测试：分别设置 EGE_HOST_MODE=lib 或 source，运行 npm run test:host；Linux 可用 Xvfb。验收覆盖工作区创建、原生构建、可见 GUI、单文件运行。CI 不发布 Marketplace。
摄像头与音频硬件功能仍取决于系统权限与设备，安装插件不会自动开启。

固定 WinLibs MinGW 工具链支持 ASCII 路径（包括空格）；其自带 mingw32-make 和 Ninja 都可能破坏 UTF-8 路径。中文等非 ASCII 工作区请使用 MSVC，或自行验证支持 Unicode 的 MinGW 工具链。Windows 运行任务使用 PowerShell 控制台适配层等待原生 GUI 程序并传回退出码，不修改执行策略。
