export interface AgentStep {
    stepId: number;
    thought: string;
    action: string;
    result: string;
}

export class AgentMemory {
    private steps: AgentStep[] = [];
    private goal: string = '';

    constructor() { }

    setGoal(goal: string) {
        this.goal = goal;
    }

    getGoal(): string {
        return this.goal;
    }

    addStep(step: AgentStep) {
        this.steps.push(step);
    }

    getHistory(): string {
        return this.steps.map(s =>
            `## Step ${s.stepId}
Thought: ${s.thought}
Action: ${s.action}
Result: ${s.result}
`
        ).join('\n');
    }

    clear() {
        this.steps = [];
        this.goal = '';
    }
}
