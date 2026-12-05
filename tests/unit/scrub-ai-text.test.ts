import { describe, expect, it } from 'vitest';
import { scrubAIText } from '../../lib/postprocess';

// scrubAIText runs on every non-Rudra, non-academic result. It used to rewrite
// first/second person by regex (I -> "the writer", you -> "readers", ...),
// which broke grammar ("The writer'm", "readers're") and erased the author's
// person. These tests pin that person and contractions survive.
describe('scrubAIText keeps the author\'s person', () => {
  it('leaves first and second person intact and grammatical', () => {
    expect(scrubAIText("I hope you're well.")).toBe("I hope you're well.");
  });

  it('does not substitute pronouns in an email', () => {
    const email =
      "I hope this email finds you well. I'm writing about our project, and we need my notes. Let me know when you're free, and I think we can talk to us all.";
    const out = scrubAIText(email);
    expect(out).toBe(email);
    expect(out).not.toMatch(/the writer|readers|\bpeople\b|arguably/i);
  });

  it('still scrubs AI clichés around first-person text', () => {
    expect(scrubAIText('The plan is good. Furthermore, I think we should leverage our data.'))
      .toBe('The plan is good. Also, I think we should use our data.');
  });
});
