# XEGE for Visual Studio Code — native 26.12 candidate
Create, build and run [XEGE](https://xege.org) C++ graphics projects natively. The extension embeds a verified XEGE 26.12.0 SDK and its matching source, based on the formal, tag-derived SDK and immutable SDK/core/ccap revisions in [sdk-pin.json](sdk-pin.json). The extension version is separate from the XEGE library version.

## Install and run
Install the candidate VSIX with **Extensions: Install from VSIX…** in a separate test profile if upgrading from 1.0.3/1.1.0. It is not a Marketplace release.

1. Install CMake (3.13 or later) and a native C++17 compiler. See prerequisites below.
2. Open a workspace folder; choose **EGE: Setup with this project** for the precompiled SDK or **EGE: Setup ege project with EGE source code in current workspace** to compile XEGE from source. Choose a demo.
3. Use **Tasks: Run Task → Run Project (Release)** or **Run Project (Debug)**. The actual native program runs in the integrated terminal. Alternatively, open a C++ file and use **EGE: Build and run current file**. The file is built with CMake and launched directly (no shell, cross compiler, Wine, or temporary .exe on Unix).
4. For debugging, install the C/C++ extension; select the appropriate Debug launch (MSVC or MinGW on Windows, LLDB on Mac, GDB on Linux).

Existing C++ source is not overwritten. On regenerated projects, conflicting template files and the old EGE directory are backed up under .ege-backup/ before replacement after explicit confirmation; unrelated workspace files and Git history are not changed. A previously configured cross-build directory is not reused: native tasks use build/Debug and build/Release. If those directories were manually used for another compiler, clean or rename only those build directories before configuring.

## Platform prerequisites
| Platform | Native compiler and dependencies |
| --- | --- |
| macOS 11+ | Apple Clang + Xcode command line tools / SDK with AVFAudio; universal library supports Intel x86_64 and Apple Silicon arm64. |
| Linux x86_64 | GCC or Clang with C++17, CMake, pkg-config, Cairo, X11 and threads. Ubuntu/Debian: `sudo apt install build-essential cmake pkg-config libcairo2-dev libx11-dev`. Clang can be selected by CC=clang and CXX=clang++. A real X11 or XWayland display is required to run the GUI. |
| Windows | MSVC v142 14.29+ (VS 2019 16.11+) with Desktop development with C++, or x64 MinGW matching the selected SDK ABI variant. MinGW source build supports other compatible native toolchains. |

Linux precompiled SDK is x86_64 only; other native architectures should use the source template, subject to core support. Do not mix Windows MinGW ABI, CRT or threading distributions: set `ege.mingwVariant` to the corresponding SDK variant (see the SDK toolchain metadata), and run VS Code with the matching compiler on PATH and `CMAKE_GENERATOR=MinGW Makefiles, CC=gcc, CXX=g++`. For single files, `ege.cmakeGenerator` optionally selects the generator. Project tasks use the CMake default / CMAKE_GENERATOR; CMake Tools can also configure the generated project. `ege.cmakePath` can specify a custom CMake executable. Windows MSVC and MinGW use .exe; macOS/Linux do not.

The examples support graphical windows and EGE rendering natively. Camera access depends on hardware, permissions and context; audio depends on a working native output device. Neither is enabled by installation alone.

## SDK cache and downloads
**EGE: Install verified SDK into extension cache** prepares a versioned private extension cache, not a system-wide compiler installation. **Cleanup caches** removes this extension's private cache only. Old caches and previously installed compiler-global files are left alone.

By default no network is needed: the VSIX bundles both precompiled SDK and source. `ege.downloadFromOfficial` still selects download instead of the bundle; the new downloader uses the exact versioned URL plus the hard-coded SHA256 in sdk-pin.json. `ege.sdkDownloadUrl` may select an HTTPS mirror only if it serves the same exact ZIP. The old `ege.update_url` configuration is retained/deprecated (not consulted for native downloads); the legacy 1.0.3 external API remains unaffected. An unavailable SDK release URL or failed digest will produce an error rather than silently accepting arbitrary latest content. Keep the setting off until the tested archive has been published.

## Reproduce the candidate
The generated bundles are not committed as duplicate large binary blobs:
- checkout the exact SDK and recursive core commits from sdk-pin.json into separate directories;
- `python3 scripts/import-sdk.py --sdk /path/to/xege-sdk --core /path/to/xege` verifies provenance and materializes source/precompiled/demo assets from Git;
- `npm ci --ignore-scripts && npm test && npx vsce package --no-dependencies`.

Python 3.12+, Node 22 recommended. `EGE_HOST_MODE=lib npm run test:host` and `EGE_HOST_MODE=source npm run test:host` run real isolated VS Code host acceptance tests. On Linux run under Xvfb or a real X11 session. CI exercises native GCC/Clang, Windows MSVC/MinGW and macOS architectures without publishing. See [LICENSE](LICENSE) and the corresponding XEGE/third-party licenses shipped with the verified SDK/source.

The fixed WinLibs MinGW distribution is supported for ASCII paths (including spaces). Its bundled mingw32-make and Ninja corrupt non-ASCII paths; use MSVC for Chinese/Unicode workspace paths, or independently verify a Unicode-capable MinGW toolchain. The Windows run task uses a PowerShell console adapter to wait for the native GUI process and return its exit code, without changing execution policy.
