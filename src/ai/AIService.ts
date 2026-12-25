import type { AIProvider, AIRequest } from './AIProvider';
import { FallbackProvider } from './FallbackProvider';
import { OpenAIProvider } from './OpenAIProvider';
import { AnthropicProvider } from './AnthropicProvider';
import { XAIProvider } from './XAIProvider';
import { ProxyAIProvider } from './ProxyAIProvider';
import { AI_USE_PROXY } from './aiConfig';
import { settings } from '../core/GameSettings';

export interface BarkContext {
  event: string;
  realm?: string;
  heroClass?: string;
  altarsLeft?: number;
  healthPercent?: number;
}

class AIService {
  private fallback = new FallbackProvider();
  private primary: AIProvider;
  private cache = new Map<string, string>();

  constructor() {
    this.primary = this.choose();
  }

  refresh(): void {
    this.primary = this.choose();
  }

  async checkConnection(): Promise<{ connected: boolean; provider: string }> {
    const provider = settings.get('aiProvider');
    if (provider === 'fallback') return { connected: false, provider };
    if (AI_USE_PROXY) {
      try {
        const res = await fetch('api/health', { signal: AbortSignal.timeout(4000) });
        // Static hosts answer /api with 404 HTML. Treat anything but JSON as offline
        // and never throw into the console.
        if (!res.ok) return { connected: false, provider };
        const ct = res.headers.get('content-type') ?? '';
        if (!ct.includes('application/json')) return { connected: false, provider };
        const data = await res.json();
        return { connected: !!data?.providers?.[provider], provider };
      } catch {
        return { connected: false, provider };
      }
    }
    return { connected: this.primary.available(), provider };
  }

  private choose(): AIProvider {
    const provider = settings.get('aiProvider');
    if (provider === 'fallback') return this.fallback;
    if (AI_USE_PROXY) return new ProxyAIProvider(provider);
    switch (provider) {
      case 'openai':
        return new OpenAIProvider();
      case 'anthropic':
        return new AnthropicProvider();
      case 'xai':
        return new XAIProvider();
      default:
        return this.fallback;
    }
  }

  private async run(req: AIRequest, cache: 'never' | 'offlineOnly'): Promise<{ text: string; live: boolean }> {
    const canLive = this.primary !== this.fallback;
    const key = `${req.context ?? ''}|${req.prompt}`;
    const useCache = cache === 'offlineOnly' && !canLive;
    if (useCache && this.cache.has(key)) return { text: this.cache.get(key)!, live: false };
    let out = '';
    if (canLive) {
      try {
        if (this.primary.available()) out = await this.primary.complete(req);
      } catch {
        out = '';
      }
    }
    if (out) return { text: out, live: true };
    const fb = await this.fallback.complete(req);
    if (useCache) this.cache.set(key, fb);
    return { text: fb, live: false };
  }

  async generateQuest(levelName: string): Promise<string> {
    const req: AIRequest = {
      context: 'quest',
      prompt: `Write the objective for a dungeon called "${levelName}" where the hero must destroy spawn generators and slay the Grave Warden to open the exit.`,
      maxTokens: 64,
    };
    if (!settings.get('aiQuestEnabled')) return this.fallback.complete(req);
    return (await this.run(req, 'offlineOnly')).text;
  }

  async generateBark(ctx: BarkContext | string): Promise<{ text: string; live: boolean }> {
    if (!settings.get('aiBarksEnabled')) return { text: '', live: false };
    const event = typeof ctx === 'string' ? ctx : ctx.event;
    const facts =
      typeof ctx === 'string'
        ? ''
        : [
            ctx.realm ? `Realm: ${ctx.realm}.` : '',
            ctx.heroClass ? `Hero class: ${ctx.heroClass}.` : '',
            ctx.altarsLeft != null ? `Altars remaining: ${ctx.altarsLeft}.` : '',
            ctx.healthPercent != null ? `Hero health: ${ctx.healthPercent}%.` : '',
          ]
            .filter(Boolean)
            .join(' ');
    const prompt = facts
      ? `React to this moment with one sharp DM line — hazard, consequence, or mood, not a recap: ${event}. ${facts}`
      : `React to this moment with one sharp DM line — hazard, consequence, or mood, not a recap: ${event}.`;
    return this.run({ context: 'bark', prompt, maxTokens: 40, reasoningEffort: 'none' }, 'never');
  }

  async generateCompanionBark(): Promise<string> {
    if (!settings.get('aiBarksEnabled') || !settings.get('companionAI').aiBarks) return '';
    return (await this.run({ context: 'companion', prompt: 'An ally shouts encouragement in battle.', maxTokens: 28, reasoningEffort: 'none' }, 'never')).text;
  }

  async generateItemFlavor(itemName: string): Promise<string> {
    return (await this.run({ context: 'item', prompt: `One line of flavor for an item called "${itemName}".`, maxTokens: 28 }, 'offlineOnly')).text;
  }

  async generateRealmIntro(realm: string, heroClass?: string): Promise<{ text: string; live: boolean }> {
    if (!settings.get('aiBarksEnabled')) return { text: '', live: false };
    return this.run(
      {
        context: 'intro',
        prompt: `The party enters ${realm}.${heroClass ? ` Led by a ${heroClass}.` : ''} In 2-3 atmospheric sentences, set the scene: the place, the Undermaw's influence here, and a hint of the danger waiting.`,
        maxTokens: 180,
        reasoningEffort: 'low',
      },
      'never'
    );
  }

  async generateBossIntro(realm: string): Promise<{ text: string; live: boolean }> {
    if (!settings.get('aiBarksEnabled')) return { text: '', live: false };
    return this.run(
      {
        context: 'boss',
        prompt: `The warden of ${realm} rises to face the heroes. Announce the boss battle in 1-2 dramatic, ominous lines.`,
        maxTokens: 90,
        reasoningEffort: 'low',
      },
      'never'
    );
  }

  async generateVictory(realm: string, heroClass?: string): Promise<{ text: string; live: boolean }> {
    if (!settings.get('aiBarksEnabled')) return { text: '', live: false };
    return this.run(
      {
        context: 'victory',
        prompt: `The warden of ${realm} is slain and the party stands victorious${heroClass ? `, led by a ${heroClass}` : ''}. Give 2-3 triumphant sentences of hard-won closure.`,
        maxTokens: 180,
        reasoningEffort: 'low',
      },
      'never'
    );
  }

  async generateDeath(realm: string): Promise<{ text: string; live: boolean }> {
    if (!settings.get('aiBarksEnabled')) return { text: '', live: false };
    return this.run(
      {
        context: 'death',
        prompt: `The entire party has fallen in ${realm}. Give 1-2 poetic, grim sentences marking their end.`,
        maxTokens: 160,
        reasoningEffort: 'low',
      },
      'never'
    );
  }

  async generateExamine(subject: string, realm: string, knownDetail?: string): Promise<{ text: string; live: boolean }> {
    if (!settings.get('aiBarksEnabled')) return { text: '', live: false };
    const base = knownDetail
      ? `The hero already knows: "${knownDetail}" Do NOT repeat that. Add ONE new detail — a hidden clue, lurking threat, or actionable hint.`
      : `Add ONE new detail the hero might act on — a hidden clue, lurking threat, or grim mood.`;
    return this.run(
      {
        context: 'examine',
        prompt: `First study of ${subject} in ${realm}. ${base} One or two sentences max.`,
        maxTokens: 90,
        reasoningEffort: 'none',
      },
      'never'
    );
  }

  async generateAltarProgress(realm: string, altarsLeft: number): Promise<{ text: string; live: boolean }> {
    if (!settings.get('aiBarksEnabled')) return { text: '', live: false };
    const status = altarsLeft <= 0 ? 'The last altar is down; the exit awaits.' : `${altarsLeft} altar${altarsLeft === 1 ? '' : 's'} still stand.`;
    return this.run(
      {
        context: 'progress',
        prompt: `An altar in ${realm} is destroyed. ${status} Give one short, urgent quest-log update under 14 words.`,
        maxTokens: 40,
        reasoningEffort: 'none',
      },
      'never'
    );
  }
}

export const aiService = new AIService();
