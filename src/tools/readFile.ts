import * as vscode from 'vscode';
import * as path from 'path';

export async function readFile(relativePath: string): Promise<string> {
    try {
        if (!vscode.workspace.workspaceFolders) {
            throw new Error('No workspace open');
        }

        const rootPath = vscode.workspace.workspaceFolders[0].uri.fsPath;
        const absolutePath = path.join(rootPath, relativePath);

        // Security check: ensure path is inside workspace
        if (!absolutePath.startsWith(rootPath)) {
            throw new Error('Access denied: Cannot read outside workspace');
        }

        const document = await vscode.workspace.openTextDocument(absolutePath);
        return document.getText();
    } catch (error: any) {
        return `Error reading file ${relativePath}: ${error.message}`;
    }
}
