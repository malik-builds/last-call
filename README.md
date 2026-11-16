# Last Call

**Deadlines tell you when it's due. Last Call tells you when to start.**

A planner for students that answers one question: *what is the latest moment I can start this and still finish?* It works that out backward from your deadlines, around the hours you're busy, using how long things **really** take you instead of how long you think they take.

Built for the Teens Hack Houston Hackathon 2026 (theme: productivity).

**Try it live:** https://malikmarketing1011-coder.github.io/last-call/ (press **Load a sample week**)

## The problem

Every planner asks "when is it due?" Nobody's problem is the due date. The problem is that a 30-minute assignment takes 45, three of them stack up on the same night, and you find out at 10:40 PM.

## What it does

- **Start-by times.** Add a task, a deadline, and your guess. Last Call schedules everything as late as it can possibly go and shows the start of that slot as a giant "START BY 7:54 PM".
- **A departure board.** Tasks are departures: On time, Boarding (start within the hour), Last call (start within 15 minutes), Running late.
- **It learns your real pace.** Start the timer, hit Done, and it compares your guess with reality. Your *honesty report* shows the result per kind of work ("Homework ×1.42: say 30m, plan for 43m") and every future plan uses it.
- **Stacking.** If tonight's essay needs the hour before bed, the laundry and the quiz review get pushed earlier automatically.
- **Honest when it doesn't fit.** If the night is impossible it says how many minutes short you are, so you can cut something now instead of at midnight.
- **Works around your life.** School and sleep hours are blocked out and editable. The 24-hour track shows exactly when you'd be working.
- **Private.** No account, no server. Everything stays in your browser.

There is also a capybara. Finding it is your job.

## Run it locally

No install and no build step, but it has to be served, not double-clicked: browsers block JavaScript modules on pages opened straight from a file.

```bash
python3 -m http.server 8477
```

Then open http://localhost:8477 and press **Load a sample week**.

## Tests

```bash
node --test
```

48 tests cover the scheduling engine, the state transitions, and the sample data (Node 20+).

## How it works

`src/lib/engine.js` is the whole idea in about 200 lines of pure functions:

1. `multiplierFor` blends your recent timed sessions for a kind of task with a 25% default buffer, so one odd session can't swing the plan.
2. `expandBusy` and `freeIntervals` turn "School, weekdays 7:30 to 3:00" into the real free gaps between now and your last deadline.
3. `planBackward` takes tasks latest-deadline-first and fills free time backward from each deadline. Each task has to finish before the next one starts, which is what makes tasks stack.

```
src/
  lib/     engine, state transitions, storage, sample data, time formatting
  ui/      hero, board + 24h track, honesty report
  styles/  tokens, base, board
tests/     node:test suites
```

Plain HTML, CSS and JavaScript modules. No frameworks, no dependencies, no requests to any other site, strict Content Security Policy, and user text is only ever written as text.

## What's next

- Calendar import so busy hours fill themselves in
- A phone notification at "last call"
- Splitting big tasks into sessions across several days

## Credits

Made by Malik Carey. MIT licensed. Built with Claude Code as a coding assistant. Fonts: Archivo and DM Mono, bundled in `assets/fonts` under the SIL Open Font License.
