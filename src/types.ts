export type NeoEventType =
    | 'agent'      // General agent text/thought
    | 'checkpoint' // Major step completion
    | 'todo'       // Checklist item update
    | 'api'        // API Request log
    | 'tool'       // Tool execution start
    | 'tool-result'// Tool execution result
    | 'status'     // Global status update (e.g. "Thinking...")
    | 'stats';     // Stats update for Task Window

export type AgentState = 'IDLE' | 'AWAITING_CONFIRMATION' | 'EXECUTING' | 'COMPLETED' | 'ERROR';
export type NeoIntent = 'greeting' | 'question' | 'task_request' | 'context_continuation';
export type AgentMode = 'fast' | 'code' | 'architect' | 'ask' | 'debug';

export interface NeoEvent {
    type: NeoEventType;
    content?: string; // Markdown supported
    intent?: NeoIntent;
    stats?: {
        taskName?: string;
        tokensIn?: number;
        tokensOut?: number;
        contextUsed?: number;
        contextMax?: number;
        payloadSizeKB?: number;
    };
    metadata?: {
        tool?: string;
        args?: any[];
        cost?: number; // Token cost
        duration?: number;
        ts?: number;
    };
}

export interface Session {
    id: string;
    timestamp: number;
    title: string;
    events: NeoEvent[];
}
