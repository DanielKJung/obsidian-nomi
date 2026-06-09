# Nomi

Nomi is an experimental Obsidian plugin that opens a quick AI chat panel from inside a vault. It provides a hotkey-driven sidebar for asking questions, sending context to OpenAI's Chat Completions API, and optionally indexing local notes for semantic retrieval.

## Features

- Toggle a Quick Chat sidebar from Obsidian.
- Send messages to an OpenAI chat model using a user-provided API key.
- Configure the chat model and system prompt from plugin settings.
- Preserve focus between the active editor and the chat panel.
- Optionally index Markdown notes locally with Transformers.js embeddings and Orama vector search.

## Status

This is a work-in-progress plugin. The local vault search path is experimental and should be treated as a prototype, not a polished retrieval system. It stores a local Orama index in the vault's plugin data folder and downloads the configured embedding model on first use.

## Requirements

- Obsidian 0.15.0 or newer.
- Node.js 16 or newer for development.
- An OpenAI API key for chat responses.
- Internet access when using OpenAI chat, and on first local embedding model download if local indexing is enabled.

## Development Setup

```bash
npm install
npm run dev
```

During development, place this repository in your vault at:

```text
VaultFolder/.obsidian/plugins/nomi
```

Then reload Obsidian and enable the plugin from Community Plugins.

## Build

```bash
npm run build
```

The production build emits `main.js`, which is intentionally ignored by Git. For a manual plugin install, copy these files into `VaultFolder/.obsidian/plugins/nomi/`:

- `main.js`
- `manifest.json`
- `styles.css`

## Configuration

Open Obsidian settings and configure Nomi:

- `OpenAI API Key`: your own OpenAI API key.
- `OpenAI Model`: the chat model to call.
- `System Prompt`: optional assistant instructions.
- `Enable Local Vault Indexing`: enables local semantic indexing of Markdown notes.
- `Local Embedding Model`: the Hugging Face model used by Transformers.js.

The API key is saved by Obsidian's plugin data system in your local vault configuration. Do not commit vault plugin data such as `data.json`.

## Commands

Nomi registers these Obsidian commands:

- `Toggle Quick Chat Sidebar`
- `Send Quick Chat Message`
- `Toggle Focus between Chat and Editor`
- `Index Vault for Local Search`
- `Force Re-index Vault for Local Search`
- `Test Local Search`

Default hotkeys:

- `Alt+Space`: toggle the chat sidebar.
- `Cmd/Ctrl+Enter`: send the current chat message.
- `Alt+S`: toggle focus between the editor and chat panel.

## Security Notes

Nomi sends chat messages, chat history, the configured system prompt, and any retrieved vault context to the configured OpenAI endpoint. Do not enable vault context retrieval for notes you do not want sent to OpenAI.

Local indexing runs inside Obsidian and stores generated index data under the vault's plugin configuration directory. The index may contain note text chunks, so treat it as sensitive vault data.

## License

MIT
