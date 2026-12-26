const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {downloadAndUnzipVSCode}=require('@vscode/test-electron');
const {spawn}=require('node:child_process');
(async()=>{
 const root=path.resolve(__dirname,'..');
 const mode=process.env.EGE_HOST_MODE || 'lib';
 const sandbox=fs.mkdtempSync(path.join(os.tmpdir(),'ege-vscode-host-'));
 const mingw=process.platform==='win32'&&!!process.env.EGE_MINGW_VARIANT;
 // Fixed WinLibs GCC/Make/Ninja are not Unicode path-safe; MSVC remains the Unicode lane.
 const workspace=path.join(sandbox,(mingw?'XEGE ASCII space - ':'XEGE 中文 space - ')+mode);fs.mkdirSync(workspace);
const standalone=mode==='standalone';const standaloneFile=path.join(workspace,mingw?'single main.cpp':'单文件 main.cpp');if(standalone)fs.writeFileSync(standaloneFile,'// test source\n');
const openPath=standalone?standaloneFile:workspace;
 const userData=path.join(sandbox,'user-data');fs.mkdirSync(path.join(userData,'User'),{recursive:true});
 fs.writeFileSync(path.join(userData,'User','settings.json'),JSON.stringify({'security.workspace.trust.enabled':false,'window.restoreWindows':'none','workbench.startupEditor':'none','update.mode':'none','telemetry.telemetryLevel':'off','extensions.autoUpdate':false,'extensions.autoCheckUpdates':false,'ege.mingwVariant':process.env.EGE_MINGW_VARIANT||'mingw64'}));
 console.log('Isolated VS Code host:',sandbox);
 const local=process.env.VSCODE_EXECUTABLE || (process.platform==='darwin'&&fs.existsSync('/Applications/Visual Studio Code.app/Contents/MacOS/Code')?'/Applications/Visual Studio Code.app/Contents/MacOS/Code':undefined);
 let executable=local || await downloadAndUnzipVSCode('1.151.1');
 // Modern macOS distributions renamed their executable from Electron to Code.
 if(process.platform==='darwin'&&!fs.existsSync(executable)) executable=path.join(path.dirname(executable),'Code');
 if(!fs.existsSync(executable)) throw new Error('VS Code executable not found: '+executable);
 // test-electron.runTests currently wraps Windows executable in cmd.exe; unquoted
 // workspace paths with spaces/Unicode are split. Download through the official
 // test helper, then invoke the actual native executable with an argument vector.
 const args=[openPath,'--user-data-dir',userData,'--extensions-dir',path.join(sandbox,'extensions'),'--extensionDevelopmentPath='+(process.env.EGE_EXTENSION_PATH||root),'--extensionTestsPath='+path.join(__dirname,'host-test.cjs'),'--disable-extensions','--disable-workspace-trust','--skip-welcome','--skip-release-notes','--disable-telemetry','--disable-updates','--no-sandbox','--disable-gpu-sandbox'];
 await new Promise((resolve,reject)=>{
  const child=spawn(executable,args,{stdio:'inherit',shell:false,env:{...process.env,EGE_HOST_MODE:mode,EGE_STANDALONE_FILE:standaloneFile,EGE_MACOS_TEST_NO_ACTIVATE:'1'}});
  const timer=setTimeout(()=>{child.kill();reject(new Error('VS Code host timeout'));},900000);
  child.on('error',e=>{clearTimeout(timer);reject(e);});
  child.on('close',code=>{clearTimeout(timer);code===0?resolve():reject(new Error('VS Code host exit '+code));});
 });

})().catch(e=>{console.error(e);process.exit(1);});
