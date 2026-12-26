// Install only to the extension's versioned private cache; no system compiler mutation.
import * as vscode from 'vscode';
import * as fs from 'fs-extra';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';
import { ege } from './ege';
import { SDK_VERSION, SDK_COMMIT, SDK_URL, verifySdk, isVerifiedSdk, installDownloadedSdk } from './sdk';

export class EGEInstaller {
    static current?: EGEInstaller;
    private task?: Promise<string>;
    readonly egeTempDir: string;
    readonly egeInstallerDir: string;
    readonly singleBuildDir: string;
    readonly egeBundleDir: string;
    constructor(context: vscode.ExtensionContext) {
        this.egeTempDir = path.join(context.globalStorageUri.fsPath, 'native-sdk');
        this.egeInstallerDir = path.join(this.egeTempDir, SDK_VERSION + '-' + SDK_COMMIT.slice(0,12));
        // MSBuild FileTracker still fails on >MAX_PATH paths inside CMake try_compile.
        // Keep only disposable build intermediates in a short per-profile user temp directory.
        this.singleBuildDir = process.platform==='win32'
            ? path.join(os.tmpdir(), 'ege-' + crypto.createHash('sha256').update(this.egeTempDir).digest('hex').slice(0,12))
            : path.join(this.egeTempDir, 'single-build');
        this.egeBundleDir = context.asAbsolutePath('bundle/ege_bundle');
    }
    async ensureInstalled(resource?: vscode.Uri, force = false): Promise<string> {
        if (this.task) return this.task;
        this.task = this.install(resource, force);
        try { return await this.task; } finally { this.task = undefined; }
    }
    private async install(resource?: vscode.Uri, force = false): Promise<string> {
        if (!force && isVerifiedSdk(this.egeInstallerDir)) return this.egeInstallerDir;
        const config = vscode.workspace.getConfiguration('ege', resource);
        await fs.ensureDir(this.egeTempDir);
        if (config.get<boolean>('downloadFromOfficial', false)) {
            // Legacy update_url is retained as a setting but never treated as an unpinned "latest" endpoint.
            const url = config.get<string>('sdkDownloadUrl', '') || SDK_URL;
            await installDownloadedSdk(url, this.egeInstallerDir);
        } else {
            verifySdk(this.egeBundleDir);
            const staging = await fs.mkdtemp(path.join(this.egeTempDir, 'sdk-copy-'));
            try {
                await fs.copy(this.egeBundleDir, staging);
                verifySdk(staging);
                await fs.move(staging, this.egeInstallerDir, {overwrite:true});
            } finally { await fs.remove(staging); }
        }
        ege.printInfo('Verified XEGE SDK ' + SDK_VERSION + ': ' + this.egeInstallerDir);
        return this.egeInstallerDir;
    }
    async clearPluginCache() {
        if (this.task) throw new Error('SDK installation is running.');
        await fs.remove(this.egeTempDir);
        if(process.platform==='win32') await fs.remove(this.singleBuildDir);
        vscode.window.showInformationMessage('EGE: SDK cache cleared.');
    }
    static registerContext(context: vscode.ExtensionContext) { this.current = new EGEInstaller(context); }
    static unregister() { this.current = undefined; }
    static instance() { if (!this.current) throw new Error('EGE extension is not initialized.'); return this.current; }
}
