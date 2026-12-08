# AGENTS.md

Personal Raycast setup: extensions and script commands for one person's Mac. This repo is a separate clone at `~/dotfiles/dots/.raycast`, gitignored by the parent dotfiles repo. Commit from inside it. Files here are the live config on this machine, so an edit takes effect immediately.

## Layout

- `extensions/<name>/`: each extension is its own npm project, with its own `package.json`, lockfile and lint/prettier config. Run commands from inside the one you are changing.
- `scripts/`: Raycast script commands. Dot-prefixed files are shared helpers, not commands.
- New kinds of things (a new extension, a new script, a new tool) follow whatever the closest existing one does. Look at a neighbor before inventing a structure.

## Working style

- Read the surrounding code first and match it: naming, file layout, indentation, error handling, comments. Indentation differs between projects, so follow the file you are in and don't reformat what you aren't changing.
- Keep changes small and focused. Fix what was asked; mention other problems instead of fixing them in the same change.
- Reuse before adding. If something exists, use it. If the same code is about to appear a second time, extract it.
- Prefer the simplest approach that works. No speculative options, abstractions or configuration for cases that don't exist yet.
- Ask before adding a dependency, changing a public name, or doing anything that is hard to undo. Don't bump versions as a drive-by.
- Don't guess about the machine or an API. Read the code, the docs or the tool's `--help`, then act.

## Verify before saying you are done

Run whatever the project provides, from the project's own folder, and report the real result, including failures and anything you skipped:

- Lint and format (`npm run lint`, `npm run fix-lint`), type check (`npx tsc --noEmit`) and tests (`npm test`) wherever they exist.
- `bash -n` and `shellcheck` for shell scripts.
- Logic that can run without Raycast should be testable: keep it in plain modules with no `@raycast/api` import and add tests wherever the project already has a test setup. Don't introduce a new test framework unasked.
- A change to a command's name, description, mode or preferences also means updating its `package.json` manifest.

If a check was already failing before your change, say so rather than hiding it or quietly fixing it.

## Safety

- Don't publish anything to the Raycast Store.
- Don't run scripts or commands that act on the real machine just to test them (sudo, system settings, killing processes, deleting files). Read them, lint them and describe what they would do.
- Never put secrets, tokens, API keys, personal domains or `/Users/<name>` paths in tracked files. Use extension preferences, OAuth helpers, `homedir()` or `$HOME`.
- Look at a file before overwriting or deleting it. Don't `rm` what you haven't inspected.
- Don't commit, push or open a PR unless asked. Never `--no-verify` or force push unless asked.
- The user's interactive shell aliases `cp`, `mv` and `mkdir` to interactive/verbose forms, and that can apply to your shell. A prompt quietly means "no". Use `command cp -f` when overwriting.

## Conventions

- Raycast starts commands with a bare `PATH` and no shell profile. Look for external tools where they normally live (`~/.cargo/bin`, `/opt/homebrew/bin`, `/usr/local/bin`), and let a preference override the path. Scripts extend `PATH` at the top.
- Run external programs with an argument array (`execFile`), not an interpolated shell string.
- Anything a person might want to tune is a preference with a sensible default, and `0` or blank turns an optional behavior off.
- Errors tell the person what to do next, not just that something failed. Surface a tool's real error message instead of a generic one.
- Be careful with the network and the machine: bound concurrency, paginate, cache data that rarely changes, and clean up anything you start.
- Script commands carry the full `@raycast.*` header block, validate their arguments, print a one-line message on `silent` mode, and exit non-zero on failure.
- Keep keyboard shortcuts, titles and wording consistent across commands.
- Comments explain why (a quirk, a constraint, a decision), not what the next line does. Keep them true when the code changes.

## Commits

Short imperative sentence, no prefix, no trailing period ("Add Queue command", "Fix timer input and display"). Name the area when it isn't obvious. One logical change per commit. The branch is `main`. Follow `git log` if in doubt.
