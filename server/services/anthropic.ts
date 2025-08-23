import Anthropic from '@anthropic-ai/sdk';
import type { Submission } from '@shared/schema';

const DEFAULT_MODEL_STR = "claude-sonnet-4-20250514";

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

export class AnthropicService {
  async generateDraft(transcripts: Submission[], customPrompt?: string): Promise<string> {
    if (!transcripts.length) {
      throw new Error('No transcripts provided for draft generation');
    }

    // Check if API key is available
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error('Anthropic API key not configured');
    }

    const defaultPrompt = `Create a compelling chapter for a community history book using these interview transcripts. Focus on common themes, interesting anecdotes, and the human stories that emerge. Structure it as a narrative chapter with proper flow and transitions.`;

    const prompt = customPrompt || defaultPrompt;

    // Prepare transcripts for the AI
    const transcriptData = transcripts.map((t, index) => `
**Interview ${index + 1}: ${t.title}**
Contributor: ${t.contributor_name}
${t.location ? `Location: ${t.location}` : ''}
${t.time_period ? `Time Period: ${t.time_period}` : ''}

Transcript:
${t.transcript}

---
`).join('\n');

    const fullPrompt = `${prompt}

Here are the interview transcripts to work with:

${transcriptData}

Please create a well-structured chapter that weaves together the stories and themes from these interviews. Focus on:
- Finding common themes and connections between the interviews
- Highlighting compelling personal stories and anecdotes  
- Creating smooth narrative flow with proper transitions
- Maintaining the authentic voice and character of the contributors
- Organizing the content into coherent sections with good pacing

Return only the chapter content, formatted as readable prose.`;

    try {
      const message = await anthropic.messages.create({
        max_tokens: 4000,
        messages: [{ role: 'user', content: fullPrompt }],
        model: DEFAULT_MODEL_STR,
      });

      const content = message.content[0];
      if (content.type === 'text') {
        return content.text;
      } else {
        throw new Error('Unexpected response format from Anthropic');
      }
    } catch (error) {
      console.error('Anthropic API error:', error);
      throw new Error(`Failed to generate draft: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async improveExistingDraft(currentContent: string, improvementInstructions: string): Promise<string> {
    const prompt = `Please improve the following chapter content based on these instructions: ${improvementInstructions}

Current chapter content:
${currentContent}

Please return the improved version, maintaining the overall structure but incorporating the requested changes. Return only the improved chapter content.`;

    try {
      const message = await anthropic.messages.create({
        max_tokens: 4000,
        messages: [{ role: 'user', content: prompt }],
        model: DEFAULT_MODEL_STR,
      });

      const content = message.content[0];
      if (content.type === 'text') {
        return content.text;
      } else {
        throw new Error('Unexpected response format from Anthropic');
      }
    } catch (error) {
      console.error('Anthropic API error:', error);
      throw new Error(`Failed to improve draft: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
}

export const anthropicService = new AnthropicService();