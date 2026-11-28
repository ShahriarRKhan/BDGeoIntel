# Ambiguity taxonomy

Read this at step 4 of the workflow. Each category gives what it is, the cues that signal it, an example, and a question pattern. Use the category that names the *root problem*; if one sentence has two root problems, write two findings.

## Contents

1. Lexical (VAG, NFR, MOD, OPN, TBD, QTY, REL, TMP)
2. Structural (SCP, REF, ACT, CPD)
3. Semantic (INC, TRM, CON, ASM)
4. Testability (TST)
5. What not to flag
6. Writing good clarifying questions

---

## 1. Lexical

### VAG: vague or subjective term
A word whose meaning depends on the reader: *fast, easy, intuitive, user-friendly, flexible, robust, efficient, appropriate, adequate, reasonable, seamless, modern, normal*.
- **Example:** "The UI shall be intuitive."
- **Ask:** "How will we know it is intuitive? For example, 90% of first-time users complete [task] without help in under [N] minutes?"

### NFR: quality attribute with no measure
Performance, scalability, availability, reliability, security, usability, accessibility, compatibility named without a number, a standard, or conditions. Also flag a number that is missing its conditions: a time limit with no percentile, load, data volume or environment.
- **Example:** "The system shall be highly available." / "Pages shall load within 2 seconds."
- **Ask:** "What availability target (for example 99.9% monthly) and what counts as downtime, and does it exclude planned maintenance?" / "2 s at which percentile, on what network, with how many concurrent users and how much data?"

### MOD: weak or optional modal
*should, may, might, could, ideally, preferably, if possible, optionally, would like*. Also *can*, which can mean capability, permission or obligation. The reader cannot tell if the behaviour is mandatory, so a tester cannot tell if its absence is a defect.
- **Example:** "Users should be able to export their data."
- **Ask:** "Is export mandatory for this release (shall), or optional (may)? If optional, what is the priority?"

### OPN: open-ended list or escape clause
*etc., and so on, such as, including but not limited to, as needed, as appropriate, where applicable, e.g.* The set of cases is unbounded, so nothing can be shown complete.
- **Example:** "Users can upload documents such as PDFs, images, etc."
- **Ask:** "Please list every supported type and maximum size. What should happen to an unsupported type?"

### TBD: placeholder
*TBD, TBC, TBA, to be determined, ???*. Always flag. Severity follows what depends on it: a TBD on a core flow is Critical.
- **Ask:** "Who owns this decision, and by when? Which requirements are blocked until it is made?"

### QTY: unquantified quantity
*some, several, many, few, most, multiple, numerous, large, small, a number of*. Also a bare number with no unit ("within 5").
- **Example:** "The system shall support many concurrent users."
- **Ask:** "How many at launch and at [12 months]? What is the peak-to-average ratio?"

### REL: comparison with no baseline
*better, faster, improved, increased, reduced, minimise, maximise, as soon as possible* with no "than", number or reference point.
- **Example:** "The new search shall be faster."
- **Ask:** "Faster than what, measured how, and by how much? (Baseline: current production, median, same dataset?)"

### TMP: unbounded time
*soon, immediately, promptly, real-time, near real-time, periodically, regularly, frequently, in a timely manner, eventually.* "Immediately" and "real-time" are especially risky: they mean different things to a UI, a batch job and a hardware controller.
- **Example:** "Users shall be notified promptly."
- **Ask:** "What is the maximum delay from [trigger] to [notification], and is it measured at the sender or the receiver?"

---

## 2. Structural

### SCP: scope, absolutes, and/or
- *and/or*: inclusive or exclusive?
- *and* mixed with *or* without brackets: "A and B or C" parses two ways.
- Absolutes (*all, always, never, every, any, none, 100%*): usually have unstated exceptions. Flag only when an exception is plausible.
- Quantifier scope: "Every user shall have a profile photo or avatar" (one each, or one for all?).
- **Ask:** "Does 'A and B or C' mean (A and B) or C, or A and (B or C)? Are there exceptions to 'always' (for example system accounts)?"

### REF: unclear reference
A sentence that starts with *It, They, This, That, These, Those, Such*, or uses *the latter, the former, the above, the same*, where more than one earlier noun could be the referent.
- **Example:** "The module sends a message to the queue. It shall be encrypted." (Message or queue?)
- **Ask:** "What does 'it' refer to?"

### ACT: missing actor
Passive voice with no agent: "The report shall be generated." Who or what generates it, and who triggers it? Often benign; flag when the actor affects behaviour (permissions, triggers, responsibility).
- **Ask:** "Which actor or system component performs this, and what triggers it?"

### CPD: compound requirement
Several requirements packed into one sentence (two or more *shall/must*, long chains joined by *and*). One test cannot pass or fail it cleanly, partial implementation cannot be tracked, and a conflict inside it is easy to miss.
- **Example:** "The system shall validate the input, log errors, notify the admin and retry three times."
- **Ask / fix:** Propose a split into atomic requirements with their own IDs.

---

## 3. Semantic (found by reading, not scanning)

### INC: incomplete
The requirement states the happy path only. Look for:
- missing **conditions** (what if the user is not logged in, the list is empty, the record is locked);
- missing **error handling** (what happens on invalid input, timeout, partial failure);
- missing **boundaries** (is the limit inclusive? what are min, max, zero, empty?);
- missing **states** (who sees it before approval, after deletion?);
- missing **roles** or **permissions**;
- a story with no stated benefit (the "so that" is absent), so priority and intent cannot be judged.
- **Ask:** "What should happen when [condition]? Is [limit] inclusive?"

### TRM: undefined term
A domain term, acronym or status used with no definition, or a word used in a sense different from its everyday meaning ("active customer", "business day", "closed", "resolved", "premium").
- **Ask:** "How is 'active customer' defined (login in the last [N] days, paid in the last [N] months)? Is there an agreed glossary entry?"

### CON: conflict or inconsistency
Two statements that cannot both be true, or that drift apart. Find them by grouping statements on the same subject and comparing: limits, defaults, timeouts, permissions, sequences, terminology (the same concept under two names, or one name used for two concepts).
- **Example:** REQ-007 "Sessions expire after 15 minutes of inactivity." vs REQ-009 "Sessions remain active for 30 minutes of inactivity."
- **Ask:** "REQ-007 and REQ-009 give different inactivity limits (15 vs 30 minutes). Which is correct, or do they apply to different roles?"
- Cite **both** requirement IDs in `req_id` (for example `"REQ-007, REQ-009"`) and quote both fragments in `excerpt`.

### ASM: implicit assumption
Something the author clearly takes for granted that is not written down: a platform, a locale or time zone, an upstream system's behaviour, data volume, user skill, network quality, an existing feature working a particular way.
- **Ask:** "This seems to assume [X]. Is that true, and should it be stated as a constraint or dependency?"

---

## 4. Testability

### TST: untestable or no acceptance criteria
A tester cannot derive a pass/fail verdict. Typical causes: no measurable criterion, no observable outcome, a story with no acceptance criteria or with criteria that restate the story, criteria that describe implementation rather than behaviour.
- **Ask:** "What would you check to accept this? Please give one example input and the expected result."
- **Rewrite pattern for stories:** Given [context], when [action], then [observable result], with at least one negative or boundary scenario.

---

## 5. What not to flag

Flagging these lowers the signal-to-noise ratio and the reader's trust.

- A term the document defines in a glossary or earlier section. Check before flagging.
- Absolutes that are bounded by context ("all fields on this form must be validated").
- Passive voice where the actor is obvious or irrelevant ("Passwords shall be stored hashed").
- "Can" where the context is clearly a capability statement and not a requirement and it does not affect scope.
- Purely stylistic issues (grammar, tone, formatting) that do not change meaning. Mention them once, grouped, as Low at most, or skip them.
- Intent that is plain from the surrounding requirements, even if one sentence is loose on its own.

If a document is mostly clear, a short log with a plain "these 30 requirements are clear" is the right output.

---

## 6. Writing good clarifying questions

- **One question, one decision.** Split "what is the limit and what happens beyond it?" into two.
- **Make it answerable by one named role** (product owner, architect, compliance). Put that role in the question or the Owner column.
- **Offer a default** when a sensible one exists ("Proposed: 5 MB; confirm?"). A yes or no gets answered in a meeting; an open question gets deferred.
- **Show the two readings.** People answer "A or B?" faster than "what do you mean?".
- **Use a concrete example** when the abstract version is hard to picture.
- **Do not lead.** Propose a default, but do not hide that another answer is acceptable.
- **Never present your proposed number as the requirement.** Put it in brackets and label it a proposal.
