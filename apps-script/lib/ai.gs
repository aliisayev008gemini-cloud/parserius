// ───────────────────────────── AI: screening and cover letters ─────────────────────────────

/** The screening instructions, built from the person's preferences. */
function buildClassifyPrompt_(s) {
  const roles = selectedRoles_(s);
  const roleNames = roles.families.map(f => f.label).concat(roles.free);
  const country = String(s.candidate_country || '').trim() || 'their country';
  const tz = String(s.candidate_timezone || '').trim();
  const years = String(s.candidate_years || '').trim();
  const summary = String(s.candidate_summary || '').trim() || 'professional';
  const langs = listSetting_(s.work_languages);
  const langList = langs.length ? langs : ['English'];
  const industries = listSetting_(s.excluded_industries).map(x => x.toLowerCase());
  const regions = listSetting_(s.regions_include_me).filter(r => !/^(worldwide|anywhere|global)$/i.test(r));

  const eligibleWays = ['- worldwide / anywhere / "work from anywhere", with no country restriction elsewhere in the text; or'];
  if (regions.length) {
    eligibleWays.push(`- ${regions.join(' or ')} explicitly, with no requirement for a work authorization or residency that someone living in ${country} would not have, and no other specific country required; or`);
  }
  eligibleWays.push(`- a list of allowed countries that includes ${country}; or`);
  if (tz) eligibleWays.push(`- only a timezone requirement that ${tz} satisfies, with no country restriction.`);

  const reloc = listSetting_(s.relocation_countries);
  const relocKeys = reloc.length ? `
  "relocation_country": ${['""'].concat(reloc.map(c => JSON.stringify(c))).join(' | ')},
  "visa": "offered" | "refused" | "not_mentioned",
  "visa_evidence": string,` : '';
  const relocRules = reloc.length ? `

The candidate also wants to MOVE to ${reloc.join(' or ')} for a job there (on-site, hybrid or remote within that country all count). "eligible" above is only about working remotely from ${country}; the relocation case is judged with these keys instead:
relocation_country: the country from this list if the job is based there (an office, hybrid or on-site job there, or a remote job only open to people living there): ${reloc.join(', ')}. Otherwise "".
visa: only for a job with a relocation_country, else "not_mentioned".
- "offered": the posting says the company sponsors work visas or work permits, offers relocation support or a relocation package, or explicitly welcomes candidates who need to relocate from abroad.
- "refused": the posting requires an existing right to work, work permit, residency or EU/EEA citizenship in that country, or says it cannot sponsor visas.
- "not_mentioned": anything else.
visa_evidence: the exact quote from the posting for "offered" or "refused", else "".` : '';

  return `You screen job postings for one candidate: a ${summary}${years ? ` with ${years}+ years of experience` : ''}, living in ${country}, working in ${langList.join(' and ')}.
Return ONLY a JSON object with exactly these keys:
{
  "role_match": boolean,
  "seniority": "junior" | "middle" | "senior" | "lead" | "unclear",
  "years_required": number or null,
  "eligible": "yes" | "no",
  "positive_evidence": string,${relocKeys}
  "excluded_industry": ${['""'].concat(industries.map(i => JSON.stringify(i))).join(' | ')},
  "required_other_language": string,
  "employer_country": string,
  "salary": {"min": number or null, "max": number or null, "currency": string, "period": "year" | "month" | "day" | "hour"} or null,
  "reason": string
}

RULES
role_match: true only if the job is mainly one of: ${roleNames.join(', ') || '(no roles given)'}.

seniority:
- "middle": mid-level; or asks for about 2–5 years; or the title has no level and the requirements fit 2–5 years; "Engineer II" counts as middle.
- "senior": title says Senior/Sr/Staff/Principal, or asks for 5+ years.
- "lead": lead, head, manager, director.
- "junior": junior, entry level, intern, graduate, 0–1 years.

eligible — STRICT, default "no". Answer "yes" ONLY if the posting (or the location field) explicitly makes someone living in ${country} eligible:
${eligibleWays.join('\n')}
A job located in a specific place (e.g. a specific city or country) other than ${country} is "yes" only if the text clearly allows working fully remotely from anywhere or from any country (or similar wording), with no residency, work-permit, hybrid or office requirement. A fully remote job based in ${country} is "yes".
Answer "no" for everything else, including: jobs based in a region or a specific country that do not say who can apply; "remote" with no location information; a right-to-work requirement someone living in ${country} may not have; hybrid or office; regions that do not include ${country}.

positive_evidence: if "yes", the exact quote from the posting or location field that proves it. If "no", an empty string.
excluded_industry: ${industries.length ? `the matching value if the company works in one of these industries: ${industries.join(', ')} (e.g. betting or casino counts as gambling), otherwise "".` : 'always "".'}
required_other_language: a language other than ${langList.join(' or ')} that is REQUIRED (not "nice to have"), else "".
employer_country: the country where the hiring company is based (its headquarters, or the legal employer entity if the posting names one), in English, e.g. "Spain". "" if unclear.
salary: only if the posting states pay for this job (gross amounts as written, currency as an ISO code like "EUR"); otherwise null.
reason: one short sentence explaining the verdict.${relocRules}`;
}

function classify_(job, s, key, ctx) {
  const user = `Source: ${job.source}\nTitle: ${job.title}\nCompany: ${job.company}\nLocation field: ${job.location || '(none)'}\n\nDescription:\n${String(job.description || '(no description)').slice(0, 12000)}`;
  const res = callLLM_(ctx, key, s.filter_model, buildClassifyPrompt_(s), user, { json: true, maxTokens: 2000, temperature: 0 });
  recordCost_(ctx, 'classify', s.filter_model, res);
  const r = parseJson_(res.text);
  const rawEligible = r.eligible != null ? r.eligible : r.azerbaijan_eligible; // older prompt used azerbaijan_eligible
  const out = {
    role_match: r.role_match === true || r.role_match === 'true',
    seniority: String(r.seniority || 'unclear').toLowerCase().trim(),
    eligible: String(rawEligible || 'no').toLowerCase().trim() === 'yes' ? 'yes' : 'no',
    positive_evidence: String(r.positive_evidence || '').trim(),
    excluded_industry: String(r.excluded_industry || '').trim(),
    required_other_language: String(r.required_other_language || '').trim(),
    reason: String(r.reason || '').trim(),
    employer_country: String(r.employer_country || '').trim().slice(0, 60),
    salary: normalizeSalary_(r.salary),
    relocation_country: '',
    visa: 'not_mentioned',
    visa_evidence: String(r.visa_evidence || '').trim(),
  };
  // relocation: only a country the person listed counts; "offered"/"refused" need a quote
  const rc = String(r.relocation_country || '').trim().toLowerCase();
  out.relocation_country = listSetting_(s.relocation_countries).find(c => c.toLowerCase() === rc) || '';
  const visa = String(r.visa || '').toLowerCase().trim();
  if (out.relocation_country && (visa === 'offered' || visa === 'refused') && out.visa_evidence) out.visa = visa;
  if (out.visa === 'not_mentioned') out.visa_evidence = '';
  // No quote = no proof = not eligible.
  if (out.eligible === 'yes' && !out.positive_evidence) {
    out.eligible = 'no';
    out.reason = 'No explicit eligibility quote. ' + out.reason;
  }
  const langs = listSetting_(s.work_languages).map(x => x.toLowerCase());
  const lang = out.required_other_language.toLowerCase();
  if (/^(none|no|n\/a)$/.test(lang) || langs.indexOf(lang) !== -1) out.required_other_language = '';
  const industries = listSetting_(s.excluded_industries).map(x => x.toLowerCase());
  if (industries.indexOf(out.excluded_industry.toLowerCase()) === -1) out.excluded_industry = '';
  return out;
}

/** "yes"/"no" settings: anything but an explicit no counts as yes. */
function yesSetting_(v) {
  return !/^(no|n|false|0)$/i.test(String(v == null ? '' : v).trim());
}

/**
 * MATCH = eligible (remotely from where the person lives, or by relocating), the right role,
 * an allowed level, and nothing blocking.
 * eligible: "yes" (remote), "relocate" (a job in a relocation country whose visa side is acceptable) or "no".
 */
function decideMatch_(v, s) {
  const allowed = listSetting_(s.allowed_levels).map(x => x.toLowerCase());
  const remoteOk = v.eligible === 'yes';
  let relocOk = false, visaBlocker = '';
  if (v.relocation_country) {
    const needsVisa = yesSetting_(s.needs_visa_sponsorship);
    if (!needsVisa || v.visa === 'offered') relocOk = true;
    else if (v.visa === 'not_mentioned') relocOk = yesSetting_(s.visa_not_mentioned_ok);
    else visaBlocker = 'no visa sponsorship';
  }
  const eligible = remoteOk ? 'yes' : relocOk ? 'relocate' : 'no';
  const minSalary = Number(s.min_salary) || 0;
  const yearly = yearlyEur_(v.salary);
  const salaryBlocker = minSalary && yearly !== null && yearly < minSalary ? `salary below ${minSalary} EUR/year` : '';
  const blockers = [v.excluded_industry, v.required_other_language ? 'requires ' + v.required_other_language : '',
    remoteOk ? '' : visaBlocker, salaryBlocker].filter(Boolean).join(', ');
  let evidence = remoteOk ? String(v.positive_evidence || '') : '';
  if (!remoteOk && v.relocation_country) {
    const quote = v.visa_evidence ? `: "${v.visa_evidence}"` : '';
    evidence = `${v.relocation_country} · visa ${v.visa === 'not_mentioned' ? 'not mentioned' : v.visa}${quote}`;
  }
  const isMatch = eligible !== 'no' && !!v.role_match && allowed.indexOf(String(v.seniority).toLowerCase()) !== -1 && !blockers;
  return { isMatch, blockers, eligible, evidence };
}

function writeLetter_(job, profile, s, key, ctx) {
  const words = Number(s.letter_max_words) || 170;
  const reloc = listSetting_(s.relocation_countries);
  const relocating = reloc.length && job.location && re_(effectiveRules_(s).location_relocate).test(String(job.location));
  const placeRule = relocating
    ? `- The candidate is relocating to ${reloc.join(' / ')} for this job: say so once, in one short sentence near the end. Do not mention visa, timezone or salary.`
    : '- Do not mention timezone, location, country, visa, relocation or salary.';
  const lang = String(s.letter_language || 'auto').trim();
  const langRule = /^(auto|)$/i.test(lang)
    ? '- Write in the language the job posting is written in (e.g. Spanish for a posting in Spanish, English for one in English).'
    : `- Write in ${lang}.`;
  const system = `You write short cover letters for job applications.
Rules:
${langRule}
- At most ${words} words. Plain text, no headings, no bullet points, no placeholders like [Name].
- Greet the ${job.company ? job.company + ' team' : 'team'} (in English: "Hello ${job.company ? job.company + ' team' : 'there'},"; in Spanish: "Hola, equipo de ${job.company || '…'}:"), unless the posting names a hiring manager.
- The first sentence must connect the candidate's real experience to this job's main need. No generic opening.
- Use ONLY facts from the candidate profile. Never invent tools, numbers, employers, years or achievements. If the job needs something the candidate lacks, do not claim it.
- Pick the 2–3 experiences most relevant to this job and name concrete tools or results from the profile.
${placeRule}
- Avoid clichés. Never use: "I am writing to", "excited", "thrilled", "passionate", "dynamic", "fast-paced", "leverage", "synergy", "hit the ground running", "team player", "proven track record", "great fit", "perfect fit", "I believe I would", "dream job", "cutting-edge", "esteemed".
- Tone: direct, confident, specific, like an engineer writing to engineers.
- End with one short sentence offering a call, then a blank line, then "Best regards," (in Spanish: "Un saludo,"), a line break, and:
${s.signature || 'Your Name'}
${s.letter_extra_points ? '- Also: ' + s.letter_extra_points : ''}
Return only the letter.`;
  const user = `CANDIDATE PROFILE:\n${profile}\n\nJOB:\nTitle: ${job.title}\nCompany: ${job.company}\nLocation: ${job.location}\n\nDescription:\n${String(job.description || '').slice(0, 12000)}`;
  const res = callLLM_(ctx, key, s.letter_model, system, user, { maxTokens: 1500, temperature: 0.6 });
  recordCost_(ctx, 'letter', s.letter_model, res);
  return res.text;
}

function callLLM_(ctx, key, model, system, user, opts) {
  opts = opts || {};
  const payload = {
    model: model,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature: opts.temperature == null ? 0.3 : opts.temperature,
    max_tokens: opts.maxTokens || 1000,
    usage: { include: true }, // OpenRouter then returns the cost of the call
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
    const usage = data.usage || {};
    return {
      text: String(content).trim(),
      cost: typeof usage.cost === 'number' ? usage.cost : estimateCost_(ctx, model, usage),
      promptTokens: Number(usage.prompt_tokens) || 0,
      completionTokens: Number(usage.completion_tokens) || 0,
    };
  }
  throw new Error('OpenRouter: too many retries');
}

// ───────────────────────────── cost & budget ─────────────────────────────

function today_(ctx) {
  return Utilities.formatDate(new Date(), ctx.ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
}

/** Cost from token counts × the model's price (USD per token), when OpenRouter didn't return a cost. */
function estimateCost_(ctx, model, usage) {
  const day = today_(ctx);
  let cache = null;
  try { cache = JSON.parse(ctx.props.getProperty('MODEL_PRICES') || 'null'); } catch (e) { cache = null; }
  if (!cache || cache.date !== day) cache = { date: day, prices: {} };
  // Only the models actually used are cached: a property value holds at most 9 KB, the full list is far bigger.
  if (!Object.prototype.hasOwnProperty.call(cache.prices, model)) {
    try {
      const m = (getJson_('https://openrouter.ai/api/v1/models').data || []).find(x => x && x.id === model && x.pricing);
      cache.prices[model] = m ? { prompt: Number(m.pricing.prompt) || 0, completion: Number(m.pricing.completion) || 0 } : null;
      ctx.props.setProperty('MODEL_PRICES', JSON.stringify(cache));
    } catch (e) {
      log_(ctx, 'cost', 'Could not load model prices: ' + String(e.message || e).slice(0, 200));
      return 0;
    }
    if (!cache.prices[model]) log_(ctx, 'cost', `No price for ${model}`);
  }
  const p = cache.prices[model];
  if (!p) return 0;
  return (Number(usage && usage.prompt_tokens) || 0) * p.prompt + (Number(usage && usage.completion_tokens) || 0) * p.completion;
}

/** One row per AI call in the Cost tab. purpose: classify | letter | test */
function recordCost_(ctx, purpose, model, res) {
  try {
    const sh = getOrCreate_(ctx.ss, TABS.COST);
    if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, COST_HEADER.length).setValues([COST_HEADER]);
    const now = new Date();
    const tz = ctx.ss.getSpreadsheetTimeZone();
    sh.appendRow([Utilities.formatDate(now, tz, 'yyyy-MM-dd'), Utilities.formatDate(now, tz, 'HH:mm'), model, purpose,
      res.promptTokens || 0, res.completionTokens || 0, res.cost || 0]);
    if (sh.getLastRow() > 6001) sh.deleteRows(2, sh.getLastRow() - 5001);
  } catch (e) { /* cost logging must never break a run */ }
}

/** USD spent on AI today (spreadsheet timezone). */
function todaysCost_(ctx) {
  const sh = ctx.ss.getSheetByName(TABS.COST);
  if (!sh || sh.getLastRow() < 2) return 0;
  const tz = ctx.ss.getSpreadsheetTimeZone();
  const day = today_(ctx);
  let sum = 0;
  sh.getRange(2, 1, sh.getLastRow() - 1, COST_HEADER.length).getValues().forEach(r => {
    const d = r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'yyyy-MM-dd') : String(r[0]).slice(0, 10);
    if (d === day) sum += Number(r[6]) || 0;
  });
  return Math.round(sum * 1e6) / 1e6;
}

/** The daily AI budget in USD; anything invalid or ≤ 0 means the default 0.50. */
function dailyBudget_(s) {
  const b = parseFloat(s.daily_ai_budget_usd);
  return isNaN(b) || b <= 0 ? 0.5 : b;
}

// ───────────── salary ─────────────

/** The model's salary object → {min, max, currency, period} with numbers, or null. */
function normalizeSalary_(x) {
  if (!x || typeof x !== 'object') return null;
  const num = v => { const n = Number(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return v === null || v === '' || !isFinite(n) || n <= 0 ? null : n; };
  const min = num(x.min), max = num(x.max);
  if (min === null && max === null) return null;
  const cur = String(x.currency || '').trim().toUpperCase().replace('€', 'EUR').replace('$', 'USD').replace('£', 'GBP');
  const period = ['year', 'month', 'day', 'hour'].indexOf(String(x.period || '').toLowerCase()) !== -1 ? String(x.period).toLowerCase() : 'year';
  return { min, max, currency: cur, period };
}

/** "45000–55000 EUR/year". */
function salaryText_(sal) {
  if (!sal) return '';
  const range = sal.min !== null && sal.max !== null && sal.min !== sal.max ? `${sal.min}–${sal.max}` : String(sal.max !== null ? sal.max : sal.min);
  return `${range} ${sal.currency || ''}/${sal.period}`.replace(' /', ' /').trim();
}

/** The best stated pay per year in EUR, or null when unknown or not in EUR. */
function yearlyEur_(sal) {
  if (!sal || sal.currency !== 'EUR') return null;
  const top = sal.max !== null ? sal.max : sal.min;
  const per = { year: 1, month: 12, day: 220, hour: 1760 }[sal.period] || 1;
  return top * per;
}

// ───────────── fit assessment (matches only) ─────────────

/** How well the CV fits a matched job: {score 0–100, notes}. Uses the cheap model with the full CV. */
function assessFit_(job, profile, s, key, ctx) {
  const system = `You compare one candidate's CV with one job posting and help the candidate apply well.
Return ONLY a JSON object:
{"fit_score": integer 0-100, "strengths": [up to 3 short strings], "gaps": [up to 3 short strings], "cv_tips": [up to 3 short strings]}
fit_score: 85-100 = meets nearly all must-haves with directly relevant experience; 65-84 = meets most must-haves; 40-64 = partial; below 40 = major must-haves missing.
strengths: requirements of this job the CV clearly shows. gaps: must-haves the CV does not show.
cv_tips: concrete changes to the CV for this application (what to move up, which true experience to name with the posting's words). Never suggest claiming anything the CV does not say.
Judge only from what the CV says; never assume skills that are not written.`;
  const user = `CV:
${String(profile || '').slice(0, 20000)}

JOB:
Title: ${job.title}
Company: ${job.company}
Location: ${job.location}

Description:
${String(job.description || '').slice(0, 12000)}`;
  const res = callLLM_(ctx, key, s.filter_model, system, user, { json: true, maxTokens: 1200, temperature: 0 });
  recordCost_(ctx, 'fit', s.filter_model, res);
  const r = parseJson_(res.text);
  const score = Math.max(0, Math.min(100, Math.round(Number(r.fit_score) || 0)));
  const list = v => (Array.isArray(v) ? v : []).map(x => String(x).trim()).filter(Boolean).slice(0, 3);
  const notes = [['Strengths', list(r.strengths)], ['Gaps', list(r.gaps)], ['CV tips', list(r.cv_tips)]]
    .filter(([, l]) => l.length).map(([h, l]) => h + ': ' + l.join('; ')).join('\n');
  return { score, notes };
}
