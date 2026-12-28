# 4.0.0: AI providers, new chat, GIFs, UI refresh

## New
- AI runs on the server with your own keys (Google, Groq, Mistral, OpenRouter, NVIDIA, Zhipu, Hugging Face, NavyAI, Cloudflare, Anthropic).
  Model lists are read live from each provider; "Auto" moves to the next one if a provider fails.
- Chat: replies, reactions, editing, deleting, typing, unread marks, search, @mention and /command suggestions,
  spoilers, mention sound, saved history, moderator delete and pin (`/mod <password>`), `@ai` bot.
- GIFs: GIPHY or Klipy search, favorites. GIF images are served through this server (`/api/gif`).
- Refreshed sidebar, home, chat and AI screens.

## Setup
Keys go in `ai.env` (see `ai.env.example`), then `docker compose up -d --build`.

## Not covered
- The new chat and AI need the Node server (AWS). The Cloudflare Worker build was not updated.
- Tested offline with stand-ins for the AI providers and GIPHY; real keys have not been exercised.
