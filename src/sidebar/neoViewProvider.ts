import * as vscode from 'vscode';
import { NeoAgent } from '../agent/neoAgent';
import { SessionManager } from '../session';
import { NeoEvent } from '../types';

export class NeoViewProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'neo.sidebar.view';
    private _view?: vscode.WebviewView;
    private _agent?: NeoAgent;
    private _sessionManager: SessionManager;

    constructor(
        private readonly _extensionUri: vscode.Uri,
        private readonly _context: vscode.ExtensionContext
    ) {
        this._sessionManager = new SessionManager(_context);
    }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri]
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(async (data) => {
            switch (data.type) {
                case 'startAgent': {
                    if (this._agent) {
                        vscode.window.showInformationMessage(`NEO CODE: Processing input...`);
                        this._agent.handleInput(data.prompt);
                    } else {
                        vscode.window.showInformationMessage(`NEO CODE: Starting agent in ${data.mode} mode...`);
                        const agent = new NeoAgent(data.mode, data.prompt, this);
                        this._agent = agent;
                        this._agent.run();
                    }
                    break;
                }
                case 'getSettings': {
                    const config = vscode.workspace.getConfiguration('neoCode');
                    const profiles = this._context.workspaceState.get('neoProfiles', {});

                    this._view?.webview.postMessage({
                        type: 'returnSettings',
                        settings: {
                            provider: config.get('provider'),
                            apiKey: config.get('apiKey'),
                            model: config.get('model'),
                            autoApprove: config.get('autoApprove'),
                            providerOptions: config.get('providerOptions'),
                            agent: {
                                mode: config.get('agent.mode'),
                                verbosity: config.get('agent.verbosity'),
                            },
                            execution: {
                                checkpoints: config.get('execution.checkpoints'),
                                stepByStep: config.get('execution.stepByStep'),
                                maxSteps: config.get('execution.maxSteps')
                            },
                            history: {
                                enabled: config.get('history.enabled'),
                                autoSave: config.get('history.autoSave')
                            },
                            visibility: {
                                showApiLogs: config.get('visibility.showApiLogs'),
                                showToolLogs: config.get('visibility.showToolLogs'),
                                compactLayout: config.get('visibility.compactLayout'),
                                showTimestamps: config.get('visibility.showTimestamps')
                            },
                            safety: {
                                restrictWrites: config.get('safety.restrictWrites'),
                                requireDiff: config.get('safety.requireDiff'),
                                disableCommands: config.get('safety.disableCommands'),
                                confirmDestructive: config.get('safety.confirmDestructive')
                            }
                        },
                        profiles: profiles
                    });
                    break;
                }
                case 'saveSettings': {
                    const config = vscode.workspace.getConfiguration('neoCode');
                    const s = data.settings;

                    // Bulk update
                    await Promise.all([
                        config.update('provider', s.provider, vscode.ConfigurationTarget.Global),
                        config.update('apiKey', s.apiKey, vscode.ConfigurationTarget.Global),
                        config.update('model', s.model, vscode.ConfigurationTarget.Global),
                        config.update('autoApprove', s.autoApprove, vscode.ConfigurationTarget.Global),
                        config.update('providerOptions', s.providerOptions, vscode.ConfigurationTarget.Global),
                        config.update('agent.mode', s.agent.mode, vscode.ConfigurationTarget.Global),
                        config.update('agent.verbosity', s.agent.verbosity, vscode.ConfigurationTarget.Global),
                        config.update('execution.checkpoints', s.execution.checkpoints, vscode.ConfigurationTarget.Global),
                        config.update('execution.stepByStep', s.execution.stepByStep, vscode.ConfigurationTarget.Global),
                        config.update('execution.maxSteps', s.execution.maxSteps, vscode.ConfigurationTarget.Global),
                        config.update('history.enabled', s.history.enabled, vscode.ConfigurationTarget.Global),
                        config.update('history.autoSave', s.history.autoSave, vscode.ConfigurationTarget.Global),
                        config.update('visibility.showApiLogs', s.visibility.showApiLogs, vscode.ConfigurationTarget.Global),
                        config.update('visibility.showToolLogs', s.visibility.showToolLogs, vscode.ConfigurationTarget.Global),
                        config.update('visibility.compactLayout', s.visibility.compactLayout, vscode.ConfigurationTarget.Global),
                        config.update('visibility.showTimestamps', s.visibility.showTimestamps, vscode.ConfigurationTarget.Global),
                        config.update('safety.restrictWrites', s.safety.restrictWrites, vscode.ConfigurationTarget.Global),
                        config.update('safety.requireDiff', s.safety.requireDiff, vscode.ConfigurationTarget.Global),
                        config.update('safety.disableCommands', s.safety.disableCommands, vscode.ConfigurationTarget.Global),
                        config.update('safety.confirmDestructive', s.safety.confirmDestructive, vscode.ConfigurationTarget.Global),
                    ]);

                    vscode.window.showInformationMessage('Neo Code settings saved.');
                    break;
                }
                case 'saveProfile': {
                    const profiles = this._context.workspaceState.get<any>('neoProfiles', {});
                    profiles[data.name] = data.settings;
                    await this._context.workspaceState.update('neoProfiles', profiles);
                    vscode.window.showInformationMessage(`Profile '${data.name}' saved.`);
                    break;
                }
                case 'clearSession': {
                    this._sessionManager.createNewSession();
                    vscode.window.setStatusBarMessage('Neo Code context cleared', 3000);
                    break;
                }
                case 'resetSettings': {
                    // Logic to clear settings could go here, or just let user do it manually?
                    // For now, simpler to just confirm via UI handling.
                    break;
                }
            }
        });
    }

    public addLog(category: string, text: string) {
        if (this._view) {
            this._view.webview.postMessage({ type: 'addLog', log: { category, text } });
        }
    }

    public sendEvent(event: any) {
        if (this._view) {
            this._view.webview.postMessage({ type: 'agentEvent', event: event });
            // Save to session history
            this._sessionManager.addEvent(event as NeoEvent);
        }
    }

    private _getHtmlForWebview(webview: vscode.Webview) {
        const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, 'media', 'style.css'));
        const richStyleUri = webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, 'media', 'rich-style.css'));
        const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, 'media', 'main.js'));
        const nonce = getNonce();

        return `<!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <link href="${styleUri}" rel="stylesheet">
            <link href="${richStyleUri}" rel="stylesheet">
            <title>NEO CODE</title>
        </head>
        <body>
            <!-- MAIN VIEW -->
            <div id="view-main">
                <div class="header-bar">
                    <div>NEO CODE</div>
                    <div class="header-icons">
                        <span class="icon-btn" title="New Task">＋</span>
                        <span class="icon-btn" id="btn-settings" title="Settings">⚙️</span>
                    </div>
                </div>

                <div class="content-area">
                    <div class="banner">
                        <div class="banner-close">✕</div>
                        <h3>Neo Code Ready</h3>
                        <p>Autonomous coding agent active.</p>
                    </div>

                    <div class="section-title">
                        <span>Recent Activity</span>
                        <span id="btn-clear" style="cursor:pointer">Clear</span>
                    </div>

                    <div id="recent-tasks" class="log-stream">
                        <div class="welcome-logo">
                            <svg viewBox="0 0 24 24"><path d="M12 2L2 22h20L12 2zm0 3.5L18.5 20H5.5L12 5.5z"/></svg>
                        </div>
                    </div>
                </div>

                <div class="input-container">
                    <div class="chat-box">
                        <textarea id="prompt-input" class="chat-input" placeholder="Type your task here..."></textarea>
                        <div class="chat-actions">
                            <div class="chat-actions-left">
                                <span>@Context</span>
                            </div>
                            <span id="btn-run" style="cursor:pointer; color:var(--accent-color)">➤</span>
                        </div>
                    </div>
                </div>
                
                <div class="status-bar" style="overflow-x: auto; white-space: nowrap;">
                    <div class="mode-chip active" data-mode="code"><span>💻</span> Code</div>
                    <div class="mode-chip" data-mode="fast"><span>⚡</span> Fast</div>
                    <div class="mode-chip" data-mode="architect"><span>🏗️</span> Arch</div>
                    <div class="mode-chip" data-mode="ask"><span>💬</span> Ask</div>
                    <div class="mode-chip" data-mode="debug"><span>🐛</span> Debug</div>
                </div>
            </div>

            <!-- SETTINGS VIEW (Overlay) -->
            <div id="view-settings">
                <div class="settings-header">
                    <h2>Settings</h2>
                    <div>
                        <button id="btn-done" class="btn-secondary">Done</button>
                        <button id="btn-save" class="btn-primary">Save</button>
                    </div>
                </div>

                <div class="settings-body">
                    <!-- Left Nav -->
                    <div class="settings-nav">
                        <div class="nav-item active" data-tab="providers" title="Providers">🔌</div>
                        <div class="nav-item" data-tab="agent" title="Agent Identity">👤</div>
                        <div class="nav-item" data-tab="execution" title="Execution Rules">📋</div>
                        <div class="nav-item" data-tab="autoapprove" title="Auto-Approval">✏️</div>
                        <div class="nav-item" data-tab="history" title="History">💬</div>
                        <div class="nav-item" data-tab="visibility" title="Visibility">👁️</div>
                        <div class="nav-item" data-tab="safety" title="Safety">🛡️</div>
                        <div class="nav-item" data-tab="system" title="System Info">ℹ️</div>
                    </div>

                    <!-- Content -->
                    <div class="settings-content">
                        
                        <!-- TAB: PROVIDERS -->
                        <div id="tab-providers" class="tab-pane active">
                            <h3>Providers</h3>
                            <div class="form-group">
                                <label>Profile</label>
                                <div style="display:flex; gap:5px;">
                                    <select id="setting-profile-select" style="flex:1;"><option value="default">Default</option></select>
                                    <button id="btn-save-profile" class="btn-small">💾</button>
                                </div>
                            </div>

                            <div class="form-group">
                                <label>API Provider</label>
                                <select id="setting-provider">
                                    <option value="openrouter">OpenRouter</option>
                                    <option value="openai">OpenAI</option>
                                    <option value="anthropic">Anthropic</option>
                                </select>
                                <a href="#" class="link-small">Provider Docs</a>
                            </div>

                            <div class="form-group">
                                <label>API Key</label>
                                <input type="password" id="setting-key" class="api-key-input" placeholder="sk-...">
                                <div class="form-desc">Stored locally in configuration.</div>
                            </div>

                            <div class="form-group">
                                <label>Model</label>
                                <input type="text" id="setting-model" list="model-suggestions" placeholder="e.g. anthropic/claude-3.5-sonnet">
                                <datalist id="model-suggestions">
                                    <option value="anthropic/claude-3.5-sonnet">Claude 3.5 Sonnet</option>
                                    <option value="openai/gpt-4o">GPT-4o</option>
                                </datalist>
                            </div>

                            <div class="form-group">
                                <label class="checkbox-label"><input type="checkbox" id="setting-compress"> Compress Prompts</label>
                            </div>
                        </div>

                        <!-- TAB: AGENT -->
                        <div id="tab-agent" class="tab-pane">
                            <h3>Agent Identity</h3>
                            <div class="form-group">
                                <label>Default Mode</label>
                                <select id="setting-agent-mode">
                                    <option value="code">Code</option>
                                    <option value="fast">Fast</option>
                                    <option value="safe">Safe</option>
                                </select>
                            </div>
                            <div class="form-group">
                                <label>Verbosity</label>
                                <select id="setting-agent-verbosity">
                                    <option value="minimal">Minimal</option>
                                    <option value="normal">Normal</option>
                                    <option value="detailed">Detailed</option>
                                </select>
                            </div>
                        </div>

                        <!-- TAB: EXECUTION -->
                        <div id="tab-execution" class="tab-pane">
                            <h3>Execution Rules</h3>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-exec-checkpoints"> Enable Checkpoints</label></div>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-exec-stepbystep"> Step-by-Step Execution</label></div>
                            <div class="form-group">
                                <label>Max Steps</label>
                                <input type="number" id="setting-exec-maxsteps" value="10">
                            </div>
                        </div>

                        <!-- TAB: AUTO-APPROVE -->
                        <div id="tab-autoapprove" class="tab-pane">
                            <h3>Auto-Approval</h3>
                            <div class="form-group" style="display:grid; grid-template-columns: 1fr 1fr; gap:10px;">
                                <label class="checkbox-label"><input type="checkbox" id="setting-auto-read"> Read</label>
                                <label class="checkbox-label"><input type="checkbox" id="setting-auto-write"> Write</label>
                                <label class="checkbox-label"><input type="checkbox" id="setting-auto-list"> ListFiles</label>
                                <label class="checkbox-label"><input type="checkbox" id="setting-auto-search"> Search</label>
                                <label class="checkbox-label"><input type="checkbox" id="setting-auto-browser"> Browser</label>
                                <label class="checkbox-label"><input type="checkbox" id="setting-auto-mcp"> MCP</label>
                                <label class="checkbox-label"><input type="checkbox" id="setting-auto-execute"> Execute</label>
                            </div>
                        </div>

                        <!-- TAB: HISTORY -->
                        <div id="tab-history" class="tab-pane">
                            <h3>History</h3>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-hist-enabled"> Enable History</label></div>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-hist-autosave"> Auto-Save Sessions</label></div>
                        </div>

                        <!-- TAB: VISIBILITY -->
                        <div id="tab-visibility" class="tab-pane">
                            <h3>Visibility</h3>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-vis-api"> Show API Logs</label></div>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-vis-tool"> Show Tool Logs</label></div>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-vis-compact"> Compact Layout</label></div>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-vis-time"> Show Timestamps</label></div>
                        </div>

                        <!-- TAB: SAFETY -->
                        <div id="tab-safety" class="tab-pane">
                            <h3>Safety</h3>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-safe-restrict"> Restrict Writes to Workspace</label></div>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-safe-diff"> Require Diff Preview</label></div>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-safe-cmds"> Disable Commands</label></div>
                            <div class="form-group"><label class="checkbox-label"><input type="checkbox" id="setting-safe-confirm"> Confirm Destructive Actions</label></div>
                        </div>

                        <!-- TAB: SYSTEM -->
                        <div id="tab-system" class="tab-pane">
                            <h3>System Info</h3>
                            <div class="info-row"><span>Version:</span> <strong>0.0.1</strong></div>
                            <div class="info-row"><span>Status:</span> <strong style="color:var(--success)">Active</strong></div>
                        </div>

                    </div>
                </div>
            </div>
            
            <script nonce="${nonce}" src="${scriptUri}"></script>
        </body>
        </html>`;
    }
}

function getNonce() {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
        text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
}
