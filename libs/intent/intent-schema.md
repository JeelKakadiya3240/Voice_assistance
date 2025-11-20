# Intent Schema

Complete list of intents, entities, and domains for Jeel's personal voice assistant.

## Domains

- `personal` - Personal information about Jeel
- `skills` - Technical skills and expertise
- `smalltalk` - Casual conversation, greetings
- `other` - Unclear or out-of-scope requests

---

## Personal Domain

### personal.about
**Description**: General information about Jeel

**Entities**: None

**Examples**:
- "Tell me about Jeel"
- "Who is Jeel?"
- "Tell me about yourself"
- "Give me your introduction"

---

### personal.contact
**Description**: Contact information

**Entities**: None

**Examples**:
- "What's Jeel's phone number?"
- "How can I contact Jeel?"
- "What's your email?"
- "How do I reach you?"

---

### personal.location
**Description**: Location and residence information

**Entities**: None

**Examples**:
- "Where does Jeel live?"
- "Where are you located?"
- "What city do you live in?"
- "Where is Jeel based?"

---

### personal.education
**Description**: Educational background

**Entities**: None

**Examples**:
- "What's Jeel's education?"
- "What did you study?"
- "Tell me about your degree"
- "Where did Jeel go to school?"

---

## Skills Domain

### skills.technical
**Description**: Overall technical skills and expertise

**Entities**: None

**Examples**:
- "What are Jeel's skills?"
- "What technologies does Jeel know?"
- "Tell me about your technical skills"
- "What can Jeel do?"

---

### skills.frontend
**Description**: Frontend development skills

**Entities**: None

**Examples**:
- "What frontend technologies does Jeel know?"
- "Does Jeel know React?"
- "Tell me about frontend skills"
- "What UI frameworks do you use?"

---

### skills.backend
**Description**: Backend development skills

**Entities**: None

**Examples**:
- "What backend technologies does Jeel know?"
- "Does Jeel know Node.js?"
- "Tell me about backend skills"
- "What server technologies do you use?"

---

### skills.cloud
**Description**: Cloud and DevOps skills

**Entities**: None

**Examples**:
- "Does Jeel know AWS?"
- "What cloud platforms do you know?"
- "Tell me about cloud experience"
- "Do you know Docker?"

---

### skills.database
**Description**: Database skills

**Entities**: None

**Examples**:
- "What databases does Jeel know?"
- "Do you know PostgreSQL?"
- "Tell me about database skills"

---

## Smalltalk Domain

### smalltalk
**Description**: Casual conversation, greetings, thanks

**Entities**: None

**Examples**:
- "Hello"
- "How are you?"
- "Thank you"
- "Goodbye"
- "Nice to meet you"

---

## Other Domain

### unclear
**Description**: Ambiguous or unclear intent

**Entities**: None

**Examples**:
- "Um... something with... uh"
- "I need help with... you know"
- "Can you... never mind"

---

## Confidence Thresholds

- **>= 0.75**: High confidence - route to sub-agent
- **0.40 - 0.74**: Medium confidence - ask for clarification
- **< 0.40**: Low confidence - fallback response

---

## Example Classification Results

### Example 1
**Input**: "Tell me about Jeel"

**Output**:
```json
{
  "domain": "personal",
  "intent": "personal.about",
  "entities": {},
  "confidence": 0.95
}
```

### Example 2
**Input**: "What are Jeel's skills?"

**Output**:
```json
{
  "domain": "skills",
  "intent": "skills.technical",
  "entities": {},
  "confidence": 0.92
}
```

### Example 3
**Input**: "Where does Jeel live?"

**Output**:
```json
{
  "domain": "personal",
  "intent": "personal.location",
  "entities": {},
  "confidence": 0.96
}
```

### Example 4
**Input**: "Does Jeel know React?"

**Output**:
```json
{
  "domain": "skills",
  "intent": "skills.frontend",
  "entities": {},
  "confidence": 0.88
}
```

### Example 5
**Input**: "Um... I think... maybe?"

**Output**:
```json
{
  "domain": "other",
  "intent": "unclear",
  "entities": {},
  "confidence": 0.25
}
```
