---
name: search-knowledge-base
description: Find the organization's internal information (procedures, policies, templates, brand, training, quality management system) in its knowledge base, through the configured connector. Use when the person asks where something internal is, how an internal process works or asks for an internal document or template.
---

# Search the knowledge base

The connector is set in the global config, `knowledgeBase.connector`: `confluence`, `notion`, `m365` (an MCP connector for Microsoft 365), `local` or `none`. `node bin/qa.js config` shows the current value.

## Steps

1. Search the local index first, if `knowledgeBase.index` points to one: `node bin/qa.js kb <terms>` (spaces, sites and libraries, with their address).
2. If the index is not enough, search with the configured connector and the person's own session:
   - `confluence`: the Atlassian MCP connector.
   - `notion`: the Notion MCP connector.
   - `m365`: the Microsoft 365 MCP connector, if it is set up.
   - `local`: only the index from step 1.
   - `none`: tell the person no knowledge base is configured and point to `configure-project`.
3. Answer with the document's title, where it lives and the link. Quote the excerpt that answers the question.
4. If what was found is useful for the whole QA team and is generic, propose adding a summary to `knowledge/`.

## Rules

- Read-only. Nothing is uploaded, moved or edited in the knowledge base.
- Internal documents are not copied into project folders or shared outside the organization.
- Personal information (employee records, reviews, contact details) is not copied into the harness: say where it is.
- If it is not found, say so. Do not answer from memory about internal processes.
