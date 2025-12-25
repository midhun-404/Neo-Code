import * as vscode from 'vscode';

export async function searchCode(query: string): Promise<string> {
    try {
        if (!vscode.workspace.workspaceFolders) {
            return 'No workspace open';
        }

        // Use vscode.workspace.findFiles to find files, but we need content search.
        // VS Code extension API doesn't expose a direct 'grep' equivalent easily without reading files.
        // However, we can use `vscode.workspace.findFiles` then check content, or rely on a simplified approach for now.
        // A better approach for an agent is to let it use 'read' on specific files, 
        // but for 'search', we'll implement a basic naive search over text files or use `vscode.commands` to trigger search (which is UI only).

        // LIMITATION: 'findTextInFiles' is part of the proposed API or requires complex implementation.
        // We will implement a simple recursive search for this demo.

        const rootPath = vscode.workspace.workspaceFolders[0].uri;
        // Limit search to common text files to avoid binary/node_modules
        const files = await vscode.workspace.findFiles('**/*.{ts,js,json,md,txt,html,css}', '**/node_modules/**');

        let results: string[] = [];
        let matchesCount = 0;
        const maxMatches = 20;

        for (const file of files) {
            if (matchesCount >= maxMatches) break;

            const document = await vscode.workspace.openTextDocument(file);
            const text = document.getText();

            if (text.includes(query)) {
                // Find line number
                const lines = text.split('\n');
                for (let i = 0; i < lines.length; i++) {
                    if (lines[i].includes(query)) {
                        results.push(`${vscode.workspace.asRelativePath(file)}:${i + 1}: ${lines[i].trim()}`);
                        matchesCount++;
                        if (matchesCount >= maxMatches) break;
                    }
                }
            }
        }

        if (results.length === 0) {
            return `No matches found for "${query}"`;
        }

        return `Found ${results.length} matches:\n${results.join('\n')}`;

    } catch (error: any) {
        return `Error searching for "${query}": ${error.message}`;
    }
}
