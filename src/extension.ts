import * as vscode from 'vscode';
import { NeoViewProvider } from './sidebar/neoViewProvider';

export function activate(context: vscode.ExtensionContext) {
    console.log('Congratulations, your extension "neo-code" is now active!');

    const provider = new NeoViewProvider(context.extensionUri, context);

    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(NeoViewProvider.viewType, provider)
    );

    // Register a command to show the sidebar (optional, as tapping the icon does it)
    let disposable = vscode.commands.registerCommand('neoCode.startAgent', () => {
        // This could be used to programmatically trigger the agent or focus the view
        vscode.commands.executeCommand('neo.sidebar.view.focus');
    });

    context.subscriptions.push(disposable);
}

export function deactivate() { }
