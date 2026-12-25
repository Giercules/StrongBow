import type { AIProvider, AIRequest } from './AIProvider';
import { AI_FETCH_TIMEOUT_MS } from './AIProvider';

// Routes requests through the local Express proxy, keeping API keys server-side.
export class ProxyAIProvider implements AIProvider {
  readonly id: string;
  private target: string;

  constructor(target: string) {
    this.id = `proxy:${target}`;
    this.target = target;
  }

  available(): boolean {
    return true; // assume the proxy is reachable; AIService falls back on error
  }

  async complete(req: AIRequest): Promise<string> {
    const res = await fetch('api/ai/complete', {
      method: 'POST',
      signal: AbortSignal.timeout(AI_FETCH_TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: req.prompt,
        context: req.context,
        maxTokens: req.maxTokens ?? 40,
        reasoningEffort: req.reasoningEffort ?? 'none',
        provider: this.target,
      }),
    });
    if (!res.ok) throw new Error(`Proxy ${res.status}`);
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) throw new Error('Proxy offline');
    const data = await res.json();
    return (data.text ?? '').trim();
  }
}
