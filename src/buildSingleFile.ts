import * as vscode from 'vscode';
import * as fs from 'fs-extra';
import * as path from 'path';
import { EGEInstaller } from './installer';
import { isVerifiedSdk, CORE_COMMIT } from './sdk';
import { getCppShowConsoleDefine } from './SingleFileBuilder';
import { buildSingleNative, WINDOWS_RUN_ARGS } from './nativeBuild';
import { ege } from './ege';

const building = new Set<string>();
const running = new Map<string,vscode.TaskExecution>();
const terminals = new Map<string,vscode.Terminal>();
export function unregisterSingleFileBuilder() { running.clear(); terminals.clear(); }
export async function buildCurrentActiveFile(file:string) {
    if (!/\.(cpp|cc|cxx)$/i.test(file)) throw new Error('Select a C++ source file (.cpp, .cc, .cxx).');
    if(building.has(file)) throw new Error('This file is already building.');
    building.add(file);
    try {
        const uri=vscode.Uri.file(file);
        const cfg=vscode.workspace.getConfiguration('ege',uri);
        const document=vscode.workspace.textDocuments.find(d=>d.uri.fsPath===uri.fsPath);
        if(document?.isDirty && !(await document.save())) throw new Error('Save the source file before building.');
        let sdk:string|undefined; let withSource=false;
        const workspace=vscode.workspace.getWorkspaceFolder(uri);
        if(workspace) {
            const local=path.join(workspace.uri.fsPath,'ege');
            if(fs.existsSync(path.join(local,'CMakeLists.txt')) && fs.existsSync(path.join(local,'src'))) {
                const provenance=path.join(local,'source-commit.txt');
                if(!fs.existsSync(provenance) || fs.readFileSync(provenance,'utf8').trim()!==CORE_COMMIT) throw new Error('Workspace has an older EGE source tree. Back up and regenerate with this version, or use a new workspace.');
                sdk=local; withSource=true;
            } else if(isVerifiedSdk(local)) sdk=local;
            else if(fs.existsSync(local)) throw new Error('Workspace SDK is not this verified native version. Back up and regenerate the EGE project.');
        }
        const installer=EGEInstaller.instance();
        if(!sdk) sdk=await installer.ensureInstalled(uri);
        const cache=path.join(installer.egeTempDir,'single-build');
        const cmake=cfg.get<string>('cmakePath','cmake');
        const generator=cfg.get<string>('cmakeGenerator','') || process.env.CMAKE_GENERATOR || '';
        const log=(s:string)=>ege.getOutputChannel().append(s);
        ege.getOutputChannel().show(true);
        const prev=running.get(file); if(prev) { prev.terminate(); running.delete(file); }
        const binary=await buildSingleNative(file,sdk,withSource,cache,cmake,generator,cfg.get<string>('mingwVariant','mingw64'),!!getCppShowConsoleDefine(file),log);
        const windows=process.platform==='win32';
        const executable=windows?'powershell.exe':binary;
        const args=windows?WINDOWS_RUN_ARGS:[];
        const env=windows?{EGE_NATIVE_PROGRAM:binary}:undefined;
        if(workspace) {
            const task=new vscode.Task({type:'ege-native-single',file},workspace,'Run EGE native file','EGE',new vscode.ProcessExecution(executable,args,{cwd:path.dirname(file),env}),[]);
            running.set(file,await vscode.tasks.executeTask(task));
        } else {
            // VS Code task execution requires a workspace; a loose file runs as the
            // terminal's executable directly, preserving stdin and avoiding shell quoting.
            terminals.get(file)?.dispose();
            const terminal=vscode.window.createTerminal({name:'EGE native file',shellPath:executable,shellArgs:args,cwd:path.dirname(file),env});
            terminals.set(file,terminal);
            terminal.show(true);
        }
        return binary;
    } finally { building.delete(file); }
}
