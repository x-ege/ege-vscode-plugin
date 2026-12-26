// Open the extension cache using VS Code's native reveal command, with no shell.
import * as vscode from 'vscode';
export function openDirectoryInFileExplorer(dir: string) {
    return vscode.commands.executeCommand('revealFileInOS',vscode.Uri.file(dir));
}
