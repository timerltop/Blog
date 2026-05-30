# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Astro Modular is an Astro blog theme where `src/content/` is a real Obsidian vault — users write in Obsidian, commit, and publish. The theme prioritizes Obsidian-native behavior: wikilinks, embeds, callouts, and tags work identically in Obsidian and on the live site.

**Stack:** Astro 5.x, Swup (client-side transitions), Tailwind + custom theme variables (17+ themes), Vanilla JS (no React/jQuery).

## Commands

```bash
pnpm run dev          # dev server on port 5000 (runs all pre-build scripts)
pnpm run build        # production build
pnpm run check-images # validate image references
pnpm run sync-images  # manual asset sync
pnpm run generate-graph-data  # rebuild graph data
```

## Architecture

### Content collection config
`src/content.config.ts` (Astro v6 location) — not `src/content/config.ts`.

### `siteConfig` in `src/config.ts`
Single source of truth for all theme behavior. Lines marked `// [CONFIG:KEY]` are read by the Astro Modular Settings Obsidian plugin — **never remove or rename them**.

### `entry.id` not `entry.slug`
`slug` is removed in Astro v6 and returns `undefined`. Always use `entry.id`. Folder-based entry IDs are like `'folder-name'` (not `'folder-name/index'`).

### Swup and JavaScript re-initialization
Swup handles all page navigation (NOT Astro's ClientRouter). It swaps DOM without firing `DOMContentLoaded`. Every DOM-touching component must:
1. Expose an `initializeX()` function on `window`
2. Run on `DOMContentLoaded`
3. Re-run via Swup hooks: `swup.hooks.on('page:view', ...)` and `swup.hooks.on('visit:end', ...)`

### Remark plugin order
`remarkInternalLinks` → `remarkBreaks` → `remarkFolderImages` → `remarkObsidianEmbeds` → ... → `remarkToc`. Order is critical. `remarkFolderImages` must skip non-image extensions (`.mp3`, `.pdf`, etc.) or it breaks audio/video/PDF embeds.

### Two image pipelines
1. **Post cards** — controlled by `postOptions.showPostCardCoverImages`
2. **Content images** — controlled by `hideCoverImage` frontmatter

## Internal Links

Two systems, handled by `src/utils/internallinks.ts`:
- **Wikilinks** (`[[Post Title]]`) — posts only
- **Standard links** (`[text](posts/slug)`) — all content types

URL mapping rewrites Obsidian paths (`/pages/about` → `/about`) at render time. Linked mentions and graph view remain posts-only regardless of URL mapping.

## Key Rules

1. **Never edit `src/content/`** without user permission — posts, pages, frontmatter all belong to the user
2. **Use `pnpm`**, not `npm`
3. **Never hardcode colors** — use Tailwind classes with `primary-*` / `highlight-*` theme variables
4. **Never use `console.log()`** — use `src/utils/logger.ts`
5. **Never use destructive commands** without explicit approval
6. **Test after Swup navigation** — navigate to a page, then another, then back

## Obsidian Plugins

Plugins live in `src/content/.obsidian/plugins/`. Key ones:

| Plugin | Role |
|---|---|
| `astro-modular-settings` | Reads `[CONFIG:KEY]` markers in `src/config.ts` to enable in-vault config editing |
| `vault-cms` | Publishing pipeline |
| `file-name-history` | Auto-populates `aliases:` when renaming files |
| `obsidian-git` | Commit + push from inside Obsidian |

### `[CONFIG:KEY]` markers
**Never delete or rename** existing `// [CONFIG:KEY]` markers in `src/config.ts`. The plugin uses them to locate config values. Adding a new configurable option: add `// [CONFIG:NEW_KEY]` on the line above it (uppercase, underscores).

### Plugin `data.json`
Editing while Obsidian is running causes overwrite on close. Edit only when Obsidian is closed. Never modify `main.js` — requires Obsidian Plugin API knowledge and risks breaking the plugin.

### Plugin `styles.css`
Safe to modify for CSS changes — does not affect plugin logic.

## Search Index

`scripts/generate-search-index.js` runs during dev/build, generating `public/search/search-index.json` which includes post body content for full-text search via Fuse.js in the command palette.