// Invoked inside a fresh VS Code Extension Host; calls real registered commands and tasks.
const vscode=require('vscode'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
function waitForFile(file,timeout=30000){return new Promise((resolve,reject)=>{let i=setInterval(()=>{if(fs.existsSync(file)){clearInterval(i);clearTimeout(t);resolve();}},100);let t=setTimeout(()=>{clearInterval(i);reject(new Error('Missing GUI evidence '+file));},timeout);});}
async function executeTask(label,timeout=180000) {
 let task; for(let i=0;i<30&&!task;i++){const tasks=await vscode.tasks.fetchTasks();task=tasks.find(t=>t.name===label);if(!task)await new Promise(r=>setTimeout(r,250));} assert.ok(task,'Task not found: '+label);
 console.log('EXECUTE TASK',label,JSON.stringify(task.execution));
 await new Promise(async(resolve,reject)=>{
  let execution,settled=false,timer;const disposables=[];
  const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);for(const d of disposables)d.dispose();error?reject(error):resolve();};
  disposables.push(vscode.tasks.onDidStartTask(e=>console.log('TASK START',e.execution.task.name)));
  disposables.push(vscode.tasks.onDidStartTaskProcess(e=>console.log('TASK PROCESS START',e.execution.task.name,e.processId)));
  disposables.push(vscode.tasks.onDidEndTaskProcess(e=>{
   console.log('TASK PROCESS END',e.execution.task.name,e.exitCode);
   if(e.exitCode!==0)finish(new Error(e.execution.task.name+' exit '+e.exitCode));
   else if(execution&&e.execution===execution)finish();
  }));
  disposables.push(vscode.tasks.onDidEndTask(e=>{
   console.log('TASK END',e.execution.task.name);
   if(execution&&e.execution===execution&&!settled)setTimeout(()=>finish(new Error(label+' ended without a process exit event')),1000);
  }));
  timer=setTimeout(()=>{execution?.terminate();finish(new Error(label+' timeout'));},timeout);
  try{execution=await vscode.tasks.executeTask(task);}catch(e){finish(e);}
 });
}
exports.run=async()=>{
 const mode=process.env.EGE_HOST_MODE || 'lib';
 const standalone=mode==='standalone';
 if(!standalone) {for(let i=0;i<40&&!vscode.workspace.workspaceFolders?.length;i++)await new Promise(r=>setTimeout(r,250));assert.ok(vscode.workspace.workspaceFolders?.length,'VS Code launched without the requested workspace');}
 const workspace=standalone?path.dirname(process.env.EGE_STANDALONE_FILE):vscode.workspace.workspaceFolders[0].uri.fsPath;
 console.log('EGE HOST WORKSPACE',mode,workspace,process.platform,process.arch);
 const extension=vscode.extensions.getExtension('wysaid.ege');assert.ok(extension);await extension.activate();
 if(!standalone){
 const result=await vscode.commands.executeCommand(mode==='source'?'ege.setupProjectWithEgeSrc':'ege.setupProject',mode==='camera'?'camera_base.cpp':'main.cpp');
 assert.equal(result,workspace);
 assert.ok(fs.existsSync(path.join(workspace,'main.cpp')));
 assert.ok(fs.existsSync(path.join(workspace,'ege','include','graphics.h')));
 if(mode==='camera') {
  assert.ok(fs.existsSync(path.join(workspace,'camera_demo_screen.h')));
  await executeTask('Build Project (Release)');
  console.log('EGE HOST PASS camera compile only',process.platform,process.arch);return;
 }
 }
 // Test actual native window mapping, renderer output, and lifecycle without camera/recording.
 // The program owns its window and closes it, no desktop automation or permission changes.
 const fixture=`#include <graphics.h>
#include <cstdio>
#include <cstdint>
#if defined(__APPLE__)
#include <objc/message.h>
#include <objc/runtime.h>
#elif defined(__linux__)
#include <X11/Xlib.h>
#endif
int main(){
  ege::randomize(5489); if(ege::random(0)!=3499211612u)return 6;
  ege::randomize(5489); bool sawLarge=false; for(int i=0;i<32;i++){double f=ege::randomf();if(f<0||f>=1)return 7; if(f>0.5)sawLarge=true;} if(!sawLarge)return 8;
  ege::randomize(1234); bool sawNonzero=false;for(int i=0;i<64;i++){unsigned n=ege::random(100);if(n>=100)return 9;if(n>0)sawNonzero=true;}if(!sawNonzero)return 10;
  ege::initgraph(160,100,ege::INIT_DEFAULT|ege::INIT_NOFORCEEXIT);
  ege::setbkcolor(ege::BLACK);ege::cleardevice();ege::setfillcolor(EGERGB(51,102,153));ege::bar(4,4,20,20);ege::flushwindow();
  ege::setcolor(ege::WHITE);ege::ellipse(105,55,0,360,25,15);
  auto lit=[](int x,int y){return (ege::getpixel(x,y)&0xffffffu)!=0;};
  auto litNear=[&](int x,int y){for(int dy=-2;dy<=2;++dy)for(int dx=-2;dx<=2;++dx)if(lit(x+dx,y+dy))return true;return false;};
  if(!litNear(80,55)||!litNear(130,55)||!litNear(105,40)||!litNear(105,70)||lit(105,55)||litNear(145,55))return 11;
  ege::flushwindow();
  ege::delay_ms(150);
  auto h=ege::getHWnd();if(!h)return 2;
  bool visible=true;
#if defined(_WIN32)
  visible=IsWindowVisible(h)!=0;
#elif defined(__APPLE__)
  visible=((bool(*)(id,SEL))objc_msgSend)((id)h,sel_registerName("isVisible"));
#elif defined(__linux__)
  Display*d=XOpenDisplay(nullptr);if(!d)return 3;XWindowAttributes a{};visible=XGetWindowAttributes(d,(Window)(uintptr_t)h,&a)&&a.map_state==IsViewable;XCloseDisplay(d);
#endif
  if(!visible || (ege::getpixel(12,12)&0xffffffu)!=(EGERGB(51,102,153)&0xffffffu)) return 4;
  ege::delay_ms(800);
  FILE*f=fopen("native-gui-pass.txt","w");if(!f)return 5;fprintf(f,"native GUI visible and rendered; seeded RNG/range and full ellipse bounds passed, version=%ld",ege::getGraphicsVer());fclose(f);
  ege::closegraph();return 0;
}`;
 const source=standalone?process.env.EGE_STANDALONE_FILE:path.join(workspace,'main.cpp');
 fs.writeFileSync(source,fixture);
 const evidence=path.join(workspace,'native-gui-pass.txt');
 // Run generated ProcessExecution task (build dependencies included).
 if(!standalone){
 try {await executeTask('Configure Project (Release)',120000);}
 catch(error) {
   const cmake=vscode.workspace.getConfiguration('ege',vscode.Uri.file(workspace)).get('cmakePath','cmake');
   const replay=spawnSync(cmake,['-S','.','-B','build/Release','-DCMAKE_BUILD_TYPE=Release','-DEGE_MINGW_VARIANT='+(process.env.EGE_MINGW_VARIANT||'mingw64')],{cwd:workspace,encoding:'utf8',timeout:120000});
   console.error('Replaying identical CMake configure for diagnostics (not acceptance):', replay.stdout,replay.stderr,replay.error||'');
   throw error;
 }
 try {await executeTask('Build Project (Release)',mode==='source'?480000:180000);}
 catch(error) {
   const cmake=vscode.workspace.getConfiguration('ege',vscode.Uri.file(workspace)).get('cmakePath','cmake');
   console.error('Replaying identical CMake build for diagnostics (not acceptance):');
   const replay=spawnSync(cmake,['--build','build/Release','--config','Release','--parallel','2','--verbose'],{cwd:workspace,encoding:'utf8',timeout:120000});
   console.error(replay.stdout,replay.stderr,replay.error||'');
   throw error;
 }
 await executeTask('Run Project (Release)',mode==='source'?480000:180000);
 assert.match(fs.readFileSync(evidence,'utf8'),/version=261200/);
 fs.unlinkSync(evidence); }
 const binary=await vscode.commands.executeCommand('ege.buildAndRunCurrentFile',vscode.Uri.file(source));
 assert.ok(binary && fs.existsSync(binary));
 await waitForFile(evidence);
 assert.match(fs.readFileSync(evidence,'utf8'),/version=261200/);
 if(process.platform==='darwin') {
  const output=execFileSync('file',[binary],{encoding:'utf8'});assert.match(output,/Mach-O/);assert.match(output,process.arch==='arm64'?/arm64/:/x86_64/);
 } else if(process.platform==='linux') assert.match(execFileSync('file',[binary],{encoding:'utf8'}),/ELF/);
 console.log('EGE HOST PASS',mode,process.platform,process.arch,workspace,binary);
};
