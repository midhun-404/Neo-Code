import * as vscode from 'vscode';
import { AgentMemory } from './memory';
import { Planner } from './planner';
import { callLLM } from './llm';
import { readFile } from '../tools/readFile';
import { writeFile } from '../tools/writeFile';
import { listFiles } from '../tools/listFiles';
import { searchCode } from '../tools/searchCode';
import { NeoViewProvider } from '../sidebar/neoViewProvider';
import { AgentState, NeoIntent, AgentMode } from '../types';

export class NeoAgent {
    private memory: AgentMemory;
    private planner: Planner;
    private stepCount: number = 0;
    private maxSteps: number = 10;
    private provider: NeoViewProvider;
    private goal: string = '';

    // State Machine
    private state: AgentState = 'IDLE';
    private pendingTaskSummary: string = '';
    private currentPlan: string[] = [];
    private executionStats = {
        filesCreated: [] as string[],
        filesModified: [] as string[],
        toolsUsed: new Set<string>()
    };

    constructor(
        private mode: AgentMode,
        goal: string,
        provider: NeoViewProvider
    ) {
        this.memory = new AgentMemory();
        this.planner = new Planner(provider);
        this.provider = provider;
        this.goal = goal;

        // Mode-specific initialization
        if (this.mode === 'fast') this.maxSteps = 5;
        else if (this.mode === 'architect') this.maxSteps = 3;
        else this.maxSteps = 10;

        // If goal provided at startup, treat as input
        if (goal) {
            // We use a slight delay or just let run() handle it if called immediately
        }
    }

    private log(category: string, text: string) {
        this.provider.addLog(category, text);
    }

    // Helper to send user-facing messages
    private sendResponse(content: string, status?: string) {
        this.provider.sendEvent({
            type: 'agent',
            content: content
        });
        if (status) {
            this.provider.sendEvent({ type: 'status', content: status });
        }
    }

    async handleInput(userInput: string) {
        // No internal state logging to UI

        if (this.state === 'IDLE' || this.state === 'COMPLETED' || this.state === 'ERROR') {
            if (this.state !== 'IDLE') {
                this.state = 'IDLE';
                // Reset stats
                this.executionStats = { filesCreated: [], filesModified: [], toolsUsed: new Set() };
                this.stepCount = 0;
                this.currentPlan = [];
            }
            await this.handleIdle(userInput);
        }
        else if (this.state === 'AWAITING_CONFIRMATION') {
            await this.handleConfirmation(userInput);
        }
        else if (this.state === 'EXECUTING') {
            // Treat as Continuation
            this.memory.addStep({
                stepId: 999,
                thought: 'User Feedback',
                action: 'input',
                result: userInput
            });
            // Update status to show we heard them, but don't spam
            this.provider.sendEvent({ type: 'status', content: 'Working...' });
        }
    }

    private async handleIdle(input: string) {
        // Strict Status: Thinking...
        this.provider.sendEvent({ type: 'status', content: 'Thinking...' });

        // Strict Intent Classification
        const classification = await this.classifyIntent(input);

        if (classification.intent === 'greeting') {
            this.sendResponse(
                "Hello. What would you like to work on?",
                "Idle"
            );
            return;
        }

        if (classification.intent === 'question') {
            // Check if it's actually a disguised task e.g. "how do i create a file" -> might be task
            // But if strictly informational:
            const answer = await this.generateAnswer(input);
            this.sendResponse(answer);
            return;
        }

        if (classification.intent === 'task_request') {
            this.pendingTaskSummary = classification.summary;
            this.state = 'AWAITING_CONFIRMATION';

            this.provider.sendEvent({ type: 'stats', stats: { taskName: this.pendingTaskSummary } });

            // Roo-like Behavior: PLAN FIRST
            this.provider.sendEvent({ type: 'status', content: 'Planning...' });

            // Generate initial plan to show competence
            this.currentPlan = await this.planner.createPlan(input);

            const planPreview = this.currentPlan.map(s => `- ${s}`).join('\n');

            this.sendResponse(
                `**Proposed Plan:**\n${planPreview}\n\n**Goal:** ${this.pendingTaskSummary}\n\nShall I proceed?`,
                "Awaiting Confirmation"
            );
            return;
        }

        // Fallback - Treat ambiguous as task request if it looks functional
        // For now, ask clarification
        this.sendResponse("I didn't understand that. Could you clarify if you want me to perform a task?");
    }

    private async handleConfirmation(input: string) {
        const lower = input.toLowerCase().trim();
        const affirmative = ['yes', 'y', 'ok', 'proceed', 'continue', 'do it', 'go'];
        const negative = ['no', 'n', 'cancel', 'stop', 'abort'];

        if (affirmative.some(w => lower.startsWith(w))) {
            this.state = 'EXECUTING';
            this.memory.setGoal(this.pendingTaskSummary); // Lock intent
            // Minimal confirmation
            this.sendResponse("Starting task execution...", "Working...");
            await this.executeLoop();
        }
        else if (negative.some(w => lower.startsWith(w))) {
            this.state = 'IDLE';
            this.pendingTaskSummary = '';
            this.currentPlan = []; // Clear the proposed plan
            this.sendResponse("Task cancelled. Ready for new instructions.", "Idle");
        }
        else {
            this.sendResponse("Please confirm with 'yes' or 'no'.");
        }
    }

    private async executeLoop() {
        // Plan
        if (this.currentPlan.length === 0) {
            this.provider.sendEvent({ type: 'status', content: 'Planning...' });
            this.currentPlan = await this.planner.createPlan(this.memory.getGoal());
            // No verbose plan summary to user, just proceed
        }

        while (this.stepCount < this.maxSteps && this.state === 'EXECUTING') {
            this.stepCount++;

            const history = this.memory.getHistory(); // Includes user injections
            const systemPrompt = this.getSystemPrompt();
            const userPrompt = `
Current Plan:
${this.currentPlan.join('\n')}

History:
${history}

Task: Decide next step. JSON Only.
If done, use tool "done".
`;
            // Strict Status: Working... (No step counter spam)
            this.provider.sendEvent({ type: 'status', content: 'Working...' });

            // Call LLM
            const response = await callLLM(
                [{ role: 'user', content: userPrompt }],
                systemPrompt,
                (e) => this.provider.sendEvent(e) // forwarding stats
            );

            // Parse
            let decision;
            try {
                const jsonMatch = response.match(/\{[\s\S]*\}/);
                if (!jsonMatch) throw new Error('No JSON');
                decision = JSON.parse(jsonMatch[0]);
            } catch (e) {
                // Keep internal error invisible if possible, or simple
                this.log('error', 'Agent produced invalid JSON');
                continue;
            }

            // Track Stats
            if (decision.tool !== 'done') {
                this.executionStats.toolsUsed.add(decision.tool);
                if (decision.tool === 'writeFile') {
                    const file = decision.args[0];
                    // Simple heuristic: if we read it before, it's modified, else created?
                    // For now just track distinct files touched
                    if (!this.executionStats.filesModified.includes(file)) {
                        this.executionStats.filesModified.push(file);
                    }
                }
            }

            if (decision.tool === 'done') {
                this.state = 'COMPLETED';

                // Build Level 2 Summary
                const fileCount = this.executionStats.filesModified.length;
                const toolCount = this.executionStats.toolsUsed.size;
                const summary = `
Task completed.
${decision.thought || "All steps finished."}

<details>
<summary>Execution Details</summary>
- Files Touched: ${fileCount}
- Tools Used: ${Array.from(this.executionStats.toolsUsed).join(', ')}
- Steps Taken: ${this.stepCount}
</details>
`;
                this.sendResponse(summary, "Completed");
                break;
            }

            // Execute Tool
            // We want to hide these from the main chat stream by default
            // But NeoViewProvider sends them as 'tool-call'.
            // FRONTEND (main.js) must handle hiding them.
            this.provider.sendEvent({
                type: 'tool-call',
                tool: decision.tool,
                args: decision.args,
                file: decision.args[0]
            });

            const result = await this.executeToolWithSafety(decision.tool, decision.args);

            this.provider.sendEvent({ type: 'tool-result', content: 'Completed' });

            this.memory.addStep({
                stepId: this.stepCount,
                thought: decision.thought,
                action: `${decision.tool}(${JSON.stringify(decision.args)})`,
                result: result.substring(0, 1500)
            });
        }
    }

    private async executeToolWithSafety(tool: string, args: any[]): Promise<string> {
        // Mode Restrictions
        if (this.mode === 'architect' && (tool === 'writeFile')) {
            return "Error: Architect mode cannot modify files. Please switch to Code mode.";
        }
        if (this.mode === 'ask' && (tool === 'writeFile')) {
            return "Error: Ask mode cannot modify files.";
        }

        // Auto-Approve Check
        const config = vscode.workspace.getConfiguration('neoCode');
        const autoApprove = config.get<any>('autoApprove') || { read: true, write: false, list: true, search: true };

        let requiresApproval = false;
        switch (tool) {
            case 'readFile': requiresApproval = !autoApprove.read; break;
            case 'writeFile': requiresApproval = !autoApprove.write; break;
            case 'listFiles': requiresApproval = !autoApprove.list; break;
            case 'searchCode': requiresApproval = !autoApprove.search; break;
        }

        if (requiresApproval) {
            const approved = await vscode.window.showInformationMessage(
                `Allow '${tool}' on ${args[0]}?`, 'Approve', 'Deny'
            );
            if (approved !== 'Approve') return "User denied permission.";
        }

        try {
            switch (tool) {
                case 'readFile': return await readFile(args[0]);
                case 'writeFile': return await writeFile(args[0], args[1]);
                case 'listFiles': return await listFiles(args[0]);
                case 'searchCode': return await searchCode(args[0]);
                default: return 'Unknown tool';
            }
        } catch (error: any) {
            return `Tool Execution Error: ${error.message}`;
        }
    }

    private async classifyIntent(input: string): Promise<any> {
        const prompt = `
Classify this input for a coding agent.
Input: "${input}"
Categories: 
1. greeting (hello, hi, hey)
2. question (purely theoretical, definitions, explanations of concepts)
3. task_request (create code, refactor, fix bug, "how do I...", "make...", "write...")

BIAS: Prefer 'task_request' if the user implies writing or changing code.
Example: "how do I make a button" -> task_request (Summary: Create a button)

Return JSON: { "intent": "greeting"|"question"|"task_request", "summary": "1-line task summary if task" }
`;
        const res = await callLLM([{ role: 'user', content: prompt }], "Classifier", () => { });
        try {
            return JSON.parse(res.match(/\{[\s\S]*\}/)?.[0] || '{}');
        } catch {
            return { intent: 'task_request', summary: input };
        }
    }

    private async generateAnswer(question: string): Promise<string> {
        return await callLLM([{ role: 'user', content: question }], "You are a helpful coding assistant. Answer concisely.", () => { });
    }

    private getSystemPrompt() {
        // Base instructions
        let prompt = `You are Neo Code, a professional coding agent.
CURRENT MODE: ${this.mode.toUpperCase()}
`;

        // Mode specific instructions
        switch (this.mode) {
            case 'fast':
                prompt += `
GOAL: Complete the task QUICKLY.
- Minify planning.
- Combine steps where safe.
- Assume context is sufficient.
`;
                break;
            case 'code':
                prompt += `
GOAL: Write high-quality, maintainable code.
- Plan carefully.
- Create/modify files safely.
- Verify important steps.
`;
                break;
            case 'architect':
                prompt += `
GOAL: Design and Plan ONLY.
- DO NOT WRITE CODE or create files.
- DO NOT execute commands.
- Use 'done' after creating a detailed plan/summary.
`;
                break;
            case 'ask':
                prompt += `
GOAL: Answer questions and explain concepts.
- DO NOT modify the codebase.
- Use 'readFile' or 'searchCode' only for context.
- Provide clear, educational explanations.
`;
                break;
            case 'debug':
                prompt += `
GOAL: Analyze and Fix Bugs.
- Search for error patterns.
- Read minimal file sets to isolate issues.
- Propose fixes before applying.
`;
                break;
        }

        prompt += `
TOOLS:
- readFile(path)
- writeFile(path, content)
- listFiles(path)
- searchCode(query)
- done()

RESPONSE FORMAT:
You must output a SINGLE JSON object. 
Example:
{
  "thought": "I need to read the file.",
  "tool": "readFile",
  "args": ["src/main.ts"]
}

Do not output markdown blocks or conversational text. Just the JSON.`;
        return prompt;
    }

    // Legacy / interface compatibility
    async run(input?: string) {
        const text = input || this.goal;
        if (text) await this.handleInput(text);
    }
}
