const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const root=path.resolve(__dirname,'..');
const { verifySdk, SDK_VERSION, CORE_COMMIT, SDK_SHA256 }=require('../dist/sdk.js');
const { singleFileCMake,cmakeQuote,buildKey,WINDOWS_RUN_ARGS }=require('../dist/nativeBuild.js');
test('pinned bundled payload and source version',()=>{
 assert.equal(SDK_VERSION,'26.12.0');assert.match(SDK_SHA256,/^[a-f0-9]{64}$/);
 verifySdk(path.join(root,'bundle/ege_bundle'));
 assert.equal(fs.readFileSync(path.join(root,'bundle/ege_src/source-commit.txt'),'utf8').trim(),CORE_COMMIT);
 assert.ok(fs.existsSync(path.join(root,'bundle/ege_src/3rdparty/ccap/src/ccap_core.cpp')));
});
test('pinned SDK refuses altered build identity and formal tag/run metadata',()=>{
 const bundle=path.join(root,'bundle/ege_bundle'), pin=require('../sdk-pin.json');
 assert.equal(typeof pin.candidate_only,'boolean');
 const info=JSON.parse(fs.readFileSync(path.join(bundle,'sdk-build-info.json'),'utf8'));
 assert.equal(info.candidate_only,pin.candidate_only);
 const alterations=[{candidate_only:!pin.candidate_only}];
 if(!pin.candidate_only){
  assert.equal(info.source_tag,'v'+pin.version);
  assert.equal(info.official_run_id,pin.official_run_id);
  assert.ok(Number.isSafeInteger(info.official_run_id)&&info.official_run_id>0);
  alterations.push({source_tag:'not-the-release'},{official_run_id:0});
 }
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ege-sdk-provenance-'));
 try {
  for(const altered of alterations){
   fs.writeFileSync(path.join(temp,'sdk-build-info.json'),JSON.stringify({...info,...altered}));
   assert.throws(()=>verifySdk(temp),/version or source revision mismatch/);
  }
 } finally { fs.rmSync(temp,{recursive:true,force:true}); }
});
test('tag release workflow rejects candidate metadata before public download',()=>{
 const workflow=fs.readFileSync(path.join(root,'.github/workflows/release.yml'),'utf8');
 const start=workflow.indexOf('- name: Verify the publicly downloadable formal SDK');
 const end=workflow.indexOf('- name: Use Node.js',start);
 assert.ok(start>=0&&end>start);
 const gate=workflow.slice(start,end);
 assert.match(gate,/if: .*is_tag == 'true'/);
 assert.ok(end<workflow.indexOf('- name: Publish to VS Code Marketplace'));
 const command=gate.match(/node -e '([^\n]+)'/);
 assert.ok(command);
 assert.ok(gate.indexOf(command[0])<gate.indexOf('curl --fail'));
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ege-tag-gate-'));
 try{
  for(const [fixture,status] of [[{candidate_only:true},1],[{},1],[{candidate_only:false},0]]){
   fs.writeFileSync(path.join(temp,'sdk-pin.json'),JSON.stringify(fixture));
   const result=require('node:child_process').spawnSync(process.execPath,['-e',command[1]],{cwd:temp});
   assert.equal(result.status,status);
  }
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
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
