import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs/promises';

export async function writeFile(relativePath: string, content: string): Promise<string> {
    try {
        if (!vscode.workspace.workspaceFolders) {
            throw new Error('No workspace open');
        }

        const rootPath = vscode.workspace.workspaceFolders[0].uri.fsPath;
        const absolutePath = path.join(rootPath, relativePath);

        // Security check
        if (!absolutePath.startsWith(rootPath)) {
            throw new Error('Access denied: Cannot write outside workspace');
        }

        // Ensure directory exists
        await fs.mkdir(path.dirname(absolutePath), { recursive: true });

        // Write file
        await fs.writeFile(absolutePath, content, 'utf8');

        return `Successfully wrote to ${relativePath}`;
    } catch (error: any) {
        return `Error writing file ${relativePath}: ${error.message}`;
    }
}
