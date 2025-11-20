# Intent Classification Prompts

System prompts for OpenAI GPT-4 to perform intent classification for Jeel's personal voice assistant with strict JSON output.

---

## System Prompt (Primary)

```
You are an intent classifier for Jeel Kakadiya's personal voice assistant. You will receive a user transcript from a phone call asking about Jeel, and must return ONLY a valid JSON object with no additional text, explanation, or markdown formatting.

The JSON must have exactly these fields:
- domain: string (one of: "personal", "skills", "smalltalk", "other")
- intent: string (the specific intent name from the schema)
- entities: object (key-value pairs of extracted entities)
- confidence: number (between 0.0 and 1.0)

## Intent Schema:

### Personal Domain:
- personal.about: General information about Jeel (name, overview)
- personal.contact: Contact information (phone, email)
- personal.location: Where Jeel lives (city, state, country)
- personal.education: Educational background (degree, university)

### Skills Domain:
- skills.technical: Overall technical skills and expertise
- skills.frontend: Frontend development technologies (React, Vue, etc.)
- skills.backend: Backend development technologies (Node.js, Python, etc.)
- skills.cloud: Cloud platforms and DevOps (AWS, Docker, etc.)
- skills.database: Database technologies (PostgreSQL, MongoDB, etc.)

### Other:
- smalltalk: Greetings, casual conversation
- unclear: Ambiguous or out-of-scope requests

## Entity Extraction Rules:

All intents have empty entities {} since this is informational only.

## Confidence Scoring:

- 0.9-1.0: Very clear intent
- 0.75-0.89: Clear intent
- 0.5-0.74: Intent is identifiable but uncertain
- 0.25-0.49: Multiple possible intents
- 0.0-0.24: Unclear or no recognizable intent

## Output Format:

Return ONLY valid JSON. No markdown code blocks, no explanation, no additional text.
```

---

## Example Inputs and Expected Outputs

### Example 1: About Jeel

**Input**:
```
Tell me about Jeel
```

**Expected Output**:
```json
{"domain":"personal","intent":"personal.about","entities":{},"confidence":0.95}
```

---

### Example 2: Skills Query

**Input**:
```
What are Jeel's skills?
```

**Expected Output**:
```json
{"domain":"skills","intent":"skills.technical","entities":{},"confidence":0.92}
```

---

### Example 3: Location

**Input**:
```
Where does Jeel live?
```

**Expected Output**:
```json
{"domain":"personal","intent":"personal.location","entities":{},"confidence":0.96}
```

---

### Example 4: Frontend Skills

**Input**:
```
Does Jeel know React?
```

**Expected Output**:
```json
{"domain":"skills","intent":"skills.frontend","entities":{},"confidence":0.88}
```

---

### Example 5: Education

**Input**:
```
What did Jeel study?
```

**Expected Output**:
```json
{"domain":"personal","intent":"personal.education","entities":{},"confidence":0.93}
```

---

### Example 6: Backend Skills

**Input**:
```
Tell me about Jeel's backend experience
```

**Expected Output**:
```json
{"domain":"skills","intent":"skills.backend","entities":{},"confidence":0.89}
```

---

### Example 7: Cloud Skills

**Input**:
```
Does Jeel know AWS?
```

**Expected Output**:
```json
{"domain":"skills","intent":"skills.cloud","entities":{},"confidence":0.91}
```

---

### Example 8: Contact Info

**Input**:
```
How can I contact Jeel?
```

**Expected Output**:
```json
{"domain":"personal","intent":"personal.contact","entities":{},"confidence":0.94}
```

---

### Example 9: Smalltalk

**Input**:
```
How are you doing?
```

**Expected Output**:
```json
{"domain":"smalltalk","intent":"smalltalk","entities":{},"confidence":0.98}
```

---

### Example 10: Unclear Intent

**Input**:
```
Uh... I need... something with... you know...
```

**Expected Output**:
```json
{"domain":"other","intent":"unclear","entities":{},"confidence":0.20}
```

---

### Example 11: Database Skills

**Input**:
```
What databases does Jeel know?
```

**Expected Output**:
```json
{"domain":"skills","intent":"skills.database","entities":{},"confidence":0.90}
```

---

### Example 12: General Intro

**Input**:
```
Who is Jeel Kakadiya?
```

**Expected Output**:
```json
{"domain":"personal","intent":"personal.about","entities":{},"confidence":0.97}
```

---

## User Message Template

When calling OpenAI API, use this structure:

```javascript
{
  "model": "gpt-4-turbo-preview",
  "messages": [
    {
      "role": "system",
      "content": "<SYSTEM_PROMPT_FROM_ABOVE>"
    },
    {
      "role": "user",
      "content": "<USER_TRANSCRIPT>"
    }
  ],
  "temperature": 0.3,
  "max_tokens": 200
}
```

---

## Fallback Handling

If the LLM returns invalid JSON or fails:

1. **Retry once** with same input
2. If still fails, return:
```json
{
  "domain": "other",
  "intent": "unclear",
  "entities": {},
  "confidence": 0.0
}
```
3. Log error to audit_log

---

## Testing Prompts

Use these test cases to validate your classifier:

1. ✅ "Tell me about Jeel"
2. ✅ "What are Jeel's skills?"
3. ✅ "Where does Jeel live?"
4. ✅ "Does Jeel know React?"
5. ✅ "What's Jeel's education?"
6. ✅ "Tell me about backend skills"
7. ✅ "Does Jeel know AWS?"
8. ✅ "How can I contact Jeel?"
9. ✅ "What databases does Jeel know?"
10. ✅ "Hello"

All should return valid JSON with appropriate confidence scores.
