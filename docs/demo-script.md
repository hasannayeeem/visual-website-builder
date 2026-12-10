# Demo script (5–7 minutes)

A walkthrough of the deployed editor and its engineering evidence, following the outline in [PLAN.md (P11)](../PLAN.md#p11--deployment-and-demonstration). It uses only existing features.

**Before you start:** open the live demo (<https://visual-website-builder-one.vercel.app>) in a desktop browser at least 1440 px wide, and click **New page** so the canvas is empty. In a second tab, open the repository's **Actions** page with the latest CI run.

| Time | Step | What to do | What to point out |
|---|---|---|---|
| 0:00 | **Intro** | Show the empty editor | Client-side only: no account, no backend. Everything is saved in this browser. |
| 0:30 | **Build a page** | Click **Section**, then **Heading**, **Text** and **Button** in the library. Type a heading and a sentence in the Properties panel. | Sections sit at the root and leaves go inside them; the rule is enforced in the core, not only in the UI. |
| 1:30 | **Style** | With the Heading selected, change its level, colour, font size and padding | The canvas updates on every keystroke, and the panel only re-renders the field that changed (see [PERFORMANCE.md](PERFORMANCE.md)). |
| 2:15 | **Reorder: pointer** | Drag the Button by its handle above the Text | Drop indicator; invalid targets show "Not allowed here". |
| 2:45 | **Reorder: keyboard** | Focus a drag handle, press Space, use the arrow keys, press Space to drop | Screen-reader announcements; the whole journey works without a mouse. |
| 3:15 | **Undo / redo** | Press Ctrl/Cmd+Z a few times, then Ctrl/Cmd+Shift+Z | Typing bursts merge into one step; selection and history rules follow a written spec table. |
| 3:45 | **Responsive preview** | Click **Preview**, then switch Desktop → Tablet → Mobile; exit preview | Frame widths 1280 / 768 / 375 px; the canvas scales to fit the window. |
| 4:15 | **Inspector** | Add an Image without alt text, open the **Inspector** tab, click the issue, add alt text | Rule-based accessibility, SEO and design checks; the issue list updates after the fix. |
| 5:00 | **Export HTML** | **Export → Export HTML**, then open the downloaded file | A standalone page: escaped content, allowlisted URLs, no scripts. |
| 5:30 | **Persistence** | Reload the page | The document is restored from local storage; undo history intentionally starts empty. |
| 6:00 | **Evidence** | Switch to the Actions tab: open the latest CI run, its two jobs (`verify`, `performance`) and the step summaries | Format, lint, typecheck, coverage, build and functional E2E on three browsers, then the isolated performance stage. |
| 6:30 | **Honest limits** | Show the "Known limitations" section of the README | Chromium edit latency (56–72 ms by Event Timing, depending on the environment) misses the 50 ms target, along with the other misses listed there. They are documented, not hidden. |

**If short on time:** skip pointer reordering (keep the keyboard drag) and the Inspector fix.
