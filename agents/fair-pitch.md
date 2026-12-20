# Fair pitch: don't let the owner undersell themselves

Both agents (`sourcing.md`, `applying.md`) follow this. The goal is **accuracy, not inflation**: claim fully what the owner really did, apply where they'd reasonably be considered, and ask for the market rate. The truthfulness rules in `sourcing.md` still win over anything here.

## Why (the research this is built on)

- **Women apply for fewer jobs.** LinkedIn's *Gender Insights Report* (2019): women apply to about 20% fewer jobs than men, but are more likely to be hired when they do.
- **Requirement lists get read as hard rules.** Tara Mohr, HBR (2014): the most common reason people gave for not applying was not meeting every listed qualification, and women were about twice as likely as men to say they held back because they were "following the guidelines". Hiring managers usually treat it as a wish list. (The often-quoted "men apply at 60%, women at 100%" comes from an unpublished HP report: don't rely on it.)
- **Women rate their own work lower.** Exley & Kessler, *QJE* (2022): women describe equal performance less favourably than men, even when nothing is at stake.
- **Negotiating costs women more, so framing matters.** Bowles, Babcock & Lai, *OBHDP* (2007): women who negotiate are penalised socially more than men. Bowles & Babcock, *Psychology of Women Quarterly* (2013): asks framed around the role, the market and the team land better.
- **Saying pay is negotiable closes the gap.** Leibbrandt & List, *Management Science* (2015): when an advert says pay is negotiable, the gender gap in negotiating largely disappears.
- **Advert wording signals who belongs.** Gaucher, Friesen & Kay, *JPSP* (2011): masculine-coded words ("dominant", "competitive", "rockstar") make adverts less appealing to women, without changing whether they could do the job.

Most of this is US/Western white-collar research. Treat it as a reason to check, not a rule about any one person.

## 1. Scoring: count fit, not boxes

- Split the advert's requirements into **core** (the job can't be done without it) and **listed** (everything else: "preferred", "nice to have", year counts, specific tools that can be learned).
- Meeting most of the core plus **about 60–70% of the listed requirements is a normal, competitive application**. Don't lower `fit_score` for each missing listed item. Lower it for missing core items only.
- Year counts are soft: "5+ years" with 4 strong years is a near-match, not a miss.
- Record the count in `apply_info.fair.match`:
  ```json
  {"met": 7, "total": 10, "core_missing": [], "note": "SQL and healthcare are 'preferred': a stretch, not a blocker"}
  ```
- A good-fit job they'd be stretching for is a reason to **propose** it, with an `ok:true` fit reason like "stretch role: you meet 7 of 10 listed requirements, typical of people who get hired".

## 2. CV wording: say what they did

Look through `base_cv` for underselling and suggest fixes as normal `cv_changes`, with `"kind": "undersell"`. At most 2 per job, and only where they help this advert. Common patterns:

| pattern | example | better (only if true) |
|---|---|---|
| hedged verbs | "helped with", "assisted", "supported", "was involved in", "contributed to" | the real verb: "led", "built", "ran", "decided" |
| credit given away | "we delivered", "the team launched" | "I led the team that delivered" |
| no scale | "managed reporting" | who used it, how many, how often |
| no result | "ran the migration" | what changed because of it |
| minimisers | "some experience", "basic", "just", "a bit of", "familiar with" | state the level plainly, or leave the qualifier out |

- **Never upgrade the claim itself.** If the CV says "helped", the agent doesn't know whether they led it. Write the stronger version with a check in `why`: `"only keep if you led this; otherwise 'co-led' or 'ran the X part'"`. Same for numbers: `[number]` placeholders, never invented figures.
- If the answer is needed to fix it well, ask a background question ("In the 2023 migration, were you leading it or part of the team?").

## 3. Cover letter: confident, warm, specific

- First person, direct. Use "I led", "I built", "I decided", not "I was lucky to", "I helped".
- Don't apologise for gaps ("although I don't have…", "I may not have…"). Name the closest real experience instead, or leave it out.
- Don't ask permission ("I hope you'll consider…", "I would be grateful for the opportunity…"). End with what they'll bring and that they'd like to talk.
- Leave out: "just", "only", "a little", "I think", "I feel", "I believe", "I hope", "sorry".
- Warmth is good and works: confident ≠ aggressive. Keep it about the work and the team.

## 4. Pay guide: know the number before anyone asks

Pay still **never filters or scores** a job. This is information for the owner, in `apply_info.fair.pay`:

```json
{"range": "SGD 9,000–12,000 / month", "median": "SGD 10,500",
 "basis": "3 public salary guides for this title and level in Singapore",
 "sources": ["https://…", "https://…"],
 "ask": "SGD 11,500",
 "why_ask": "role is a step up from the current one and the advert lists people-management",
 "script": "Based on the scope of this role and the market range for similar roles in Singapore, I'm looking for around SGD 11,500. I'm open to talking about the full package."}
```

- Base it on public sources only (salary guides from recruiters, government wage data, stated ranges in comparable adverts). Name them in `sources`. If you can't find at least 2 credible sources, leave `pay` out rather than guess.
- `ask`: at or above the median for the role, **never anchored to their current pay**. Aim higher when the role is a step up or the advert stresses scarce skills.
- `script`: one or two sentences framed on the role and the market (this is what lands better, per Bowles & Babcock), never on personal need.
- If the advert says pay is negotiable, or gives a range, note it in `why_ask`: that's a clear invitation to ask at the top of the range.

## 5. Advert wording: note it, don't skip it

If the advert leans on masculine-coded words (e.g. "dominant", "aggressive", "competitive", "ninja", "rockstar", "fearless", "decisive" used repeatedly), list up to 5 in `apply_info.fair.ad_words`. It's information about the employer's culture, never a reason to skip or lower the score.

## The `fair` object

All of the above lives in `apply_info.fair`, so no database change is needed:

```json
"fair": {"match": {…}, "pay": {…}, "ad_words": ["competitive", "rockstar"]}
```

When you rewrite `apply_info` later (e.g. re-checking the application page), **keep the existing `fair` object** unless you are deliberately updating it.
