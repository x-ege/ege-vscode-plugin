import * as vscode from 'vscode';
import * as fs from 'fs-extra';
import { EGEInstaller } from './installer';
import { buildCurrentActiveFile, unregisterSingleFileBuilder } from './buildSingleFile';
import { ege } from './ege';
import { setupProject } from './setupProject';
import { t } from './i18n';
import { openDirectoryInFileExplorer } from './utils';

function activate(context: vscode.ExtensionContext) {
    EGEInstaller.registerContext(context);
    const command=(name:string, fn:(...args:any[])=>any)=>{
        context.subscriptions.push(vscode.commands.registerCommand(name, async (...args:any[])=>{
            try { return await fn(...args); } catch(err) {
                ege.printError(String(err));
                vscode.window.showErrorMessage('EGE: '+String(err));
                throw err;
            }
        }));
    };
    command('ege.setupProject', async (demo?:string)=>setupProject(false,typeof demo==='string'?demo:undefined));
    command('ege.setupProjectWithEgeSrc',async (demo?:string)=>setupProject(true,typeof demo==='string'?demo:undefined));
    command('ege.setupGlobal',async ()=>EGEInstaller.instance().ensureInstalled(undefined,true));
    command('ege.buildAndRunCurrentFile',async (uri?:vscode.Uri)=>{
        const file=uri?.fsPath || vscode.window.activeTextEditor?.document.fileName;
        if(!file || !fs.existsSync(file)) throw new Error(t('message.buildFailed.noFileSelected'));
        return await buildCurrentActiveFile(file);
    });
    command('ege.cleanupCaches',()=>EGEInstaller.instance().clearPluginCache());
    command('ege.openCacheDir',()=>{
        const dir=EGEInstaller.instance().egeInstallerDir;
        if(fs.existsSync(dir)) openDirectoryInFileExplorer(dir);
        else vscode.window.showErrorMessage(t('message.cacheDirNotExist',dir));
    });
}
function deactivate() { unregisterSingleFileBuilder(); EGEInstaller.unregister(); }
module.exports={activate,deactivate};
