<script setup lang="ts">
import { computed, h, type VNode } from 'vue';

/**
 * A small Markdown subset rendered as Vue nodes, never as HTML: paragraphs, headings, lists,
 * code, bold and italics. Links stay plain text. Model text can look rich but cannot inject
 * buttons, forms or anything that acts.
 */
const props = defineProps<{ text: string }>();

type Block =
  | { kind: 'p' | 'h'; text: string }
  | { kind: 'ul' | 'ol'; items: string[] }
  | { kind: 'code'; text: string };

const blocks = computed(() => parseBlocks(props.text));

function parseBlocks(source: string): Block[] {
  const result: Block[] = [];
  const lines = source.replace(/\r/g, '').split('\n');
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (line.startsWith('```')) {
      const code: string[] = [];
      index++;
      while (index < lines.length && !(lines[index] ?? '').startsWith('```')) {
        code.push(lines[index] ?? '');
        index++;
      }
      result.push({ kind: 'code', text: code.join('\n') });
      index++;
    } else if (/^#{1,4}\s/.test(line)) {
      result.push({ kind: 'h', text: line.replace(/^#+\s/, '') });
      index++;
    } else if (/^\s*([-*•]|\d+[.)])\s/.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: string[] = [];
      while (index < lines.length && /^\s*([-*•]|\d+[.)])\s/.test(lines[index] ?? '')) {
        items.push((lines[index] ?? '').replace(/^\s*([-*•]|\d+[.)])\s/, ''));
        index++;
      }
      result.push({ kind: ordered ? 'ol' : 'ul', items });
    } else if (line.trim() === '') {
      index++;
    } else {
      const paragraph: string[] = [];
      while (
        index < lines.length &&
        (lines[index] ?? '').trim() !== '' &&
        !isSpecial(lines[index] ?? '')
      ) {
        paragraph.push(lines[index] ?? '');
        index++;
      }
      result.push({ kind: 'p', text: paragraph.join('\n') });
    }
  }
  return result;
}

function isSpecial(line: string): boolean {
  return line.startsWith('```') || /^#{1,4}\s/.test(line) || /^\s*([-*•]|\d+[.)])\s/.test(line);
}

/** `code`, **bold** and *italic* as nodes; everything else is text. */
function inline(text: string): (VNode | string)[] {
  const parts: (VNode | string)[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const token = match[0];
    const start = match.index;
    if (start > last) parts.push(text.slice(last, start));
    if (token.startsWith('`')) parts.push(h('code', token.slice(1, -1)));
    else if (token.startsWith('**')) parts.push(h('strong', token.slice(2, -2)));
    else parts.push(h('em', token.slice(1, -1)));
    last = start + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function render(block: Block): VNode {
  switch (block.kind) {
    case 'p':
      return h('p', inline(block.text));
    case 'h':
      return h('h4', inline(block.text));
    case 'code':
      return h('pre', h('code', block.text));
    case 'ul':
    case 'ol':
      return h(
        block.kind,
        block.items.map((item) => h('li', inline(item))),
      );
  }
}

const Rendered = () => h('div', { class: 'markdown' }, blocks.value.map(render));
</script>

<template>
  <Rendered />
</template>

<style scoped>
.markdown :deep(p),
.markdown :deep(ul),
.markdown :deep(ol),
.markdown :deep(pre),
.markdown :deep(h4) {
  margin: 0 0 var(--space-2);
}

.markdown :deep(:last-child) {
  margin-bottom: 0;
}

.markdown :deep(p) {
  white-space: pre-wrap;
}

.markdown :deep(ul),
.markdown :deep(ol) {
  padding-left: 20px;
}

.markdown :deep(code) {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--surface-2);
}

.markdown :deep(pre) {
  padding: var(--space-3);
  border-radius: var(--radius-s);
  background: var(--surface-2);
  overflow-x: auto;
}

.markdown :deep(pre code) {
  padding: 0;
  background: none;
}
</style>
