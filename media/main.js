const vscode = acquireVsCodeApi();

// Restore state
const oldState = vscode.getState();
const logsContainer = document.getElementById('recent-tasks');

if (oldState && oldState.html) {
    logsContainer.innerHTML = oldState.html;
    const lastItem = logsContainer.lastElementChild;
    if (lastItem) lastItem.scrollIntoView();
}

function saveState() {
    vscode.setState({ html: logsContainer.innerHTML });
}

// UI State
let currentMode = 'code';
let currentProfiles = {};

// DOM Elements
const viewMain = document.getElementById('view-main');
const viewSettings = document.getElementById('view-settings');
const btnSettings = document.getElementById('btn-settings');
const btnCloseSettings = document.getElementById('btn-done');
const btnSaveSettings = document.getElementById('btn-save');
const btnClear = document.getElementById('btn-clear');

const inputPrompt = document.getElementById('prompt-input');
const btnRun = document.getElementById('btn-run');
const modeChips = document.querySelectorAll('.mode-chip');
const navItems = document.querySelectorAll('.nav-item');
const tabPanes = document.querySelectorAll('.tab-pane');

// Settings Elements
const el = (id) => document.getElementById(id);

// --- Event Listeners ---

// Navigation (Main <-> Settings)
btnSettings.addEventListener('click', () => {
    viewMain.style.display = 'none';
    viewSettings.classList.add('visible');
    // Request current settings to populate form
    vscode.postMessage({ type: 'getSettings' });
});

btnCloseSettings.addEventListener('click', () => {
    viewSettings.classList.remove('visible');
    viewMain.style.display = 'flex';
});

// Settings Tabs
navItems.forEach(item => {
    item.addEventListener('click', () => {
        // Active Nav
        navItems.forEach(n => n.classList.remove('active'));
        item.classList.add('active');

        // Active Content
        const target = item.dataset.tab;
        tabPanes.forEach(p => {
            p.classList.remove('active');
            if (p.id === `tab-${target}`) p.classList.add('active');
        });
    });
});

// Save Settings
btnSaveSettings.addEventListener('click', () => {
    const settings = gatherSettings();
    vscode.postMessage({
        type: 'saveSettings',
        settings: settings
    });
    viewSettings.classList.remove('visible');
    viewMain.style.display = 'flex';
});

// Profile Management
el('btn-save-profile').addEventListener('click', () => {
    const name = prompt("Enter profile name:");
    if (name) {
        const settings = gatherSettings();
        vscode.postMessage({
            type: 'saveProfile',
            name: name,
            settings: settings
        });
        // Optimistically add to dropdown
        addProfileOption(name);
        currentProfiles[name] = settings;
    }
});

el('setting-profile-select').addEventListener('change', (e) => {
    const name = e.target.value;
    if (currentProfiles[name]) {
        populateForm(currentProfiles[name], currentProfiles);
    }
});

// Clear Session
if (btnClear) {
    btnClear.addEventListener('click', () => {
        logsContainer.innerHTML = `
            <div class="welcome-logo">
                <svg viewBox="0 0 24 24"><path d="M12 2L2 22h20L12 2zm0 3.5L18.5 20H5.5L12 5.5z"/></svg>
            </div>
        `;
        saveState();
        vscode.postMessage({ type: 'clearSession' });
    });
}

// Mode Selection
modeChips.forEach(chip => {
    chip.addEventListener('click', () => {
        modeChips.forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        currentMode = chip.dataset.mode;
    });
});

// Run Agent
inputPrompt.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        runAgent();
    }
});

btnRun.addEventListener('click', runAgent);

function runAgent() {
    const text = inputPrompt.value.trim();
    if (!text) return;

    // Add user message to log UI immediately
    addLog('user', `> ${text}`);
    inputPrompt.value = '';

    vscode.postMessage({
        type: 'startAgent',
        prompt: text,
        mode: currentMode
    });
}

// Settings State
let currentSettings = { visibility: { showToolLogs: false, showApiLogs: false } };

// --- Message Handling ---
window.addEventListener('message', event => {
    const msg = event.data;
    switch (msg.type) {
        case 'addLog':
            addLog(msg.log.category, msg.log.text);
            break;

        case 'agentEvent':
            renderEvent(msg.event);
            break;

        case 'returnSettings':
            currentProfiles = msg.profiles || {};
            currentSettings = msg.settings || currentSettings;
            populateForm(msg.settings, currentProfiles);
            break;
    }
});

// --- Helper Functions ---

function gatherSettings() {
    return {
        provider: el('setting-provider').value,
        apiKey: el('setting-key').value,
        model: el('setting-model').value,
        providerOptions: {
            compressPrompts: el('setting-compress').checked
        },
        autoApprove: {
            read: el('setting-auto-read').checked,
            write: el('setting-auto-write').checked,
            list: el('setting-auto-list').checked,
            search: el('setting-auto-search').checked,
            browser: el('setting-auto-browser').checked,
            mcp: el('setting-auto-mcp').checked,
            execute: el('setting-auto-execute').checked
        },
        agent: {
            mode: el('setting-agent-mode').value,
            verbosity: el('setting-agent-verbosity').value
        },
        execution: {
            checkpoints: el('setting-exec-checkpoints').checked,
            stepByStep: el('setting-exec-stepbystep').checked,
            maxSteps: parseInt(el('setting-exec-maxsteps').value) || 10
        },
        history: {
            enabled: el('setting-hist-enabled').checked,
            autoSave: el('setting-hist-autosave').checked
        },
        visibility: {
            showApiLogs: el('setting-vis-api').checked,
            showToolLogs: el('setting-vis-tool').checked,
            compactLayout: el('setting-vis-compact').checked,
            showTimestamps: el('setting-vis-time').checked
        },
        safety: {
            restrictWrites: el('setting-safe-restrict').checked,
            requireDiff: el('setting-safe-diff').checked,
            disableCommands: el('setting-safe-cmds').checked,
            confirmDestructive: el('setting-safe-confirm').checked
        }
    };
}

function populateForm(s, profiles) {
    // Basic
    el('setting-provider').value = s.provider || 'openrouter';
    el('setting-key').value = s.apiKey || '';
    el('setting-model').value = s.model || '';

    // Options
    el('setting-compress').checked = s.providerOptions?.compressPrompts || false;

    // Auto Approve
    const aa = s.autoApprove || {};
    el('setting-auto-read').checked = aa.read !== false;
    el('setting-auto-write').checked = aa.write || false;
    el('setting-auto-list').checked = aa.list !== false;
    el('setting-auto-search').checked = aa.search !== false;
    el('setting-auto-browser').checked = aa.browser || false;
    el('setting-auto-mcp').checked = aa.mcp || false;
    el('setting-auto-execute').checked = aa.execute || false;

    // Agent
    el('setting-agent-mode').value = s.agent?.mode || 'code';
    el('setting-agent-verbosity').value = s.agent?.verbosity || 'normal';

    // Execution
    el('setting-exec-checkpoints').checked = s.execution?.checkpoints !== false;
    el('setting-exec-stepbystep').checked = s.execution?.stepByStep || false;
    el('setting-exec-maxsteps').value = s.execution?.maxSteps || 10;

    // History
    el('setting-hist-enabled').checked = s.history?.enabled !== false;
    el('setting-hist-autosave').checked = s.history?.autoSave !== false;

    // Visibility
    el('setting-vis-api').checked = s.visibility?.showApiLogs !== false;
    el('setting-vis-tool').checked = s.visibility?.showToolLogs !== false;
    el('setting-vis-compact').checked = s.visibility?.compactLayout || false;
    el('setting-vis-time').checked = s.visibility?.showTimestamps || false;

    // Safety
    el('setting-safe-restrict').checked = s.safety?.restrictWrites !== false;
    el('setting-safe-diff').checked = s.safety?.requireDiff || false;
    el('setting-safe-cmds').checked = s.safety?.disableCommands || false;
    el('setting-safe-confirm').checked = s.safety?.confirmDestructive !== false;

    // Profiles Dropdown
    const sel = el('setting-profile-select');
    sel.innerHTML = '<option value="default">Default</option>';
    if (profiles) {
        Object.keys(profiles).forEach(name => {
            addProfileOption(name);
        });
    }
}

function addProfileOption(name) {
    const sel = el('setting-profile-select');
    // Check if exists
    if (!sel.querySelector(`option[value="${name}"]`)) {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        sel.appendChild(opt);
    }
}

function addLog(category, text) {
    const div = document.createElement('div');
    div.className = `log-item ${category}`;
    div.textContent = text;
    logsContainer.appendChild(div);
    div.scrollIntoView({ behavior: 'smooth' });
    saveState();
}

// --- Helper Functions ---
function ensureTaskWindow() {
    let taskWindow = document.getElementById('task-window');
    if (!taskWindow) {
        taskWindow = document.createElement('div');
        taskWindow.id = 'task-window';
        taskWindow.className = 'task-window collapsed'; // Default collapsed
        taskWindow.innerHTML = `
            <div class="task-header" onclick="this.parentElement.classList.toggle('collapsed')">
                <span class="task-title">Current Task</span>
                <span class="task-toggle">▼</span>
            </div>
            <div class="task-stats">
                <div class="stat-row"><span>Task:</span> <span id="stat-name">-</span></div>
                <div class="stat-row"><span>Tokens In/Out:</span> <span id="stat-tokens">-</span></div>
                <div class="stat-row"><span>Context:</span> <span id="stat-context">-</span></div>
                <div class="stat-row"><span>Payload:</span> <span id="stat-size">-</span></div>
            </div>
        `;
        // Insert after status bar
        const statusBar = document.querySelector('.status-bar');
        if (statusBar) statusBar.parentElement.insertBefore(taskWindow, statusBar);
    }
    return taskWindow;
}

function updateStats(stats) {
    ensureTaskWindow();
    if (stats.taskName) el('stat-name').textContent = stats.taskName;
    if (stats.tokensIn !== undefined) el('stat-tokens').textContent = `${stats.tokensIn} / ${stats.tokensOut}`;
    if (stats.contextUsed !== undefined) el('stat-context').textContent = `${stats.contextUsed} / 128k`;
    if (stats.payloadSizeKB !== undefined) el('stat-size').textContent = `${stats.payloadSizeKB} KB`;
}

function renderEvent(event) {
    const div = document.createElement('div');

    if (event.type === 'stats') {
        updateStats(event.stats);
        return;
    }

    // Status - High Level
    if (event.type === 'status') {
        const lastStatus = logsContainer.lastElementChild;
        if (lastStatus && lastStatus.classList.contains('status-line')) {
            lastStatus.innerHTML = `<span>🔄</span> ${event.content}`;
            return;
        }
        div.className = 'status-line';
        div.innerHTML = `<span>🔄</span> ${event.content}`;
    }
    else if (event.type === 'agent') {
        div.className = 'chat-bubble agent-response';
        // Add NEO CODE Header
        div.innerHTML = `<div class="agent-header">NEO CODE</div>` + formatMarkdown(event.content);
    }
    else if (event.type === 'thought') {
        return; // HIDE internal thoughts
    }
    else if (event.type === 'tool-call') {
        if (!currentSettings.visibility || !currentSettings.visibility.showToolLogs) return;

        div.className = 'tool-card';
        let fileBadge = event.file ? `<span class="tool-file">${event.file}</span>` : '';
        div.innerHTML = `
            <div class="tool-header">
                <span class="tool-icon">⚡</span>
                <span class="tool-name">${event.tool}</span>
                ${fileBadge}
                <span class="tool-status">Running...</span>
            </div>
            <div class="tool-args" style="padding:10px; font-size:11px; font-family:monospace; white-space:pre-wrap; display:none;">${JSON.stringify(event.args, null, 2)}</div>
        `;
        div.querySelector('.tool-header').addEventListener('click', () => {
            const args = div.querySelector('.tool-args');
            args.style.display = args.style.display === 'none' ? 'block' : 'none';
        });
    }
    else if (event.type === 'tool-result') {
        if (!currentSettings.visibility || !currentSettings.visibility.showToolLogs) return;

        const tools = logsContainer.querySelectorAll('.tool-card .tool-status');
        if (tools.length > 0) {
            const lastStatus = tools[tools.length - 1];
            lastStatus.textContent = event.content;
            lastStatus.className = 'tool-status success';
            saveState();
            return;
        }
    }
    else if (event.type === 'system') {
        div.className = 'chat-bubble system-msg';
        div.style.borderLeftColor = 'var(--success)';
        div.innerHTML = `<div class="agent-header" style="color:var(--success)">SYSTEM</div>` + event.content;
    }
    else if (event.type === 'api-req') {
        if (!currentSettings.visibility || !currentSettings.visibility.showApiLogs) return;
        div.className = 'api-log';
        div.innerHTML = `
            <span class="api-arrow">⇄</span>
            <span>API Request → POST (LLM)</span>
        `;
        div.title = event.content || '';
    }

    logsContainer.appendChild(div);
    div.scrollIntoView({ behavior: 'smooth' });
    saveState();
}

function formatMarkdown(text) {
    if (!text) return '';
    // Basic formatting
    return text
        .replace(/\n/g, '<br>')
        .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
        .replace(/`(.*?)`/g, '<code>$1</code>');
}

// Initial Setup
ensureTaskWindow();
