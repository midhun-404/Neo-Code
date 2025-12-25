import { callLLM } from './llm';

const PLANNER_SYSTEM_PROMPT = `
You are the Planner for Neo Code, an autonomous coding agent.
Your job is to breakdown a high-level user goal into a concise, sequential list of steps.
The available tools are:
- readFile(path): Read file content.
- writeFile(path, content): Create or update a file.
- listFiles(path): List directory contents.
- searchCode(query): Search for text in the workspace.

Format your output as a simple numbered list.
Example:
1. List files in src/ to understand structure.
2. Read src/main.ts to check current logic.
3. Write new function to src/main.ts.
`;

export class Planner {
    private currentPlan: string[] = [];

    constructor(private provider: any) { } // Need provider to send events

    hasPlan(): boolean {
        return this.currentPlan.length > 0;
    }

    async createPlan(goal: string): Promise<string[]> {
        const response = await callLLM(
            [{ role: 'user', content: `Goal: ${goal}\nCreate a step-by-step plan.` }],
            PLANNER_SYSTEM_PROMPT,
            (event) => {
                if (this.provider && this.provider.sendEvent) {
                    this.provider.sendEvent(event);
                }
            }
        );

        // Simple parsing of numbered list
        const steps = response.split('\n')
            .map(line => line.trim())
            .filter(line => /^\d+\./.test(line))
            .map(line => line.replace(/^\d+\.\s*/, ''));

        this.currentPlan = steps;
        return steps;
    }
}
