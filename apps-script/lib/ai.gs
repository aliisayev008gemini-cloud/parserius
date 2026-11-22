// ───────────────────────────── AI: screening and cover letters ─────────────────────────────

const CLASSIFY_SYSTEM = `You screen job postings for one candidate: a DevOps/MLOps engineer with 2.5+ years of experience, living in Azerbaijan, working in English and Russian.
Return ONLY a JSON object with exactly these keys:
{
  "role_match": boolean,
  "seniority": "junior" | "middle" | "senior" | "lead" | "unclear",
  "years_required": number or null,
  "azerbaijan_eligible": "yes" | "no",
  "positive_evidence": string,
  "excluded_industry": "" | "gambling" | "defense",
  "required_other_language": string,
  "reason": string
}

RULES
role_match: true only if the job is mainly DevOps, Platform Engineering, SRE, or MLOps / ML infrastructure. False for software development, data science, data engineering, IT support, QA, security analyst, or sales roles.

seniority:
- "middle": mid-level; or asks for about 2–5 years; or the title has no level and the requirements fit 2–5 years; "Engineer II" counts as middle.
- "senior": title says Senior/Sr/Staff/Principal, or asks for 5+ years.
- "lead": lead, head, manager, director.
- "junior": junior, entry level, intern, graduate, 0–1 years.

azerbaijan_eligible — STRICT, default "no". Answer "yes" ONLY if the posting (or the location field) explicitly makes someone living in Azerbaijan eligible:
- worldwide / anywhere / "work from anywhere", with no country restriction elsewhere in the text; or
- EMEA explicitly, with no requirement for EU/UK work authorization, EU residency, or a specific country; or
- a list of allowed countries that includes Azerbaijan; or
- only a timezone requirement that UTC+4 satisfies, with no country restriction.
A job located in a specific country (e.g. Cyprus, Serbia) is "yes" only if the text clearly allows working fully remotely from anywhere or from any country (or similar wording), with no residency, work-permit, hybrid or office requirement.
Answer "no" for everything else, including: jobs based in Europe/EU or a specific country that do not say who can apply; "remote" with no location information; EU/UK right to work; hybrid or office; US/Americas/APAC only.

positive_evidence: if "yes", the exact quote from the posting or location field that proves it. If "no", an empty string.
excluded_industry: "gambling" for gambling/betting/casino/iGaming/sportsbook companies, "defense" for defense/military/weapons companies, otherwise "".
required_other_language: a language other than English or Russian that is REQUIRED (not "nice to have"), else "".
reason: one short sentence explaining the verdict.`;

function classify_(job, s, key, ctx) {
  const user = `Source: ${job.source}\nTitle: ${job.title}\nCompany: ${job.company}\nLocation field: ${job.location || '(none)'}\n\nDescription:\n${String(job.description || '(no description)').slice(0, 12000)}`;
  const text = callLLM_(ctx, key, s.filter_model, CLASSIFY_SYSTEM, user, { json: true, maxTokens: 2000, temperature: 0 });
  const r = parseJson_(text);
  const out = {
    role_match: r.role_match === true || r.role_match === 'true',
    seniority: String(r.seniority || 'unclear').toLowerCase().trim(),
    azerbaijan_eligible: String(r.azerbaijan_eligible || 'no').toLowerCase().trim() === 'yes' ? 'yes' : 'no',
    positive_evidence: String(r.positive_evidence || '').trim(),
    excluded_industry: String(r.excluded_industry || '').trim(),
    required_other_language: String(r.required_other_language || '').trim(),
    reason: String(r.reason || '').trim(),
  };
  // No quote = no proof = not eligible.
  if (out.azerbaijan_eligible === 'yes' && !out.positive_evidence) {
    out.azerbaijan_eligible = 'no';
    out.reason = 'No explicit eligibility quote. ' + out.reason;
  }
  if (/^(none|no|n\/a|english|russian)$/i.test(out.required_other_language)) out.required_other_language = '';
  if (/^(none|no|n\/a)$/i.test(out.excluded_industry)) out.excluded_industry = '';
  return out;
}

function writeLetter_(job, profile, s, key, ctx) {
  const words = Number(s.letter_max_words) || 170;
  const system = `You write short cover letters for job applications.
Rules:
- At most ${words} words. Plain text, no headings, no bullet points, no placeholders like [Name].
- Start with "Hello ${job.company ? job.company + ' team' : 'there'}," unless the posting names a hiring manager.
- The first sentence must connect the candidate's real experience to this job's main need. No generic opening.
- Use ONLY facts from the candidate profile. Never invent tools, numbers, employers, years or achievements. If the job needs something the candidate lacks, do not claim it.
- Pick the 2–3 experiences most relevant to this job and name concrete tools or results from the profile.
- Do not mention timezone, location, country, visa, relocation or salary.
- Avoid clichés. Never use: "I am writing to", "excited", "thrilled", "passionate", "dynamic", "fast-paced", "leverage", "synergy", "hit the ground running", "team player", "proven track record", "great fit", "perfect fit", "I believe I would", "dream job", "cutting-edge", "esteemed".
- Tone: direct, confident, specific, like an engineer writing to engineers.
- End with one short sentence offering a call, then a blank line, then:
Best regards,
${s.signature || 'Your Name'}
${s.letter_extra_points ? '- Also: ' + s.letter_extra_points : ''}
Return only the letter.`;
  const user = `CANDIDATE PROFILE:\n${profile}\n\nJOB:\nTitle: ${job.title}\nCompany: ${job.company}\nLocation: ${job.location}\n\nDescription:\n${String(job.description || '').slice(0, 12000)}`;
  return callLLM_(ctx, key, s.letter_model, system, user, { maxTokens: 1500, temperature: 0.6 });
}

function callLLM_(ctx, key, model, system, user, opts) {
  opts = opts || {};
  const payload = {
    model: model,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature: opts.temperature == null ? 0.3 : opts.temperature,
    max_tokens: opts.maxTokens || 1000,
  };
  if (opts.json) payload.response_format = { type: 'json_object' };
  const params = {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + key, 'X-Title': 'Job Parser' },
    payload: JSON.stringify(payload),
  };
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = UrlFetchApp.fetch('https://openrouter.ai/api/v1/chat/completions', params);
    const code = r.getResponseCode();
    const text = r.getContentText();
    if ((code === 429 || code >= 500) && attempt < 3) { Utilities.sleep(4000 * attempt); continue; }
    if (code !== 200) throw new Error(`OpenRouter HTTP ${code}: ${text.slice(0, 300)}`);
    const data = JSON.parse(text);
    if (data.error) throw new Error('OpenRouter: ' + (data.error.message || JSON.stringify(data.error)).slice(0, 300));
    const msg = data.choices && data.choices[0] && data.choices[0].message;
    let content = msg && msg.content;
    if (Array.isArray(content)) content = content.map(p => p.text || '').join('');
    if (!content) throw new Error(`Empty answer from ${model} (finish: ${data.choices && data.choices[0] && data.choices[0].finish_reason})`);
    return String(content).trim();
  }
  throw new Error('OpenRouter: too many retries');
}
