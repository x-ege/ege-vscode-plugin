import * as vscode from 'vscode';
import * as fs from 'fs-extra';
import * as path from 'path';
import { ege } from './ege';
import { EGEInstaller } from './installer';
import { CORE_COMMIT, isVerifiedSdk } from './sdk';
import { i18n } from './i18n';
import { DemoOptionsManager, DemoOption, DemoCategory, DemoCategoryDisplayNames } from './demoOptions';

export async function setupProject(usingSource = false, requestedDemo?: string) {
    const template = path.join(__dirname, '../cmake_template');
    DemoOptionsManager.setDemosDir(path.join(template,'ege_demos'));
    const lang=i18n.getCurrentLanguage();
    const folders=vscode.workspace.workspaceFolders || [];
    if(!folders.length) throw new Error('Open a workspace folder first.');
    const selection=folders.length===1?folders[0]:await vscode.window.showWorkspaceFolderPick();
    if(!selection) return;
    const root=selection.uri.fsPath;
    const chosen=requestedDemo === undefined ? await showDemoSelectionDialog(lang) :
        DemoOptionsManager.getDemoOptions(lang).find(x=>(x.fileName || 'main.cpp')===requestedDemo);
    if(!chosen) { if(requestedDemo!==undefined) throw new Error('Unknown demo: '+requestedDemo); return; }
    const sdk=usingSource?path.join(__dirname,'../bundle/ege_src'):await EGEInstaller.instance().ensureInstalled(selection.uri);
    if(usingSource && fs.readFileSync(path.join(sdk,'source-commit.txt'),'utf8').trim()!==CORE_COMMIT) throw new Error('Invalid bundled source revision.');
    const dest=path.join(root,'ege');
    const files: [string,string][]=[
        [path.join(template,usingSource?'CMakeLists_src.txt':'CMakeLists_lib.txt'),'CMakeLists.txt'],
        ...fs.readdirSync(path.join(template,'.vscode')).map(name=>[path.join(template,'.vscode',name),path.join('.vscode',name)] as [string,string])
    ];
    const existingCpp=fs.readdirSync(root).some(f=>/\.(cpp|cc|cxx)$/i.test(f));
    if(!existingCpp) {
        files.push([chosen.fileName?path.join(template,'ege_demos',chosen.fileName):path.join(template,'main.cpp'),'main.cpp']);
        if(chosen.fileName==='graph_getimage.cpp') for(const file of ['getimage.jpg','getimage.png']) files.push([path.join(template,'ege_demos',file),file]);
        if(chosen.fileName?.startsWith('camera_')) for(const file of ['camera_demo_screen.h','macos-camera-info.plist']) files.push([path.join(template,'ege_demos',file),file]);
    }
    // Never stash or modify Git automatically. Preserve all replaced files in a local backup;
    // unrelated workspace settings and sources are untouched.
    const oldSdk=fs.existsSync(dest);
    const sameSdk=oldSdk && (usingSource ? fs.existsSync(path.join(dest,'source-commit.txt'))&&fs.existsSync(path.join(dest,'src'))&&fs.readFileSync(path.join(dest,'source-commit.txt'),'utf8').trim()===CORE_COMMIT : isVerifiedSdk(dest));
    for (const [,rel] of files) {
        const file=path.join(root,rel);
        if(fs.existsSync(file) && !fs.lstatSync(file).isFile()) throw new Error('Not a regular file: '+file);
        const parent=path.dirname(file);
        if(fs.existsSync(parent) && fs.lstatSync(parent).isSymbolicLink()) throw new Error('Refusing to overwrite a linked workspace directory: '+parent);
    }
    if(oldSdk && fs.lstatSync(dest).isSymbolicLink()) throw new Error('Refusing to replace linked EGE directory: '+dest);
    const changed=files.filter(([src,rel])=>!fs.existsSync(path.join(root,rel))||!fs.readFileSync(src).equals(fs.readFileSync(path.join(root,rel))));
    const conflicts=changed.filter(([,rel])=>fs.existsSync(path.join(root,rel)));
    if(conflicts.length || (oldSdk&&!sameSdk)) {
        const choice=await vscode.window.showWarningMessage('Replace EGE template files / SDK? Existing files will be backed up. '+conflicts.map(([,rel])=>rel).join(', ')+(oldSdk&&!sameSdk?', ege/':''),{modal:true},'Back up and replace');
        if(choice!=='Back up and replace') return;
    }
    const backup=path.join(root,'.ege-backup',String(Date.now()));
    if(conflicts.length) for(const [,rel] of conflicts) await fs.copy(path.join(root,rel),path.join(backup,rel));
    if(oldSdk&&!sameSdk) await fs.move(dest,path.join(backup,'ege'));
    if(!sameSdk) await fs.copy(sdk,dest);
    for(const [src,rel] of changed) await fs.copy(src,path.join(root,rel));
    // Existing custom .gitignore is untouched; avoid replacing unrelated user files.
    const ignore=path.join(root,'.gitignore');
    if(!fs.existsSync(ignore)) await fs.copy(path.join(template,'.gitignore'),ignore);
    if(fs.existsSync(backup)) ege.printInfo('Previous project files: '+backup);
    ege.printInfo('Native XEGE workspace ready: '+root);
    return root;
}

/**
 * Show demo selection dialog
 */
async function showDemoSelectionDialog(language: string): Promise<DemoOption | undefined> {
    const demoOptions = DemoOptionsManager.getDemoOptions(language);
    const categoryMap = DemoOptionsManager.getDemoOptionsByCategory(language);
    
    // Create QuickPick items grouped by category
    const items: (vscode.QuickPickItem & { demoOption: DemoOption })[] = [];
    
    // Sort categories in a meaningful order
    const categoryOrder = [
        DemoCategory.BASIC,
        DemoCategory.GRAPHICS,
        DemoCategory.GAME,
        DemoCategory.ALGORITHM,
        DemoCategory.PHYSICS,
        DemoCategory.FRACTAL,
        DemoCategory.IMAGE,
        DemoCategory.CAMERA
    ];
    
    const categoryDisplayNames = DemoCategoryDisplayNames[language] || DemoCategoryDisplayNames['zh'];
    
    categoryOrder.forEach(category => {
        const options = categoryMap.get(category);
        if (options && options.length > 0) {
            // Add empty separator between categories
            if (items.length > 0) {
                items.push({
                    label: '',
                    kind: vscode.QuickPickItemKind.Separator
                } as any);
            }
            
            // Add category label
            items.push({
                label: categoryDisplayNames[category],
                kind: vscode.QuickPickItemKind.Separator
            } as any);
            
            // Add demos in this category
            options.forEach(option => {
                items.push({
                    label: `$(file-code) ${option.displayName}`,
                    description: option.info?.description || '',
                    detail: option.fileName || 'main.cpp',
                    demoOption: option
                });
            });
        }
    });
    
    // Show QuickPick
    const selected = await vscode.window.showQuickPick(items.filter(item => item.kind !== vscode.QuickPickItemKind.Separator), {
        placeHolder: language === 'zh' ? '请选择一个示例模板' : 'Please select a demo template',
        matchOnDescription: true,
        matchOnDetail: true
    });
    
    return selected?.demoOption;
}