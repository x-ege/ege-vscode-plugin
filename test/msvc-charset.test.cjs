const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { singleFileCMake } = require('../dist/nativeBuild.js');

const root = path.resolve(__dirname, '..');
const modes = [
    { name: 'project-prebuilt', withSource: false, standalone: false },
    { name: 'project-source', withSource: true, standalone: false },
    { name: 'single-prebuilt', withSource: false, standalone: true },
    { name: 'single-source', withSource: true, standalone: true },
];

function definition(mode, dir) {
    if (mode.standalone) {
        return singleFileCMake(path.join(dir, 'main.cpp'), path.join(dir, 'ege'), mode.withSource, false);
    }
    const template = mode.withSource ? 'CMakeLists_src.txt' : 'CMakeLists_lib.txt';
    return fs.readFileSync(path.join(root, 'cmake_template', template), 'utf8');
}

test('all generated MSVC targets default to a private UTF-8 source charset', () => {
    for (const mode of modes) {
        const target = mode.standalone ? 'ege-single' : 'ege-demo';
        const cmake = definition(mode, root);
        assert.match(cmake, new RegExp('get_target_property\\(_ege_compile_options ' + target + ' COMPILE_OPTIONS\\)'), mode.name);
        assert.match(cmake, new RegExp('target_compile_options\\(' + target + ' PRIVATE /source-charset:utf-8\\)'), mode.name);
        assert.match(cmake, /separate_arguments\(_ege_options WINDOWS_COMMAND/, mode.name);
        assert.match(cmake, /CMAKE_CXX_FLAGS_\$\{_ege_config_upper\}/, mode.name);
        assert.doesNotMatch(cmake, /target_compile_options\([^\n]* PRIVATE \/(?:utf-8\b|execution-charset:)/, mode.name);
    }
});

test('MSVC generated targets preserve GBK execution charset and unrelated target source charset', {
    skip: process.env.EGE_TEST_MSVC_CHARSET !== '1',
}, () => {
    assert.equal(process.platform, 'win32', 'This fixture requires the Windows MSVC lane');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ege-msvc-charset-'));
    // A literal must be encoded as two GBK bytes, plus the NUL terminator.
    const prefix = '#include <cstddef>\nint main() {\n    const char text[] = "';
    const suffix = '";\n    return sizeof(text) == 3 && (unsigned char)text[0] == 0xd6 && (unsigned char)text[1] == 0xd0 ? 0 : 1;\n}\n';
    const run = (command, args, cwd) => {
        execFileSync(command, args, { cwd, stdio: 'pipe', encoding: 'utf8', timeout: 120000 });
    };
    try {
        for (const mode of modes) {
            const dir = path.join(temp, mode.name);
            const sdk = path.join(dir, 'ege');
            fs.mkdirSync(path.join(sdk, 'cmake'), { recursive: true });
            fs.mkdirSync(path.join(dir, 'existing'));
            // Isolated charset-neutral interface fixture.
            // The exact formal SDK is separately tested by extension-host CI.
            fs.writeFileSync(path.join(sdk, 'cmake', 'EgeSDK.cmake'),
                'add_library(ege-sdk INTERFACE)\nadd_library(EGE::EGE ALIAS ege-sdk)\n');
            fs.writeFileSync(path.join(sdk, 'CMakeLists.txt'), 'add_library(xege INTERFACE)\n');

            fs.writeFileSync(path.join(dir, 'main.cpp'), prefix + '中' + suffix);
            // A separate pre-existing target chooses GBK source and execution.
            // Its source is GBK bytes, unlike the extension-owned UTF-8 source.
            fs.writeFileSync(path.join(dir, 'existing', 'user.cpp'), Buffer.concat([
                Buffer.from(prefix), Buffer.from([0xd6, 0xd0]), Buffer.from(suffix),
            ]));
            const target = mode.standalone ? 'ege-single' : 'ege-demo';
            const dependency = mode.withSource ? 'xege' : 'EGE::EGE';
            fs.writeFileSync(path.join(dir, 'CMakeLists.txt'), definition(mode, dir) + `
if(NOT MSVC)
    message(FATAL_ERROR "MSVC test requires Microsoft C++")
endif()
target_compile_options(${target} PRIVATE /execution-charset:.936)
add_executable(user-owned existing/user.cpp)
target_link_libraries(user-owned PRIVATE ${dependency})
target_compile_options(user-owned PRIVATE /source-charset:.936 /execution-charset:.936)
set_target_properties(user-owned PROPERTIES RUNTIME_OUTPUT_DIRECTORY "\${CMAKE_BINARY_DIR}/bin/$<CONFIG>")
`);
            const build = path.join(dir, 'build');
            run('cmake', ['-S', dir, '-B', build, '-G', 'Visual Studio 17 2022', '-A', 'x64'], dir);
            run('cmake', ['--build', build, '--config', 'Release', '--parallel', '2'], dir);
            for (const exe of [target, 'user-owned']) {
                run(path.join(build, 'bin', 'Release', exe + '.exe'), [], dir);
            }
        }
    } finally {
        fs.rmSync(temp, { recursive: true, force: true });
    }
});

test('MSVC generated targets distinguish explicit UTF-8 options from macro values', {
    skip: process.env.EGE_TEST_MSVC_CHARSET !== '1',
}, () => {
    assert.equal(process.platform, 'win32', 'This fixture requires the Windows MSVC lane');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ege-msvc-user-utf8-'));
    const run = (command, args, cwd) => {
        execFileSync(command, args, { cwd, stdio: 'pipe', encoding: 'utf8', timeout: 120000 });
    };
    try {
        for (const mode of modes) {
            for (const flag of ['global', 'quoted', 'directory', 'release', 'global-macro', 'directory-macro', 'release-macro']) {
                const dir = path.join(temp, mode.name, flag);
                const sdk = path.join(dir, 'ege');
                fs.mkdirSync(path.join(sdk, 'cmake'), { recursive: true });
                fs.writeFileSync(path.join(sdk, 'cmake', 'EgeSDK.cmake'),
                    'add_library(ege-sdk INTERFACE)\nadd_library(EGE::EGE ALIAS ege-sdk)\n');
                fs.writeFileSync(path.join(sdk, 'CMakeLists.txt'), 'add_library(xege INTERFACE)\n');
                const macro = flag.endsWith('-macro');
                const check = macro
                    ? 'sizeof(text) == 3 && (unsigned char)text[0] == 0xd6 && (unsigned char)text[1] == 0xd0'
                    : 'sizeof(text) == 4 && (unsigned char)text[0] == 0xe4 && (unsigned char)text[1] == 0xb8 && (unsigned char)text[2] == 0xad';
                fs.writeFileSync(path.join(dir, 'main.cpp'),
                    'int main() { const char text[] = "中"; return ' + check + ' ? 0 : 1; }\n');
                const target = mode.standalone ? 'ege-single' : 'ege-demo';
                let cmake = definition(mode, dir);
                if (flag === 'directory' || flag === 'directory-macro') {
                    const option = macro ? '[=[/DCHARSET="/utf-8"]=]' : '/utf-8';
                    cmake = cmake.replace('add_executable(' + target,
                        'add_compile_options(' + option + ')\nadd_executable(' + target);
                }
                if (macro) {
                    // Force a known execution encoding; the UTF-8 source still needs its default.
                    cmake += `\ntarget_compile_options(${target} PRIVATE /execution-charset:.936)\n`;
                }
                fs.writeFileSync(path.join(dir, 'CMakeLists.txt'), cmake);
                const build = path.join(dir, 'build');
                const args = ['-S', dir, '-B', build, '-G', 'Visual Studio 17 2022', '-A', 'x64'];
                if (flag === 'global') args.push('-DCMAKE_CXX_FLAGS=/utf-8');
                if (flag === 'quoted') args.push('-DCMAKE_CXX_FLAGS="/utf-8"');
                if (flag === 'release') args.push('-DCMAKE_CXX_FLAGS_RELEASE=/utf-8');
                if (flag === 'global-macro') args.push('-DCMAKE_CXX_FLAGS=/DCHARSET="/utf-8"');
                if (flag === 'release-macro') args.push('-DCMAKE_CXX_FLAGS_RELEASE=/DCHARSET="abc /utf-8 def"');
                run('cmake', args, dir);
                run('cmake', ['--build', build, '--config', 'Release', '--parallel', '2'], dir);
                run(path.join(build, 'bin', 'Release', target + '.exe'), [], dir);
            }
        }
    } finally {
        fs.rmSync(temp, { recursive: true, force: true });
    }
});
