import * as vscode from 'vscode';
import { NeoEvent, Session } from './types';
import { v4 as uuidv4 } from 'uuid';

export class SessionManager {
    private currentSessionId: string;

    constructor(private context: vscode.ExtensionContext) {
        this.currentSessionId = this.getLastSessionId() || this.createNewSession();
    }

    private getStorage(): { [key: string]: Session } {
        return this.context.workspaceState.get('neoSessions') || {};
    }

    private saveStorage(sessions: { [key: string]: Session }) {
        this.context.workspaceState.update('neoSessions', sessions);
    }

    private saveLastSessionId(id: string) {
        this.context.workspaceState.update('neoLastSessionId', id);
    }

    private getLastSessionId(): string | undefined {
        return this.context.workspaceState.get('neoLastSessionId');
    }

    public createNewSession(): string {
        const id = uuidv4();
        const session: Session = {
            id,
            timestamp: Date.now(),
            title: 'New Chat',
            events: []
        };
        const sessions = this.getStorage();
        sessions[id] = session;
        this.saveStorage(sessions);
        this.currentSessionId = id;
        this.saveLastSessionId(id);
        return id;
    }

    public getCurrentSession(): Session {
        const sessions = this.getStorage();
        // Fallback if current session deleted or missing
        if (!sessions[this.currentSessionId]) {
            this.currentSessionId = this.createNewSession();
            return this.getStorage()[this.currentSessionId];
        }
        return sessions[this.currentSessionId];
    }

    public addEvent(event: NeoEvent) {
        const sessions = this.getStorage();
        if (sessions[this.currentSessionId]) {
            sessions[this.currentSessionId].events.push(event);

            // Auto-update title based on first user message if title is 'New Chat'
            if (sessions[this.currentSessionId].title === 'New Chat' && event.type === 'agent' && event.content) {
                // Use first agent response or user prompt? Usually user prompt is better but we don't treat user prompt as event yet.
                // Let's rely on an explicit 'user-prompt' event or heuristic.
            }

            this.saveStorage(sessions);
        }
    }

    public getHistory(): Session[] {
        const sessions = this.getStorage();
        return Object.values(sessions).sort((a, b) => b.timestamp - a.timestamp);
    }

    public switchSession(id: string) {
        if (this.getStorage()[id]) {
            this.currentSessionId = id;
            this.saveLastSessionId(id);
        }
    }

    public deleteSession(id: string) {
        const sessions = this.getStorage();
        delete sessions[id];
        this.saveStorage(sessions);
        if (this.currentSessionId === id) {
            this.createNewSession();
        }
    }

    public clearAll() {
        this.context.workspaceState.update('neoSessions', {});
        this.createNewSession();
    }
}
