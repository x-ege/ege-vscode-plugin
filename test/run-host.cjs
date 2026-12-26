const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {runTests}=require('@vscode/test-electron');
(async()=>{
 const root=path.resolve(__dirname,'..');
 const mode=process.env.EGE_HOST_MODE || 'lib';
 const sandbox=fs.mkdtempSync(path.join(os.tmpdir(),'ege-vscode-host-'));
 const workspace=path.join(sandbox,'XEGE 中文 space - '+mode);fs.mkdirSync(workspace);
const standalone=mode==='standalone';const standaloneFile=path.join(workspace,'单文件 main.cpp');if(standalone)fs.writeFileSync(standaloneFile,'// test source\n');
const openPath=standalone?standaloneFile:workspace;
 const userData=path.join(sandbox,'user-data');fs.mkdirSync(path.join(userData,'User'),{recursive:true});
 fs.writeFileSync(path.join(userData,'User','settings.json'),JSON.stringify({'security.workspace.trust.enabled':false,'window.restoreWindows':'none','workbench.startupEditor':'none','update.mode':'none','telemetry.telemetryLevel':'off','extensions.autoUpdate':false,'extensions.autoCheckUpdates':false,'ege.mingwVariant':process.env.EGE_MINGW_VARIANT||'mingw64'}));
 console.log('Isolated VS Code host:',sandbox);
 const executable=process.env.VSCODE_EXECUTABLE || (process.platform==='darwin'&&fs.existsSync('/Applications/Visual Studio Code.app/Contents/MacOS/Code')?'/Applications/Visual Studio Code.app/Contents/MacOS/Code':undefined);
 await runTests({
  vscodeExecutablePath:executable,extensionDevelopmentPath:process.env.EGE_EXTENSION_PATH||root,extensionTestsPath:path.join(__dirname,'host-test.cjs'),
  extensionTestsEnv:{...process.env,EGE_HOST_MODE:mode,EGE_STANDALONE_FILE:standaloneFile,EGE_MACOS_TEST_NO_ACTIVATE:'1'},
  launchArgs:[openPath,'--user-data-dir',userData,'--extensions-dir',path.join(sandbox,'extensions'),'--disable-extensions','--disable-workspace-trust','--skip-welcome','--skip-release-notes','--disable-telemetry','--disable-updates']
 });
})().catch(e=>{console.error(e);process.exit(1);});
