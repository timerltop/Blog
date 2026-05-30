#!/usr/bin/env node

/**
 * Search Index Generation Script
 *
 * Generates a JSON search index containing all post content for client-side
 * full-text search. The index is used by the Command Palette for searching
 * post body content in addition to title/description/tags.
 *
 * Output: public/search/search-index.json
 */

import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  readdirSync,
  statSync,
} from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = join(__dirname, "..");

const OUTPUT_DIR = join(projectRoot, "public", "search");
const OUTPUT_FILE = join(OUTPUT_DIR, "search-index.json");

const isDev = process.env.NODE_ENV !== "production" && !process.argv.includes("--production");
const log = {
  info: (...args) => isDev && console.log(...args),
  error: (...args) => console.error(...args),
  warn: (...args) => console.warn(...args),
};

// Ensure output directory exists
if (!existsSync(OUTPUT_DIR)) {
  mkdirSync(OUTPUT_DIR, { recursive: true });
}

/**
 * Strip markdown syntax for search indexing
 */
function stripMarkdown(content) {
  return content
    // Remove code blocks
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]+`/g, " ")
    // Remove inline code
    .replace(/```[\s\S]*?```/g, " ")
    // Remove headers
    .replace(/^#{1,6}\s+/gm, " ")
    // Remove bold/italic
    .replace(/\*{1,3}([^*]+)\*{1,3}/g, "$1")
    .replace(/_{1,3}([^_]+)_{1,3}/g, "$1")
    // Remove links but keep text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // Remove image links
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    // Remove wikilinks but keep text
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (match, link, display) => display || link)
    // Remove blockquotes
    .replace(/^>\s+/gm, " ")
    // Remove horizontal rules
    .replace(/^[-*_]{3,}\s*$/gm, " ")
    // Remove list markers
    .replace(/^[\s]*[-*+]\s+/gm, " ")
    .replace(/^[\s]*\d+\.\s+/gm, " ")
    // Collapse whitespace
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Read all markdown files from a directory
 */
function readContentFiles(dirPath, collectionType) {
  const items = [];

  try {
    const dirItems = readdirSync(dirPath);

    for (const item of dirItems) {
      const itemPath = join(dirPath, item);
      const stat = statSync(itemPath);

      if (stat.isDirectory()) {
        const indexPath = join(itemPath, "index.md");
        if (existsSync(indexPath)) {
          const content = readFileSync(indexPath, "utf-8");
          const slug = item.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-");
          items.push({ slug, content });
        }
      } else if (item.endsWith(".md")) {
        const content = readFileSync(itemPath, "utf-8");
        const slug = item.replace(".md", "").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-");
        items.push({ slug, content });
      }
    }
  } catch (error) {
    log.error(`Error reading ${collectionType} directory:`, error);
  }

  return items;
}

/**
 * Parse markdown file and extract frontmatter + body
 */
function parseMarkdownFile(content, slug) {
  try {
    const frontmatterMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
    if (!frontmatterMatch) {
      return null;
    }

    const [, frontmatter, body] = frontmatterMatch;

    // Parse frontmatter
    const lines = frontmatter.split(/\r?\n/);
    const data = {};
    let currentKey = null;
    let currentArray = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const colonIndex = line.indexOf(":");
      if (colonIndex > 0 && !line.startsWith(" ")) {
        if (currentKey && currentArray.length > 0) {
          data[currentKey] = [...currentArray];
          currentArray = [];
        }

        const key = line.substring(0, colonIndex).trim();
        let value = line.substring(colonIndex + 1).trim();

        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }

        if (i + 1 < lines.length && lines[i + 1].trim().startsWith("- ")) {
          currentKey = key;
          currentArray = [];
        } else {
          data[key] = value;
        }
      } else if (line.startsWith("- ")) {
        currentArray.push(line.substring(2).trim());
      }
    }

    if (currentKey && currentArray.length > 0) {
      data[currentKey] = [...currentArray];
    }

    return {
      id: slug,
      data,
      body,
    };
  } catch (error) {
    log.warn(`Error parsing ${slug}:`, error.message);
    return null;
  }
}

/**
 * Generate search index for a content type
 */
function generateSearchIndexForType(dirPath, collectionType, type) {
  const files = readContentFiles(dirPath, collectionType);
  const isDev = process.env.NODE_ENV !== "production" && !process.argv.includes("--production");

  const results = [];

  for (const file of files) {
    const parsed = parseMarkdownFile(file.content, file.slug);
    if (!parsed) continue;

    // Skip drafts in production
    if (!isDev && parsed.data.draft === "true") continue;

    // Skip if noIndex is set
    if (parsed.data.noIndex === "true") continue;

    results.push({
      id: parsed.id,
      title: parsed.data.title || "Untitled",
      description: parsed.data.description || "",
      url: `/${collectionType}/${parsed.id}`,
      type,
      tags: Array.isArray(parsed.data.tags) ? parsed.data.tags : [],
      body: stripMarkdown(parsed.body || ""),
    });
  }

  return results;
}

/**
 * Main generation function
 */
async function generateSearchIndex() {
  log.info("🔍 Generating search index...");

  try {
    const allItems = [];

    // Index posts
    const postsDir = join(projectRoot, "src", "content", "posts");
    if (existsSync(postsDir)) {
      const posts = generateSearchIndexForType(postsDir, "posts", "post");
      allItems.push(...posts);
      log.info(`📄 Indexed ${posts.length} posts`);
    }

    // Index pages
    const pagesDir = join(projectRoot, "src", "content", "pages");
    if (existsSync(pagesDir)) {
      const pages = generateSearchIndexForType(pagesDir, "pages", "page");
      allItems.push(...pages);
      log.info(`📄 Indexed ${pages.length} pages`);
    }

    // Index projects (if enabled)
    const projectsDir = join(projectRoot, "src", "content", "projects");
    if (existsSync(projectsDir)) {
      const projects = generateSearchIndexForType(projectsDir, "projects", "project");
      allItems.push(...projects);
      log.info(`📄 Indexed ${projects.length} projects`);
    }

    // Index docs
    const docsDir = join(projectRoot, "src", "content", "docs");
    if (existsSync(docsDir)) {
      const docs = generateSearchIndexForType(docsDir, "docs", "docs");
      allItems.push(...docs);
      log.info(`📄 Indexed ${docs.length} docs`);
    }

    // Write search index
    writeFileSync(OUTPUT_FILE, JSON.stringify(allItems));
    log.info(`✅ Search index generated with ${allItems.length} items`);
    log.info(`💾 Saved to: ${OUTPUT_FILE}`);
  } catch (error) {
    log.error("❌ Error generating search index:", error);
    process.exit(1);
  }
}

generateSearchIndex();