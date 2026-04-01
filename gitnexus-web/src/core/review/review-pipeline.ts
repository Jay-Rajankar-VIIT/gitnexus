import { SystemMessage } from '@langchain/core/messages';
import { createChatModel } from '../llm/agent';
import type { ProviderConfig } from '../llm/types';
import type { RawReviewFinding, ReviewCategory } from './types';

interface ReviewContext {
  language: string;
  projectContext?: string;
  snippets: Array<{
    filePath: string;
    content: string;
  }>;
}

const CATEGORY_PROMPTS: Record<ReviewCategory, string> = {
  bug: 'Find logic bugs, null/undefined risks, edge-case failures, and incorrect behavior.',
  security: 'Find vulnerabilities including injection, authz/authn gaps, secret exposure, and unsafe deserialization.',
  performance: 'Find performance bottlenecks, unnecessary allocations, N+1 patterns, and expensive loops.',
  style: 'Find code quality issues: readability, maintainability, naming, and convention mismatches.',
};

const extractJsonBlock = (text: string): string => {
  const fenced = text.match(/```json\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBracket = text.indexOf('[');
  if (firstBracket === -1) return '[]';
  let depth = 0;
  for (let i = firstBracket; i < text.length; i++) {
    const ch = text[i];
    if (ch === '[') depth += 1;
    if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(firstBracket, i + 1);
      }
    }
  }
  return '[]';
};

const parseFindings = (raw: string): RawReviewFinding[] => {
  try {
    const parsed = JSON.parse(extractJsonBlock(raw));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item === 'object');
  } catch {
    return [];
  }
};

const buildUserPrompt = (
  category: ReviewCategory,
  context: ReviewContext,
  maxFindings: number,
): string => {
  const filesBlock = context.snippets
    .map((snippet) => `FILE: ${snippet.filePath}\n\`\`\`\n${snippet.content}\n\`\`\``)
    .join('\n\n');

  return [
    `Category: ${category}`,
    `Language: ${context.language}`,
    context.projectContext ? `Project context: ${context.projectContext}` : '',
    `Task: ${CATEGORY_PROMPTS[category]}`,
    `Return at most ${maxFindings} findings in strict JSON array format.`,
    'Each item schema:',
    '{ "filePath": string, "startLine": number|optional, "endLine": number|optional, "severity": "critical|high|medium|low|info", "category": string, "evidence": string, "recommendation": string, "confidence": number }',
    '',
    'Code files:',
    filesBlock,
  ].filter(Boolean).join('\n');
};

export const runAiReviewPipeline = async (
  providerConfig: ProviderConfig,
  context: ReviewContext,
  maxFindingsPerCategory: number = 12,
): Promise<Record<ReviewCategory, RawReviewFinding[]>> => {
  const model = createChatModel(providerConfig);
  const result: Record<ReviewCategory, RawReviewFinding[]> = {
    bug: [],
    security: [],
    performance: [],
    style: [],
  };

  const categories: ReviewCategory[] = ['bug', 'security', 'performance', 'style'];

  for (const category of categories) {
    const response = await model.invoke([
      new SystemMessage(
        'You are a senior code reviewer. Return only valid JSON array. No markdown, no prose.',
      ),
      { role: 'user', content: buildUserPrompt(category, context, maxFindingsPerCategory) },
    ]);

    const content = Array.isArray(response.content)
      ? response.content.map((c: any) => (typeof c === 'string' ? c : c?.text ?? '')).join('\n')
      : String(response.content ?? '');

    result[category] = parseFindings(content).map((finding) => ({
      ...finding,
      category: finding.category ?? category,
    }));
  }

  return result;
};
