import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs/promises';

export async function listFiles(dirPath: string = './'): Promise<string> {
    try {
        if (!vscode.workspace.workspaceFolders) {
            throw new Error('No workspace open');
        }

        const rootPath = vscode.workspace.workspaceFolders[0].uri.fsPath;
        const absolutePath = path.join(rootPath, dirPath);

        // Security check
        if (!absolutePath.startsWith(rootPath)) {
            throw new Error('Access denied: Cannot list outside workspace');
        }

        const entries = await fs.readdir(absolutePath, { withFileTypes: true });

        const output = entries.map(entry => {
            const type = entry.isDirectory() ? '[DIR]' : '[FILE]';
            return `${type} ${entry.name}`;
        }).join('\n');

        return output || 'Directory is empty';

    } catch (error: any) {
        return `Error listing files in ${dirPath}: ${error.message}`;
    }
}
