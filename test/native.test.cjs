const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const { verifySdk, SDK_VERSION, CORE_COMMIT, SDK_SHA256 }=require('../dist/sdk.js');
const { singleFileCMake,cmakeQuote,buildKey,WINDOWS_RUN_ARGS }=require('../dist/nativeBuild.js');
test('pinned bundled payload and source version',()=>{
 assert.equal(SDK_VERSION,'26.12.0');assert.match(SDK_SHA256,/^[a-f0-9]{64}$/);
 verifySdk(path.join(root,'bundle/ege_bundle'));
 assert.equal(fs.readFileSync(path.join(root,'bundle/ege_src/source-commit.txt'),'utf8').trim(),CORE_COMMIT);
 assert.ok(fs.existsSync(path.join(root,'bundle/ege_src/3rdparty/ccap/src/ccap_core.cpp')));
});
test('native project templates and run tasks avoid Wine and cross-compilers',()=>{
 for(const name of ['CMakeLists_lib.txt','CMakeLists_src.txt','.vscode/tasks.json','.vscode/settings.json','.vscode/launch.json','.vscode/c_cpp_properties.json']){
  const text=fs.readFileSync(path.join(root,'cmake_template',name),'utf8');
  assert.doesNotMatch(text,/wine64|\bwine\b|x86_64-w64-mingw32|CMAKE_SYSTEM_NAME=Windows/);
 }
 const tasks=JSON.parse(fs.readFileSync(path.join(root,'cmake_template/.vscode/tasks.json'),'utf8')).tasks;
 for(const t of tasks) assert.equal(t.type,'process');
 assert.ok(tasks.some(t=>t.label==='Run Project (Release)'&&t.command.endsWith('/ege-demo')&&t.windows.command==='powershell.exe'&&t.windows.options.env.EGE_NATIVE_PROGRAM.endsWith('/ege-demo.exe')&&JSON.stringify(t.windows.args)===JSON.stringify(WINDOWS_RUN_ARGS)));
});
test('CMake path bracket arguments protect spaces, Chinese, dollar and bracket syntax',()=>{
 assert.equal(cmakeQuote('C:\\目录 空间\\main.cpp'),'[=[C:/目录 空间/main.cpp]=]');
 assert.equal(cmakeQuote('a]=]b'),'[==[a]=]b]==]');
 const lib=singleFileCMake('/path/中文 空格/$name.cpp','/path/sdk a',false,true);
 assert.match(lib,/include\(\[=\[\/path\/sdk a\/cmake\/EgeSDK.cmake\]=\]\)/);
 assert.match(lib,/target_link_libraries\(ege-single PRIVATE EGE::EGE\)/);
 const source=singleFileCMake('a.cpp','native src',true,false);
 assert.match(source,/add_subdirectory\(\[=\[native src\]=\] ege-source-build\)/);
 assert.notEqual(buildKey('a','b','Ninja'),buildKey('a','b','Visual Studio'));
});
