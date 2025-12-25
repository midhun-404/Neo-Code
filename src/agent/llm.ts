import * as vscode from 'vscode';
import * as https from 'https';

export async function callLLM(
    messages: { role: string; content: string }[],
    systemPrompt: string,
    onApiEvent?: (data: any) => void
): Promise<string> {
    const config = vscode.workspace.getConfiguration('neoCode');
    const provider = config.get<string>('provider') || 'openrouter';
    const apiKey = config.get<string>('apiKey') || '';
    const model = config.get<string>('model') || 'anthropic/claude-3.5-sonnet';

    if (!apiKey && provider !== 'openrouter') {
        // OpenRouter might work with free models without key sometimes, but usually needs one.
        // allowing empty key for testing if user really wants.
    }

    let apiUrl = '';
    let headers: any = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
    };

    if (provider === 'openrouter') {
        apiUrl = 'https://openrouter.ai/api/v1/chat/completions';
        headers['HTTP-Referer'] = 'https://github.com/Start-Code/neo-code';
        headers['X-Title'] = 'Neo Code';
    } else if (provider === 'openai') {
        apiUrl = 'https://api.openai.com/v1/chat/completions';
    } else if (provider === 'anthropic') {
        apiUrl = 'https://openrouter.ai/api/v1/chat/completions';
    }

    const payload = JSON.stringify({
        model: model,
        messages: [
            { role: 'system', content: systemPrompt },
            ...messages
        ],
        temperature: 0.2
    });

    // Notify UI of request
    if (onApiEvent) {
        onApiEvent({
            type: 'api-req',
            method: 'POST',
            url: apiUrl,
            provider: provider,
            model: model,
            tokens: payload.length / 4 // rough estimate
        });
    }

    const MAX_RETRIES = 5; // Increased from 3
    let attempt = 0;

    while (attempt < MAX_RETRIES) {
        try {
            return await new Promise((resolve, reject) => {
                const url = new URL(apiUrl);
                const options = { method: 'POST', headers: headers };

                const req = https.request(url, options, (res) => {
                    let data = '';
                    res.on('data', chunk => data += chunk);
                    res.on('end', () => {
                        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
                            try {
                                const json = JSON.parse(data);
                                const content = json.choices?.[0]?.message?.content;

                                if (!content) reject(new Error('Empty response from LLM'));
                                else {
                                    // Extract Usage
                                    const usage = json.usage || {};
                                    if (onApiEvent) {
                                        onApiEvent({
                                            type: 'stats',
                                            stats: {
                                                tokensIn: usage.prompt_tokens || 0,
                                                tokensOut: usage.completion_tokens || 0,
                                                contextUsed: usage.total_tokens || 0,
                                                payloadSizeKB: Math.round(data.length / 1024 * 10) / 10
                                            }
                                        });
                                    }
                                    resolve(content);
                                }
                            } catch (e) {
                                reject(new Error(`JSON Parse Error: ${data}`));
                            }
                        } else {
                            // Try to parse more detailed error info
                            let errorMessage = `API Error [${res.statusCode}]`;
                            let isRateLimit = res.statusCode === 429 || (res.statusCode && res.statusCode >= 500);

                            try {
                                const errJson = JSON.parse(data);
                                if (errJson.error?.metadata?.raw) {
                                    errorMessage += `: ${errJson.error.metadata.raw}`;
                                } else if (errJson.error?.message) {
                                    errorMessage += `: ${errJson.error.message}`;
                                }
                            } catch (e) {
                                errorMessage += `: ${data}`;
                            }

                            if (isRateLimit) {
                                reject(new Error(`RETRY_ABLE_ERROR: ${errorMessage}`));
                            } else {
                                reject(new Error(errorMessage));
                            }
                        }
                    });
                });

                req.on('error', (e) => reject(e));
                req.write(payload);
                req.end();
            });
        } catch (error: any) {
            attempt++;
            if (error.message.includes('RETRY_ABLE_ERROR') && attempt < MAX_RETRIES) {
                const delay = Math.pow(2, attempt) * 2000; // Slower backoff: 2s, 8s, 18s...
                // Notify via callback if possible? Can't easily changes promise sig types here without breaking caller types too much
                // console.warn(`LLM Rate Limited (Attempt ${attempt})...`);
                await new Promise(r => setTimeout(r, delay));
                continue;
            }
            throw error;
        }
    }
    throw new Error('Max retries exceeded');
}
