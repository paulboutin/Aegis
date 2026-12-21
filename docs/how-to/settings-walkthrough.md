---
title: Settings walkthrough
---

# Settings walkthrough

Use Settings when you want to change how Aegis routes work, stores context, reviews risk, connects accounts, or runs operator-facing tools. Open the dashboard, select the Settings gear, then choose a card.

Settings are grouped into four areas.

- Personalization includes Appearance.
- Intelligence: Models, Agents, Memory, Planner, and Capabilities.
- Quality & Safety: QA Standards, Approvals, Secrets, and Connectors.
- Operations: Audio.

![Aegis Settings overview with Intelligence, Quality and Safety, and Operations cards](../assets/how-to/settings-overview.png)

## Personalization

### Appearance

In Settings, select **Appearance** under **Personalization**. Choose a built-in theme or select **Add theme** to start a custom one. A theme controls the app’s colors, wallpaper, panel transparency, and logo accent. Aegis saves the active theme and custom themes in the current browser.

![Appearance settings with the Aegis, Fjord, and Ember presets and the Set theme and edit actions](../assets/how-to/settings-appearance.jpg)

1. Click a theme card to preview it in Appearance. Leaving Appearance restores the global theme.
2. Use **Set theme** on the card to make that theme global.
3. Use the pencil icon to edit colors, panel transparency, and wallpaper, then save changes to that theme or save them as a new theme.
4. Use **Reset to default** in the editor to restore a modified built-in theme. Use the trash icon to delete a custom theme.

## Models

Models control which providers and model names appear in coordinator, agent, and workflow selectors.

![Aegis Models settings with provider catalog, local model registration, and routing defaults](../assets/how-to/settings-models.png)

Use this section to:

1. Review registered providers.
2. Add a provider endpoint or adapter to the dashboard catalog.
3. Choose a saved provider API key from Secrets when the provider needs one.
4. Register local or self-hosted models that do not publish a model catalog.
5. Set routing defaults for new agents and workflows.
6. Decide whether model routing should require capability matches.
7. Decide whether capable local models should be preferred.

Built-in providers include `codex`, `ollama`, `opencode-zen`, and `opencode-go`. Manual model registration is intended for local or self-hosted runtimes such as Ollama, LM Studio, vLLM, llama.cpp, or LocalAI.

Related guide: [Add model providers](model-providers.html).

## Agents

Agents define coordinator and specialist profiles. A profile controls how an agent appears in workflows, which provider/model it prefers, which tools or skills it can use, and what approval policy applies by default.

![Aegis Agents settings with coordinator and specialist profile controls](../assets/how-to/settings-agents.png)

Use this section to:

1. Search and filter existing profiles.
2. Select a built-in, workflow-template, or user-created profile.
3. Create a new agent profile.
4. Set the profile name, role token, status, and scope.
5. Choose provider and model defaults.
6. Choose a prompt profile.
7. Attach tools and skills.
8. Set the default approval policy.
9. Review skill/tool mismatch warnings before saving.
10. Restore a workflow-template profile back to its default when needed.

Keep profiles narrow. An agent that only has the tools, skills, and approval class it needs is easier to audit than a broad general-purpose profile.

Related guide: [Create and use skills](skills.html).

## Memory

Memory controls what durable context Aegis can save, review, recall, and use in future sessions. The runtime stores durable memory records in SQLite today; optional vector backends can support larger retrieval surfaces.

![Aegis Memory settings with storage backend, save rules, and recall controls](../assets/how-to/settings-memory.png)

Use this section to:

1. Choose the memory storage backend.
2. Configure embedding provider, embedding model, vector collection, and recall threshold.
3. Review local storage locations for runs, assets, projects, and uploads.
4. Decide what gets saved: conversation summaries, decisions, user preferences, project facts, codebase conventions, follow-ups, and failure patterns.
5. Keep secret exclusion enabled.
6. Edit memory save rules and exclusion rules.
7. Choose the personalization mode.
8. Set retention window and maximum recalled memories.
9. Preview active memory records and candidates.
10. Run memory review or maintenance when stale, duplicate, or conflicting records need cleanup.

Memory should stay factual and reviewable. Prefer short records with source context over broad summaries that are hard to audit.

Related docs: [Runtime Flow](../architecture/runtime.html#memory-and-context-lifecycle).

## Planner

Planner controls how Aegis ingests connected sources, ranks work, detects conflicts, and searches planner knowledge.

![Aegis Planner settings with source refresh and retrieval options](../assets/how-to/settings-planner.png)

Use this section to:

1. Review connected source status for Gmail, Google Calendar, and Slack.
2. Enable or disable source refreshes.
3. Set Gmail and calendar lookback/lookahead windows.
4. Add high-priority calendars, medium-priority calendars, and high-priority contacts.
5. Choose a conflict resolution policy.
6. Choose whether assessment requires a model or can use heuristic fallback.
7. Select the retrieval backend: local, Elasticsearch, or hybrid.
8. Force a Planner refresh when source settings or retrieval settings change.

Planner source access depends on configured connector accounts. Set those up first when source status shows missing or disconnected accounts.

Related guide: [Set up accounts and connectors](accounts-connectors.html).

## Capabilities

Capabilities show the tools, skills, and inventory records available to agents and workflows. This is where you inspect what an agent can call and where you build or import reusable skills.

![Aegis Capabilities settings with tools, skills, and inventory tabs](../assets/how-to/settings-capabilities.png)

Use this section to:

1. Switch between Tools, Skills, and Inventory.
2. Search and filter available records.
3. Inspect a tool or skill description, source, state, and risk.
4. Check role prerequisites and unavailable tools.
5. Create a new skill.
6. Fill in skill ID, prompt profile, description, risk, operating rules, artifacts, examples, required inputs, and failure modes.
7. Validate a skill before importing it.
8. Import a skill manifest from JSON when you already have one.
9. Attach the skill to an agent profile or workflow node.

Treat capabilities as permissioned building blocks. A skill should describe when it applies, what it may do, what it should produce, and what risk boundary it carries.

Related guide: [Create and use skills](skills.html).

## QA Standards

QA Standards define the verification and review preferences agents should use when they plan, implement, or check work.

![Aegis QA Standards settings with test, lint, accessibility, security, and code quality checks](../assets/how-to/settings-qa-standards.png)

Use this section to:

1. Set lint, test, typecheck, and format commands.
2. Write custom verification rules.
3. Enable linting expectations such as unused-code checks, import organization, weak typing checks, and debug-log cleanup.
4. Set accessibility expectations for keyboard navigation, focus states, color contrast, labels, semantic HTML, and reduced motion.
5. Set security checks for secrets, validation, injection risks, auth boundaries, dependency risk, file access, and external requests.
6. Set code-smell checks for duplication, large functions, branching complexity, coupling, naming, weak errors, and missing tests.
7. Add custom rule blocks using one rule per line, starting with `- `.

These settings do not replace project-specific tests. They give agents a shared checklist so they know which evidence to collect before reporting that work is complete.

Related guide: [Prepare a project for Aegis](project-environment.html).

## Approvals

Approvals define when work must stop for human review and what evidence the reviewer should see.

![Aegis Approvals settings with human review and evidence requirements](../assets/how-to/settings-approvals.png)

Use this section to:

1. Choose the default decision mode.
2. Set repo-write approval behavior.
3. Keep external writes approval-gated.
4. Keep self-extension approval-gated.
5. Decide whether automations inherit approval rules.
6. Require patch evidence.
7. Require hash review.
8. Require policy class review.
9. Set the stale approval window.
10. Set approval audit retention.

Repository writes should stay bound to exact patch bundles, file hashes, and verifier output. Connector writes, external delivery, and self-extension should also remain approval-gated unless the workflow has a deliberate, lower-risk policy.

Related guide: [Approve a change](approve-change.html).

## Secrets

Secrets manages local credential metadata and secret material. Raw values are write-only; the UI and API show metadata, hashes, status, and redacted previews instead of secret values.

![Aegis Secrets settings with credential fields blurred](../assets/how-to/settings-secrets.png)

Use this section to:

1. Add a provider API key, OAuth client secret, webhook secret, or other credential.
2. Give each secret a clear name.
3. Set kind, provider, and area used.
4. Check whether local secret material is present.
5. Run health checks for all secrets.
6. Filter by kind or provider.
7. Delete secret material while preserving registry history for audit.
8. Choose whether deleted records remain visible.

Use Secrets before configuring providers or connectors that need credentials.

Related guides: [Add model providers](model-providers.html), [Set up accounts and connectors](accounts-connectors.html).

## Connectors

Connectors configure application-level OAuth apps and connected accounts for external tools. Workflows use those accounts through connector tool nodes or agent tool allowlists.

![Aegis Connectors settings with configured and available connector cards](../assets/how-to/settings-connectors.png)

Use this section to:

1. Choose a connector from the catalog.
2. Configure the app-level OAuth client ID, client secret, redirect URI, and scopes.
3. Save the app configuration.
4. Start account authorization.
5. Complete the provider authorization flow.
6. Confirm the account is connected.
7. Check connector status and scopes.
8. Use the connected account in workflow nodes or dashboard components.

Start with read-only scopes when possible. Add write scopes only when a workflow needs them and the approval policy is clear.

Related guide: [Set up accounts and connectors](accounts-connectors.html).

## Audio

Audio controls transcription, live audio chat, speech output, and provider defaults for audio sessions.

![Aegis Audio settings with provider, model, voice, and session controls](../assets/how-to/settings-audio.png)

Use this section to:

1. Choose an audio provider.
2. Select the model and voice.
3. Set dictation language.
4. Choose transcription or live audio chat mode.
5. Link audio to a conversation or use standalone audio chat.
6. Enable or disable text to speech, speech to text, live audio chat, and auto-transcription.
7. Register a custom audio provider.
8. Start, end, and refresh audio sessions.
9. Review recent audio session status.

Built-in audio provider choices include OpenAI Realtime, Google Gemini, Whisper, and local audio options. Provider keys still belong in Secrets.

## Suggested Setup Order

For a new install:

1. Finish [Installation](../guides/installation.html).
2. Add secrets needed by providers and connectors.
3. Configure Models.
4. Configure Agents.
5. Configure Connectors.
6. Configure Planner if you use Gmail, Calendar, or Slack planning.
7. Review QA Standards.
8. Review Approvals.
9. Configure Memory.
10. Configure Audio only if you plan to use transcription or live audio.
11. Build and test a small workflow.

## Related Guides

- [Add model providers](model-providers.html)
- [Set up accounts and connectors](accounts-connectors.html)
- [Create and use skills](skills.html)
- [Approve a change](approve-change.html)
- [Build a workflow from scratch](workflow-from-scratch.html)
