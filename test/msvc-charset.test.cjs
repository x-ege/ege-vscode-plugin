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

test('all generated MSVC targets select only the UTF-8 source charset privately', () => {
    for (const mode of modes) {
        const target = mode.standalone ? 'ege-single' : 'ege-demo';
        const cmake = definition(mode, root);
        assert.match(cmake, new RegExp('if\\(MSVC\\)\\s+target_compile_options\\(' +
            target + ' PRIVATE /source-charset:utf-8\\)\\s+endif\\(\\)'), mode.name);
        assert.doesNotMatch(cmake, /\/utf-8\b|\/execution-charset:/, mode.name);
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
            // Isolated *corrected-interface* fixture: no transitive charset.
            // The actual RC1 pin is deliberately unchanged and separately tested
            // by the existing real SDK extension-host CI.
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
