# devtester

A skill for Claude Code. Five critics go over your app, website or game, one after another, and fix what they find, so that it doesn't look like slop.

1. **Senior programmer**: bugs, consistency, simpler code
2. **Graphic designer**: UI, HUD, artwork, readability
3. **Ordinary consumer**: everyday use, mechanics, exploits
4. **Sound creator**: sound effects and music
5. **Chief critic**: judges the product and the other four, and sends them back with orders, up to three times

## Install

Clone it into your personal skills folder:

```
git clone https://github.com/1cxsh/devtester-claude-skill.git ~/.claude/skills/devtester
```

Then type `/devtester` in a project.

## Good to know

- The critics change your project without asking. Its files are saved before the run and after each critic, so changes can be undone. Files that git ignores are not saved.
- They are told not to publish, push, pay, send messages or delete real users' data.
- A run starts at least five agents, so it uses a lot of your limit.
- Claude can't hear. The sound critic measures sound files and gives you a page where you can play them.
- You need Git with Bash, and Node.js for the sound page.
- The helper scripts and the steps of the first four critics were tried on a small browser game. A full run with five separate agents has not been tested yet.
