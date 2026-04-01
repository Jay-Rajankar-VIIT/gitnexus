/**
 * AI-Driven Code Review Agent
 * 
 * Multi-agent code review pipeline that sequences specialized review agents:
 * 1. Bug Detection - finds potential bugs, logic errors, runtime issues
 * 2. Security Audit - checks for vulnerabilities and unsafe patterns
 * 3. Performance Review - identifies bottlenecks and optimization opportunities
 * 4. Code Style Review - reviews readability, naming, documentation
 * 5. Aggregation - combines findings into a structured report
 * 
 * Uses chain-of-thought prompting for thorough analysis.
 * Leverages existing knowledge graph tools for deep code understanding.
 */

import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import type { ProviderConfig } from './types';
import { createChatModel } from './agent';
import type {
  ReviewLanguage,
  ReviewFinding,
  ReviewCategory,
  ReviewSeverity,
  CodeReviewReport,
  CategorySummary,
  ReviewProgress,
  ReviewPipelineStatus,
} from './review-types';

/**
 * Callback for streaming review progress updates
 */
export type ReviewProgressCallback = (progress: ReviewProgress) => void;

/**
 * Detect language from file extensions in the codebase
 */
function detectLanguage(fileContents: Map<string, string>): ReviewLanguage {
  const extensions: Record<string, number> = {};
  for (const filePath of fileContents.keys()) {
    const ext = filePath.split('.').pop()?.toLowerCase() || '';
    extensions[ext] = (extensions[ext] || 0) + 1;
  }

  const pyCount = (extensions['py'] || 0);
  const javaCount = (extensions['java'] || 0);
  const jsCount = (extensions['js'] || 0) + (extensions['jsx'] || 0);
  const tsCount = (extensions['ts'] || 0) + (extensions['tsx'] || 0);

  const counts = [
    { lang: 'python' as ReviewLanguage, count: pyCount },
    { lang: 'java' as ReviewLanguage, count: javaCount },
    { lang: 'javascript' as ReviewLanguage, count: jsCount + tsCount },
  ];

  counts.sort((a, b) => b.count - a.count);
  if (counts[0].count === 0) return 'javascript'; // default
  if (counts[0].lang === 'javascript' && tsCount > jsCount) return 'typescript';
  return counts[0].lang;
}

/**
 * Get relevant code files for review (filter by language)
 */
function getReviewableFiles(
  fileContents: Map<string, string>,
  language: ReviewLanguage
): Map<string, string> {
  const langExtensions: Record<string, string[]> = {
    python: ['py'],
    java: ['java'],
    javascript: ['js', 'jsx', 'mjs'],
    typescript: ['ts', 'tsx', 'mts'],
    auto: ['py', 'java', 'js', 'jsx', 'ts', 'tsx', 'mjs', 'mts'],
  };

  const exts = langExtensions[language] || langExtensions['auto'];
  const filtered = new Map<string, string>();

  for (const [filePath, content] of fileContents.entries()) {
    const ext = filePath.split('.').pop()?.toLowerCase() || '';
    if (exts.includes(ext)) {
      // Skip test files, config files, and generated files
      const lower = filePath.toLowerCase();
      if (
        lower.includes('test') ||
        lower.includes('spec') ||
        lower.includes('__pycache__') ||
        lower.includes('node_modules') ||
        lower.includes('.min.') ||
        lower.includes('dist/') ||
        lower.includes('build/')
      ) {
        continue;
      }
      filtered.set(filePath, content);
    }
  }

  return filtered;
}

/**
 * Build code context string for the LLM (limited to avoid token overflow)
 */
function buildCodeContext(files: Map<string, string>, maxChars: number = 30000): string {
  const lines: string[] = [];
  let charCount = 0;
  let fileCount = 0;

  // Sort by file path for consistency
  const sortedEntries = [...files.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  for (const [filePath, content] of sortedEntries) {
    const fileBlock = `\n--- FILE: ${filePath} ---\n${content}\n`;
    if (charCount + fileBlock.length > maxChars) {
      lines.push(`\n... (${files.size - fileCount} more files not shown due to size limits)`);
      break;
    }
    lines.push(fileBlock);
    charCount += fileBlock.length;
    fileCount++;
  }

  return lines.join('');
}

/**
 * Parse findings from LLM response text
 */
function parseFindings(
  responseText: string,
  category: ReviewCategory,
  existingIds: Set<string>
): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  
  // Parse structured findings from the LLM response
  // Expected format: FINDING blocks separated by ---
  const findingBlocks = responseText.split(/---+/).filter(block => block.trim());

  for (const block of findingBlocks) {
    const severityMatch = block.match(/\*?\*?Severity\*?\*?:\s*(critical|warning|info)/i);
    const titleMatch = block.match(/\*?\*?Title\*?\*?:\s*(.+)/i);
    const fileMatch = block.match(/\*?\*?File\*?\*?:\s*(.+)/i);
    const lineMatch = block.match(/\*?\*?Line(?:s)?\*?\*?:\s*(\d+)(?:\s*[-–]\s*(\d+))?/i);
    const descMatch = block.match(/\*?\*?Description\*?\*?:\s*([\s\S]*?)(?=\*?\*?(?:Suggestion|File|Line|Severity|Title)\*?\*?:|$)/i);
    const suggestionMatch = block.match(/\*?\*?Suggestion\*?\*?:\s*([\s\S]*?)(?=\*?\*?(?:Description|File|Line|Severity|Title)\*?\*?:|---+|$)/i);

    if (titleMatch && descMatch) {
      const id = `${category}-${findings.length}-${Date.now()}`;
      if (existingIds.has(id)) continue;
      existingIds.add(id);

      findings.push({
        id,
        category,
        severity: (severityMatch?.[1]?.toLowerCase() as ReviewSeverity) || 'info',
        title: titleMatch[1].trim(),
        description: descMatch[1].trim(),
        filePath: fileMatch?.[1]?.trim() || 'unknown',
        startLine: lineMatch ? parseInt(lineMatch[1], 10) : undefined,
        endLine: lineMatch?.[2] ? parseInt(lineMatch[2], 10) : undefined,
        suggestion: suggestionMatch?.[1]?.trim(),
      });
    }
  }

  // If structured parsing found nothing, try a simpler approach
  if (findings.length === 0 && responseText.trim().length > 50) {
    // Look for numbered items or bullet points
    const bulletPoints = responseText.split(/\n(?=\d+\.|[-*•])/);
    for (const point of bulletPoints) {
      const trimmed = point.trim();
      if (trimmed.length < 20) continue;

      // Try to extract file references
      const fileRef = trimmed.match(/`?([a-zA-Z0-9_\-./\\]+\.[a-zA-Z0-9]+)`?(?::(\d+))?/);
      const id = `${category}-${findings.length}-${Date.now()}`;
      if (existingIds.has(id)) continue;
      existingIds.add(id);

      // Infer severity from keywords
      let severity: ReviewSeverity = 'info';
      const lower = trimmed.toLowerCase();
      if (lower.includes('critical') || lower.includes('severe') || lower.includes('vulnerability') || lower.includes('injection')) {
        severity = 'critical';
      } else if (lower.includes('warning') || lower.includes('potential') || lower.includes('risk') || lower.includes('issue')) {
        severity = 'warning';
      }

      findings.push({
        id,
        category,
        severity,
        title: trimmed.slice(0, 80).replace(/^[\d.)\-*•\s]+/, '').trim(),
        description: trimmed,
        filePath: fileRef?.[1] || 'unknown',
        startLine: fileRef?.[2] ? parseInt(fileRef[2], 10) : undefined,
      });
    }
  }

  return findings;
}

/**
 * Create the system prompt for a specific review agent
 */
function createAgentPrompt(category: ReviewCategory, language: string): string {
  const baseInstructions = `You are a senior code reviewer performing a ${language} code review. Use chain-of-thought reasoning to carefully analyze each piece of code.

CRITICAL: Output your findings in the following structured format. Separate each finding with "---":

---
**Severity**: critical | warning | info
**Title**: Brief title of the issue
**File**: path/to/file.ext
**Lines**: startLine-endLine
**Description**: Detailed explanation of the issue
**Suggestion**: How to fix it
---

If you find no issues, respond with: "No issues found in this category."
Be specific and cite exact file paths and line numbers.`;

  const categoryInstructions: Record<ReviewCategory, string> = {
    bug: `${baseInstructions}

## Bug Detection Focus
You are the BUG DETECTION agent. Focus exclusively on:
- Logic errors and incorrect conditions
- Null/undefined reference errors
- Off-by-one errors in loops and array indexing
- Race conditions and concurrency issues
- Unhandled exceptions and error cases
- Type mismatches and incorrect type conversions
- Missing return statements
- Infinite loops or recursion without base cases
- Variable shadowing causing unexpected behavior
- Incorrect operator usage (= vs ==, & vs &&)

Think step-by-step through the code execution flow. Consider edge cases.`,

    security: `${baseInstructions}

## Security Audit Focus
You are the SECURITY AUDIT agent. Focus exclusively on:
- SQL injection vulnerabilities
- Cross-site scripting (XSS) risks
- Hardcoded secrets, API keys, or passwords
- Insecure deserialization
- Path traversal vulnerabilities
- Command injection risks
- Insecure random number generation
- Missing input validation and sanitization
- Insecure cryptographic practices
- Excessive permissions or missing access controls
- CSRF vulnerabilities
- Sensitive data exposure in logs or error messages

Think about attack vectors and how an adversary could exploit each pattern.`,

    performance: `${baseInstructions}

## Performance Review Focus
You are the PERFORMANCE REVIEW agent. Focus exclusively on:
- Unnecessary computations inside loops
- N+1 query patterns
- Missing memoization or caching opportunities
- Inefficient data structures (e.g., array when Set would be better)
- Redundant re-renders or unnecessary state updates
- Large synchronous operations blocking the event loop
- Memory leaks (event listeners not cleaned up, closures holding references)
- Inefficient string concatenation in loops
- Missing pagination for large data sets
- Unnecessary deep copies of objects

Consider algorithmic complexity and practical impact.`,

    style: `${baseInstructions}

## Code Style Review Focus
You are the CODE STYLE agent. Focus exclusively on:
- Inconsistent naming conventions
- Functions that are too long or do too many things
- Missing or inadequate documentation/comments
- Dead code or unused imports
- Excessive nesting depth
- Magic numbers without named constants
- Inconsistent error handling patterns
- Missing type annotations (for typed languages)
- Code duplication that should be extracted
- Poor variable naming that reduces readability

Focus on the most impactful style improvements, not nitpicking.`,
  };

  return categoryInstructions[category];
}

/**
 * Run a single review agent
 */
async function runReviewAgent(
  model: BaseChatModel,
  category: ReviewCategory,
  codeContext: string,
  language: string,
  existingIds: Set<string>,
): Promise<ReviewFinding[]> {
  const systemPrompt = createAgentPrompt(category, language);

  const messages = [
    new SystemMessage(systemPrompt),
    new HumanMessage(
      `Review the following ${language} code. Analyze it thoroughly using chain-of-thought reasoning.\n\n${codeContext}`
    ),
  ];

  try {
    const response = await model.invoke(messages);
    const responseText = typeof response.content === 'string' 
      ? response.content 
      : Array.isArray(response.content) 
        ? response.content.map((c: { type: string; text?: string }) => typeof c === 'string' ? c : c.text || '').join('')
        : String(response.content);

    return parseFindings(responseText, category, existingIds);
  } catch (error) {
    console.error(`Review agent ${category} failed:`, error);
    return [];
  }
}

/**
 * Generate the aggregated report with quality score
 */
async function generateAggregatedReport(
  model: BaseChatModel,
  findings: ReviewFinding[],
  projectName: string,
  language: ReviewLanguage,
  filesAnalyzed: number,
  linesAnalyzed: number,
): Promise<{ qualityScore: number; overallSummary: string; recommendations: string[] }> {
  const findingsSummary = findings.map(f => 
    `[${f.severity.toUpperCase()}] ${f.category}: ${f.title} (${f.filePath}${f.startLine ? `:${f.startLine}` : ''})`
  ).join('\n');

  const systemPrompt = `You are a senior code review lead. Given the findings from a multi-agent code review, produce a final assessment.

Respond in this EXACT format:
QUALITY_SCORE: <number 0-100>
SUMMARY: <2-3 sentence overall assessment>
RECOMMENDATIONS:
1. <first recommendation>
2. <second recommendation>
3. <third recommendation>

Scoring guide:
- 90-100: Excellent - minimal or no issues
- 70-89: Good - minor issues only
- 50-69: Needs improvement - several warnings
- 30-49: Poor - critical issues found
- 0-29: Critical - many severe issues`;

  const humanMessage = `Project: ${projectName}
Language: ${language}
Files analyzed: ${filesAnalyzed}
Lines analyzed: ${linesAnalyzed}
Total findings: ${findings.length} (${findings.filter(f => f.severity === 'critical').length} critical, ${findings.filter(f => f.severity === 'warning').length} warnings, ${findings.filter(f => f.severity === 'info').length} info)

Findings:
${findingsSummary || 'No issues found.'}`;

  try {
    const response = await model.invoke([
      new SystemMessage(systemPrompt),
      new HumanMessage(humanMessage),
    ]);

    const text = typeof response.content === 'string' 
      ? response.content 
      : String(response.content);

    // Parse quality score
    const scoreMatch = text.match(/QUALITY_SCORE:\s*(\d+)/);
    const qualityScore = scoreMatch ? Math.min(100, Math.max(0, parseInt(scoreMatch[1], 10))) : 50;

    // Parse summary
    const summaryMatch = text.match(/SUMMARY:\s*([\s\S]*?)(?=RECOMMENDATIONS:|$)/);
    const overallSummary = summaryMatch?.[1]?.trim() || 'Code review completed.';

    // Parse recommendations
    const recsMatch = text.match(/RECOMMENDATIONS:\s*([\s\S]*?)$/);
    const recommendations = recsMatch
      ? recsMatch[1]
          .split(/\n/)
          .map(line => line.replace(/^\d+\.\s*/, '').trim())
          .filter(line => line.length > 5)
      : ['Review and address the identified findings.'];

    return { qualityScore, overallSummary, recommendations };
  } catch (error) {
    console.error('Aggregation failed:', error);
    
    // Fallback scoring based on findings
    const criticalCount = findings.filter(f => f.severity === 'critical').length;
    const warningCount = findings.filter(f => f.severity === 'warning').length;
    const qualityScore = Math.max(0, 100 - (criticalCount * 20) - (warningCount * 5));

    return {
      qualityScore,
      overallSummary: `Code review found ${findings.length} issues (${criticalCount} critical, ${warningCount} warnings).`,
      recommendations: ['Address critical issues first.', 'Review warnings for potential improvements.'],
    };
  }
}

/**
 * Build category summaries from findings
 */
function buildCategorySummaries(findings: ReviewFinding[]): CategorySummary[] {
  const categories: ReviewCategory[] = ['bug', 'security', 'performance', 'style'];
  
  return categories.map(category => {
    const categoryFindings = findings.filter(f => f.category === category);
    const critical = categoryFindings.filter(f => f.severity === 'critical').length;
    const warning = categoryFindings.filter(f => f.severity === 'warning').length;
    const info = categoryFindings.filter(f => f.severity === 'info').length;
    
    let summary: string;
    if (categoryFindings.length === 0) {
      summary = 'No issues found.';
    } else if (critical > 0) {
      summary = `Found ${critical} critical issue${critical > 1 ? 's' : ''} requiring immediate attention.`;
    } else if (warning > 0) {
      summary = `Found ${warning} warning${warning > 1 ? 's' : ''} that should be reviewed.`;
    } else {
      summary = `Found ${info} informational suggestion${info > 1 ? 's' : ''}.`;
    }

    return {
      category,
      totalFindings: categoryFindings.length,
      critical,
      warning,
      info,
      summary,
    };
  });
}

/**
 * Run the complete code review pipeline
 * 
 * Sequences 4 specialized agents + aggregation:
 * Bug Detection → Security Audit → Performance Review → Style Review → Aggregation
 */
export async function runCodeReviewPipeline(
  config: ProviderConfig,
  fileContents: Map<string, string>,
  projectName: string,
  language: ReviewLanguage = 'auto',
  onProgress?: ReviewProgressCallback,
): Promise<CodeReviewReport> {
  // Step 0: Initialize
  const effectiveLanguage = language === 'auto' ? detectLanguage(fileContents) : language;
  
  onProgress?.({
    status: 'initializing',
    currentAgent: 'Initializing',
    percent: 0,
    message: 'Preparing code review pipeline...',
    partialFindings: [],
  });

  // Create LLM model
  const model = createChatModel(config);

  // Get reviewable files
  const reviewableFiles = getReviewableFiles(fileContents, effectiveLanguage);
  if (reviewableFiles.size === 0) {
    throw new Error(`No ${effectiveLanguage} files found for review. Please load a codebase first.`);
  }

  // Build code context
  const codeContext = buildCodeContext(reviewableFiles);
  
  // Count lines
  let totalLines = 0;
  for (const content of reviewableFiles.values()) {
    totalLines += content.split('\n').length;
  }

  const allFindings: ReviewFinding[] = [];
  const existingIds = new Set<string>();

  // Pipeline stages
  const stages: { category: ReviewCategory; status: ReviewPipelineStatus; percent: number }[] = [
    { category: 'bug', status: 'bug-detection', percent: 20 },
    { category: 'security', status: 'security-audit', percent: 40 },
    { category: 'performance', status: 'performance-review', percent: 60 },
    { category: 'style', status: 'style-review', percent: 80 },
  ];

  // Run each review agent sequentially
  for (const stage of stages) {
    onProgress?.({
      status: stage.status,
      currentAgent: stage.category,
      percent: stage.percent,
      message: `Running ${stage.category} review...`,
      partialFindings: [...allFindings],
    });

    const findings = await runReviewAgent(
      model,
      stage.category,
      codeContext,
      effectiveLanguage,
      existingIds,
    );

    allFindings.push(...findings);
  }

  // Aggregation stage
  onProgress?.({
    status: 'aggregating',
    currentAgent: 'aggregating',
    percent: 90,
    message: 'Generating final report...',
    partialFindings: [...allFindings],
  });

  const { qualityScore, overallSummary, recommendations } = await generateAggregatedReport(
    model,
    allFindings,
    projectName,
    effectiveLanguage,
    reviewableFiles.size,
    totalLines,
  );

  const categorySummaries = buildCategorySummaries(allFindings);

  const report: CodeReviewReport = {
    id: `review-${Date.now()}`,
    timestamp: Date.now(),
    projectName,
    language: effectiveLanguage,
    qualityScore,
    findings: allFindings,
    categorySummaries,
    overallSummary,
    recommendations,
    filesAnalyzed: reviewableFiles.size,
    linesAnalyzed: totalLines,
  };

  onProgress?.({
    status: 'completed',
    currentAgent: '',
    percent: 100,
    message: 'Code review completed!',
    partialFindings: allFindings,
  });

  return report;
}
