// Shared, argument-vector based native CMake execution. No shell quoting or Wine.
import * as fs from 'fs-extra';
import * as path from 'path';
import * as crypto from 'crypto';
import { spawn } from 'child_process';

// Windows ConPTY/task runners do not reliably emit process events when a GUI
// subsystem executable is used as the PTY's root process. Launch the actual
// executable through a console PowerShell process and wait for its native exit.
// The executable path is passed only as an environment value, not script text.
export const WINDOWS_RUN_SCRIPT = "$exe = $env:EGE_NATIVE_PROGRAM; if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Native executable missing' }; $p = Start-Process -FilePath $exe -WorkingDirectory (Get-Location).Path -NoNewWindow -Wait -PassThru; exit $p.ExitCode";
export const WINDOWS_RUN_ARGS = ['-NoProfile','-NonInteractive','-Command',WINDOWS_RUN_SCRIPT];

export function cmakeQuote(value: string): string {
    // CMake bracket arguments prevent expansion of $, semicolons and path spaces.
    let eq = '=';
    while (value.includes(']' + eq + ']')) eq += '=';
    return '[' + eq + '[' + value.replace(/\\/g, '/') + ']' + eq + ']';
}
export function buildKey(file: string, sdk: string, generator: string): string {
    return crypto.createHash('sha256').update(JSON.stringify([file,sdk,generator])).digest('hex').slice(0,24);
}
export function singleFileCMake(file: string, sdk: string, withSource: boolean, showConsole: boolean): string {
    return `cmake_minimum_required(VERSION 3.13)
if(APPLE AND NOT CMAKE_OSX_DEPLOYMENT_TARGET)
    set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "Minimum macOS version")
endif()
project(ege_single LANGUAGES C CXX)
${withSource ? 'set(EGE_BUILD_TEST OFF CACHE BOOL "")\nset(EGE_BUILD_DEMO OFF CACHE BOOL "")\nset(EGE_BUILD_TEMP OFF CACHE BOOL "")\nadd_subdirectory(' + cmakeQuote(sdk) + ' ege-source-build)' : 'include(' + cmakeQuote(path.join(sdk,'cmake/EgeSDK.cmake')) + ')'}
add_executable(ege-single ${cmakeQuote(file)})
target_link_libraries(ege-single PRIVATE ${withSource ? 'xege' : 'EGE::EGE'})
target_compile_features(ege-single PRIVATE cxx_std_17)
if(WIN32)
    target_compile_definitions(ege-single PRIVATE NOMINMAX${showConsole ? ' SHOW_CONSOLE' : ''})
endif()
# Default to UTF-8 source only; don't conflict with an explicit consumer charset.
if(MSVC)
    # Match independent Windows arguments, not charset spellings in quoted macro values.
    function(_ege_has_source_charset _ege_result _ege_flags)
        separate_arguments(_ege_options WINDOWS_COMMAND "\${_ege_flags}")
        foreach(_ege_option IN LISTS _ege_options ARGN)
            if("\${_ege_option}" MATCHES [=[^"?[-/](utf-8|source-charset:[^ ;"]+)"?$]=])
                set(\${_ege_result} TRUE PARENT_SCOPE)
                return()
            endif()
        endforeach()
        set(\${_ege_result} FALSE PARENT_SCOPE)
    endfunction()
    get_target_property(_ege_compile_options ege-single COMPILE_OPTIONS)
    _ege_has_source_charset(_ege_has_charset "\${CMAKE_CXX_FLAGS}" "\${_ege_compile_options}")
    if(NOT _ege_has_charset)
        if(CMAKE_CONFIGURATION_TYPES)
            foreach(_ege_config IN LISTS CMAKE_CONFIGURATION_TYPES)
                string(TOUPPER "\${_ege_config}" _ege_config_upper)
                _ege_has_source_charset(_ege_has_charset "\${CMAKE_CXX_FLAGS_\${_ege_config_upper}}")
                if(NOT _ege_has_charset)
                    target_compile_options(ege-single PRIVATE "$<$<CONFIG:\${_ege_config}>:/source-charset:utf-8>")
                endif()
            endforeach()
        else()
            string(TOUPPER "\${CMAKE_BUILD_TYPE}" _ege_config_upper)
            _ege_has_source_charset(_ege_has_charset "\${CMAKE_CXX_FLAGS_\${_ege_config_upper}}")
            if(NOT _ege_has_charset)
                target_compile_options(ege-single PRIVATE /source-charset:utf-8)
            endif()
        endif()
    endif()
endif()
set_target_properties(ege-single PROPERTIES RUNTIME_OUTPUT_DIRECTORY "\${CMAKE_BINARY_DIR}/bin/$<CONFIG>")
`;
}
export async function runProcess(command:string,args:string[],cwd:string, log:(s:string)=>void) {
    log([command,...args].map(a=>JSON.stringify(a)).join(' ') + '\n');
    return new Promise<void>((resolve,reject) => {
        const proc = spawn(command,args,{cwd,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
        let tail='';
        const capture=(b:Buffer)=>{const value=b.toString();log(value);tail=(tail+value).slice(-12000);};
        proc.stdout.on('data',capture);
        proc.stderr.on('data',capture);
        proc.on('error', e=>reject(new Error(`Cannot run ${command}: ${e.message}. Check CMake/compiler installation and PATH.`)));
        proc.on('close',code=>code === 0 ? resolve() : reject(new Error(`${command} exited with code ${code}. See EGE output; check native compiler and platform dependencies.\n${tail}`)));
    });
}
export async function buildSingleNative(file:string,sdk:string,withSource:boolean,cache:string,cmake:string,generator:string,variant:string,showConsole:boolean,log:(s:string)=>void):Promise<string> {
    const dir=path.join(cache,buildKey(file,sdk,generator+":"+variant));
    await fs.ensureDir(dir);
    const definition=singleFileCMake(file,sdk,withSource,showConsole);
    await fs.writeFile(path.join(dir,'CMakeLists.txt'), definition);
    if(process.platform==='win32' && generator==='MinGW Makefiles' && /[^ -~]/.test(file+sdk+cache)) {
        throw new Error('MinGW Makefiles cannot reliably handle Unicode paths. Use an ASCII workspace/cache path or choose MSVC for Unicode paths.');
    }
    const args=['-S',dir,'-B',path.join(dir,'build'),'-DCMAKE_BUILD_TYPE=Release','-DEGE_MINGW_VARIANT='+variant];
    if(generator) args.push('-G',generator);
    await runProcess(cmake,args,dir,log);
    await runProcess(cmake,['--build',path.join(dir,'build'),'--config','Release','--parallel','2'],dir,log);
    const program=path.join(dir,'build','bin','Release','ege-single'+(process.platform==='win32'?'.exe':''));
    if(!fs.existsSync(program)) throw new Error('Native executable missing: ' + program);
    return program;
}
