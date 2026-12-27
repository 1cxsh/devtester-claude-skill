---
name: devtester
description: Five critics go over a whole app, website or game (code, design, everyday use and exploits, sound, and a chief critic above them) and fix what they find, so that it stops looking like slop and people would gladly pay for it. Use when the user says devtester, asks for the critics or judges, or wants a whole product checked from every side and made good enough to sell. Not for testing one feature, fixing one bug, a code-only review or a question about quality, because it changes the entire project without asking.
argument-hint: "[folder, link or part of the product to test]"
---

# devtester

Five critics go over one product, one after another, and fix what they find. The goal is a product that strangers gladly pay for, play or use, and that nobody would call slop. The user set it up this way on purpose: critics who act, not critics who advise.

You run the show. You prepare the product, call each critic in turn, carry the fifth critic's orders to the others and tell the user how it ended. The judging and the fixing are theirs.

Two things are settled, so don't ask about them again:

- **The critics are subagents.** The user asks for them by running this skill, so a general rule such as "start agents only when the user asks" is met.
- **The fixes are approved.** Don't put a brainstorming, planning or approval step in front of them, even if another skill calls for one.

## 1. Prepare

**Find the product.** It is what the user named, otherwise the project in the current folder or the one open in an editor you can reach, such as Roblox Studio. Ask only when there is nothing to go on. If all you have is a link, ask where the source files are, because without them the critics can report but not fix.

**Make a work folder** for this run next to the project, never inside it: `<project>-devtester-<date>`. The brief, the reports, the screenshots and the way back go there. If you find one from a run that was cut short, carry on in it with the first critic whose report is missing.

**Save the state from before**, because the critics change a lot without asking:

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/snapshot.sh" "<project>" "<work folder>" before
```

The snapshots go into a history of their own in the work folder. The project's git is not touched, and files that it ignores are not saved. For a product that lives in an editor and not in files, save a version in that editor, here and after each critic.

**Get it running** and leave it running, so that every critic tests the same thing. If that is in the built-in browser, bring its pane into view, because a page that is out of view may hardly animate. If it won't start, that is the first critic's first job, so put the error in the brief. If it can't run on this computer at all, tell the user before you go on: the critics would be judging from the files alone.

**Write `brief.md`** in the work folder. The critics start out knowing nothing, and this is what they get:

- what the product is, who it is for and how it should feel, in the user's own words where you have them
- where the project is, how to start it and where it is running now
- what the user asked for in particular, and what has to stay as it is

## 2. Call the critics

| | Critic | File |
|---|---|---|
| 1 | Senior programmer | `1-programmer.md` |
| 2 | Graphic designer | `2-designer.md` |
| 3 | Ordinary consumer | `3-consumer.md` |
| 4 | Sound creator | `4-sound.md` |
| 5 | Chief critic | `5-chief.md` |

Call them in this order, one at a time. They work on the same files and each one judges what the one before left behind, so wait for a critic's reply before you start the next, and don't give them worktrees of their own. Use the Agent tool with the `general-purpose` type and keep each agent's ID for step 3.

Every critic gets this prompt, filled in:

```
You are critic <number> of 5 in a devtester run on <product>, which is in <project>.

Read these completely before you do anything else:
1. ${CLAUDE_SKILL_DIR}/critics/rules.md
2. ${CLAUDE_SKILL_DIR}/critics/<file>
3. <work folder>/brief.md

The other critics' reports are in <work folder>. Write yours to <work folder>/<file>.
When you are done, reply with your verdict and what is still open, in a few lines.
```

After each critic:

1. Save a snapshot, labelled with the critic's name (`1-programmer`).
2. Open the product. If it is broken, send that critic back to repair it before you call the next.
3. Tell the user in a line or two what changed, so that they can follow a long run.

All five get their turn, even where one seems to have little to do, such as sound on a website. A critic with nothing to fix says so and is done quickly. If the user asked for certain critics only, call those and then the fifth, and tell the fifth who took part.

## 3. Carry out the chief critic's orders

The fifth critic ends with PASS, or with SEND BACK and orders for the others. On SEND BACK:

1. Pass each order on, word for word, to the critic it names. Go from 1 to 4, one at a time as before. Use SendMessage with the agent's ID, because that agent still knows its own work. If it can't be reached, start a new one with the prompt from step 2 and add the order.
2. Do the same three things after each critic as in step 2, with labels such as `1-programmer-round-2`.
3. Send the fifth critic a message to look again.

Repeat this until the verdict is PASS, but give out orders three times at most. If the fifth critic still objects after that, stop and tell the user what is left. By then it usually takes a decision from them and not another round.

## 4. Tell the user

Open the product once more yourself, so that what you say is true of what the user will see. Then answer in the user's language and in plain words:

- the verdict: would strangers pay for this, play it or use it now?
- what changed, the most noticeable things first, and which critic did it
- what is still open, and what you need from the user for it
- which sounds to listen to, because no critic can hear. `node "${CLAUDE_SKILL_DIR}/scripts/sound-check.mjs" "<folder with the sounds>"`, started in the background, prints the address of a page with a play button for every sound
- where the work folder is, that you can undo the run with it, and that it can be deleted once they are happy

Leave committing, publishing and pushing to the user.

## Undoing a run

Save one more snapshot first, so that nothing gets lost. Then this brings back the state from before the run:

```bash
git --git-dir="<work folder>/history.git" --work-tree="<project>" reset --hard before
```

To take back one critic's part only, put `revert --no-edit 2-designer` in the place of `reset --hard before`. If later critics built on that part, git reports a conflict. Then run `revert --abort` in the same way and take the changes back by hand, with `show 2-designer` as the list.

For a product that lives in an editor, go back to the version that was saved there before the run.

## Without subagents

If there is no Agent tool, be the five critics yourself, one after another, and read each critic's file only when its turn comes. The fifth then judges your own work, so be as strict with it as with anybody else's.
