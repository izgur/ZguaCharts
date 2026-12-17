# Instruction design reference

Reviewed December17 2026 against the
[official Codex guide](https://learn.chatgpt.com/docs/agent-configuration/agents-md).
It describes root-to-working-directory instruction discovery and a default32KiB
combined project budget. A root-started task should use explicit routing rather
than depend on nested files being discovered.

Root instructions own safeguards; START-HERE routes tasks; architecture owns
boundaries; operations owns recovery; research-state owns version/decision pointers;
STRATEGIES and PROGRESS are human views. Frozen protocols own scientific rules.

File bytes/word counts are not measured model tokens or speed improvements.
No global Codex settings were changed. Ask a new chat which instruction files it
actually read; a Markdown link is not an automatically loaded instruction file.
