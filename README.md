# COOKED

> A day-in-the-life game about studying in a college that gives you nothing.

**Tagline:** swipe the noise, keep what matters — an AI learns how you get distracted and writes tomorrow's notifications to beat you.

*README is being written alongside the build; full docs land before feature freeze.*

## Stack

- Vite + TypeScript + plain DOM/CSS, one canvas for the share card
- Vitest for pure game logic
- Vercel serverless functions at `/api/notifications` and `/api/autopsy`
- Free-tier AI: Groq → Gemini → OmniRoute → Cerebras → OpenRouter → handwritten fallback pool
