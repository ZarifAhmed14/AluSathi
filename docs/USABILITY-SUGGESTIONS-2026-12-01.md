# AluSathi ease-of-use suggestions

Reviewed 1 December 2026. Suggestions only: no interface, navigation, copy or security code was changed for this review.

## Verdict

Keep AluSathi's Bangla, agricultural illustrations, green palette and familiar bottom navigation. The biggest improvement is putting useful work ahead of explanation. A farmer should see the next task immediately; a buyer should reach matching potatoes quickly.

These are recommendations from source inspection and an isolated Chromium walkthrough, not results of farmer interviews. Seven routes were inspected at 390 × 844 CSS pixels. No page-level sideways overflow was observed. Actual farmers, real phones, screen readers, sunlight readability and 200% text enlargement still need testing.

## What each linked guide contributes

| Guide | Useful role here | How it was applied |
|---|---|---|
| [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md) | Touch, forms, accessibility and responsive checks | Checked concrete control sizes and the path through forms and search. Read its skill and the relevant quick-reference categories; no database search or generated design system was run. |
| [Impeccable](https://github.com/pbakaus/impeccable/blob/main/.agents/skills/impeccable/SKILL.md) | Refining an existing working interface | Its [Operate guidance](https://github.com/pbakaus/impeccable/blob/main/.agents/skills/impeccable/reference/operate.md) puts familiar controls and task completion ahead of decoration. Also consulted Clarify and Distill for wording and progressive disclosure. |
| [Hallmark](https://github.com/Nutlope/hallmark/blob/main/skills/hallmark/SKILL.md) | Visual identity and disciplined page hierarchy | Read the README, skill and redesign/audit reference. Retain brand, content and wiring; recommend one clear job per screen. This is a design guide, not a security certification. No theme, lint runner or installer was executed. |
| [Anthropic frontend-design](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md) | A visual identity rooted in the product | Keep the agricultural world and existing Bangla identity; avoid replacing it with a generic dashboard theme. Its plain action labels and restrained motion suit this project. |

The four guides overlap. They should be a small review checklist, not four competing redesign instructions. For AluSathi's working farmer and buyer screens, my preferred combination is Impeccable's task-first approach plus UI UX Pro Max's interaction checks. Hallmark and Anthropic are most useful for brand and public-facing presentation.

## Suggested changes, in priority order

### 1. High: show today's actual tasks before the AI-summary panel

**Observed:** in the fresh phone session, the summary heading appeared at y=548, the task-list heading at y=868 and the first task title at y=1090. The screen is only 844 pixels high, with bottom navigation occupying part of it. A farmer must scroll before seeing a task. The summary is rendered before the checklist in `src/components/FarmerToday.tsx:163`.

**Suggestion:** lead with the next incomplete task, then the remaining checklist. Put the optional summary beneath it or behind one compact button. Keep crop-stage and photo-based work on this single page, with simple labels such as “জমির কাজ” and “ছবি দেখে করণীয়”; do not create another destination called Today's tasks. Keep explanations expandable.

**Check later:** a new farmer can identify the first task without scrolling or asking what to press. This recommendation follows [Apple Layout, Visual hierarchy](https://developer.apple.com/design/human-interface-guidelines/layout) and Impeccable's task-first Operate guidance.

### 2. High: give buyers one clear search path and earlier results

**Observed:** four filter fields are followed by a second natural-language search section. The results heading was at y=1063 in the phone session. The two search mechanisms are assembled separately in `public/marketplace/app.js:418` and the following search section.

**Suggestion:** initially show district and variety, then matching lots. Put quantity and price under “আরও ফিল্টার”, and keep typed/spoken requests as an optional alternative in the same search area. Preserve all search capabilities. On a lot, make price, available kg and pickup timing easy to scan; keep contact as the main action and comparison/calculation secondary.

**Check later:** someone can find a suitable lot without understanding two different search forms. This is progressive disclosure, not feature removal. [UI UX Pro Max quick reference, Navigation and Forms](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/references/quick-reference.md).

### 3. High: enlarge the specific controls that still require precise taps

**Measured phone controls:**

| Control | Current bounding box |
|---|---:|
| Farmer listing variety select | 105 × 32 CSS px |
| Change listing area button | 46 × 24 CSS px |
| Buyer photo arrows | 34 × 36 CSS px |
| Buyer photo-selection dots/buttons | 26 × 24 CSS px |

**Suggestion:** use a full-width variety select matching the other form fields, and approximately 44–48 CSS-pixel touch areas for these buttons. Dots can stay visually small while their actual button hit areas grow. Preserve keyboard labels and visible focus.

These are comfort targets for this website, not a claim that every listed control violates WCAG. Native Apple points and Android dp must not be confused with CSS pixels. [Apple Accessibility, Mobility](https://developer.apple.com/design/human-interface-guidelines/accessibility) supports generous controls and spacing; the UI UX guide distinguishes web minimums from native recommendations.

### 4. Medium: make saving understandable without opening a settings dialog

**Observed:** detailed device/cloud status already exists in the Saving & backup dialog (`src/mobile/runtime.ts:178`); the normal screen primarily surfaces save failure. Do not replace this working storage logic.

**Suggestion:** show a small current status beside the task/form being saved: “এই ফোনে রাখা হয়েছে” after a confirmed device save, or “অনলাইনে পাঠানো বাকি” when an authenticated upload is pending. Never say uploaded merely because a local save succeeded. Keep errors persistent and offer retry. Reuse the actual existing status instead of adding a second independent state.

**Check later:** after turning off internet, saving and reopening, a farmer can explain where the information is kept. [Apple Writing, Best practices](https://developer.apple.com/design/human-interface-guidelines/writing) and Impeccable Clarify guide clear outcomes and recovery.

### 5. Medium: help people correct one form problem at a time

**Observed:** listing validation currently has a combined quantity/price/photo message (`src/components/FarmerMarketPages.tsx:68`), displayed near the bottom of the form at line 93. The farmer may need to search upward for the missing item.

**Suggestion:** identify the missing value next to its field, focus the first error after submission, and keep entered data. Keep visible units, accept Bangla and English digits, and use the numeric phone keyboard. Several of these are already present and should be preserved. Add a clearly marked way to enter another local variety if the six listed varieties do not cover the farmer's potatoes; do not force an incorrect selection.

**Check later:** intentionally omit one value and ask a farmer to recover without assistance. [Apple Entering data, Best practices](https://developer.apple.com/design/human-interface-guidelines/entering-data).

### 6. Medium: keep crop age consistent and easy to correct

**Observed:** the same fresh guest walkthrough showed 8 days on Photos while Today's tasks asked for the crop's age. This observation concerns the fresh guest state, not verified account data. Both pages depend on crop context, so different visible states can confuse people.

**Suggestion:** use one field/start-date context across Photos, Today and Season. When it is unknown, offer “কবে আলু লাগিয়েছেন?” with a simple date or age choice. Keep the current field visible beside recommendations, and let the farmer correct it directly. Do not make people infer the context from an icon or hidden help text.

**Check later:** changing the planting date once produces consistent age information on all three screens. The consistency principle is supported by Apple Writing and the linked design guides; this proposed flow is my product judgment.

### 7. Low: preserve the identity; spend polish on reading and feedback

Keep the clear photo → result → task flow, labelled bottom tabs, draft preservation and useful notebook empty state. Keep illustrations as supporting context rather than removing them all. On frequently used working screens, prefer quiet/static art and quick feedback over extra entrances or continuous motion. A “শুনুন” option can help where a Bangla voice is actually available, with all information still readable as text; do not promise universal device support.

Use a consistent readable Bangla body style, let text wrap, and verify contrast from actual colors before claiming a failure. A practical later check is 200% text enlargement and an outdoor phone test. [Anthropic frontend-design](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md) supports subject-specific identity, clear action words and restrained motion.

## Review evidence and reading coverage

Local evidence: `test-results/usability-review/findings.json` and screenshots for Today, Photos, Season, notebook, selling preparation, listing form and buyer search. These ignored artifacts contain only an isolated guest walkthrough; no signed-in session or user-profile storage was inspected.

Apple design skill was consulted as cross-platform design principles, not as a demand to imitate native Apple controls. Nine focused references were opened: Accessibility; Layout; Typography (legibility, hierarchy, custom fonts and scaling sections); Color (best-practice, inclusive-color and semantic-color sections); Designing for iOS; Cross-platform translation; Entering data; Writing; Loading. Native font specification tables and unrelated platform APIs were not used to judge the website.

External source snapshots retrieved for this review: UI UX Pro Max `8dcc92c1970fa40d204dcdcce42bda9862371501`; Impeccable `d0a9235405a0e7878f6dc674679806d580fd5d8e`; Hallmark `04977e15f3dfd6ee4b74c887dac3eb52665d6c92`; Anthropic skills `e4bb5d960d87126ff3b3a8af1a104b7db67560ba`. Only documentation text was retrieved. No package, hook, binary, remote installer or API-backed design generation was run.

Suggested first batch, if approved later: task-first Today layout, one buyer search area, and the four measured touch targets. Re-test those with three to five farmers as an initial practical pilot; that number is a logistics suggestion, not a statistically validated sample size.
