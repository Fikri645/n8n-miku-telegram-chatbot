// n8n Function node — Final all-in-one
// Input: $input.first().json.output

let raw = $input.first().json.output || '';
if (typeof raw !== 'string') raw = String(raw);

// === Config ===
const SAFE_LIMIT = 4000;

// === Helpers ===
function escapeHtml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// placeholder storage
const boldMap = [];
const headingMap = [];

// protect headings and bold placeholders BEFORE escaping
function protectHeadings(s) {
  return s.replace(/^[ \t]*#{1,6}\s*(.+)$/gmi, (m, p1) => {
    const id = headingMap.length;
    headingMap.push(p1.trim());
    return `__HEADING_PLACEHOLDER_${id}__\n\n`;
  });
}
function protectBold(s) {
  return s.replace(/\*\*(.+?)\*\*/gs, (m, p1) => {
    const id = boldMap.length;
    boldMap.push(p1);
    return `__BOLD_PLACEHOLDER_${id}__`;
  });
}

// restore placeholders into safe HTML (escape inner content)
function restoreBoldAndHeadings(text) {
  // headings first
  text = text.replace(/__HEADING_PLACEHOLDER_(\d+)__/g, (m, id) => {
    const idx = parseInt(id, 10);
    const content = typeof headingMap[idx] !== 'undefined' ? headingMap[idx] : '';
    return `<b>${escapeHtml(content)}</b>\n\n`;
  });
  // bold
  text = text.replace(/__BOLD_PLACEHOLDER_(\d+)__/g, (m, id) => {
    const idx = parseInt(id, 10);
    const content = typeof boldMap[idx] !== 'undefined' ? boldMap[idx] : '';
    return `<b>${escapeHtml(content)}</b>`;
  });
  return text;
}

// normalize punctuation a bit
raw = raw.replace(/\.!+/g, '!').replace(/([!?\.]){2,}/g, '$1');

// protect placeholders before escaping
raw = protectHeadings(raw);
raw = protectBold(raw);

// === Split into segments preserving fenced code blocks (capture optional language) ===
const codeBlockRegex = /```(\w+)?\n([\s\S]*?)```/g;
let segments = [];
let lastIndex = 0;
let m;
while ((m = codeBlockRegex.exec(raw)) !== null) {
  if (m.index > lastIndex) segments.push({ type: 'text', text: raw.slice(lastIndex, m.index) });
  segments.push({ type: 'code', lang: m[1] || '', rawCode: m[2] });
  lastIndex = codeBlockRegex.lastIndex;
}
if (lastIndex < raw.length) segments.push({ type: 'text', text: raw.slice(lastIndex) });

// === Escape segments: text -> HTML-escaped, code -> escaped code content ===
for (let seg of segments) {
  if (seg.type === 'text') {
    let t = seg.text;
    t = t.replace(/\n{3,}/g, '\n\n'); // collapse excessive newlines
    seg.text = escapeHtml(t);
  } else {
    const rc = (seg.rawCode || '').replace(/^\n+/, '').replace(/\n+$/, '');
    seg.escapedCode = escapeHtml(rc);
  }
}

// === Rebuild pieces (text & code HTML) ===
const pieces = [];
for (let seg of segments) {
  if (seg.type === 'text') {
    pieces.push({ type: 'text', text: seg.text });
  } else {
    const langAttr = seg.lang ? ` class="language-${escapeHtml(seg.lang)}"` : '';
    const codeHtml = `<pre><code${langAttr}>${seg.escapedCode}</code></pre>`;
    pieces.push({ type: 'code', html: codeHtml, rawCode: seg.rawCode || '', lang: seg.lang });
  }
}

// === Chunking: build chunks <= SAFE_LIMIT, avoid splitting inside code ===
const chunks = [];
let current = '';

function flushCurrent() {
  if (current.length > 0) {
    chunks.push(current);
    current = '';
  }
}

for (let p of pieces) {
  if (p.type === 'text') {
    if (current.length + p.text.length <= SAFE_LIMIT) {
      current += p.text;
    } else {
      // split by paragraphs safely
      if (p.text.length > SAFE_LIMIT) {
        const paras = p.text.split(/\n{2,}/);
        for (let i = 0; i < paras.length; i++) {
          const para = paras[i];
          const toAdd = para + (i < paras.length - 1 ? '\n\n' : '');
          if (current.length + toAdd.length <= SAFE_LIMIT) {
            current += toAdd;
          } else {
            flushCurrent();
            if (toAdd.length > SAFE_LIMIT) {
              // split by newline/space
              let remaining = toAdd;
              while (remaining.length > 0) {
                const take = Math.min(SAFE_LIMIT - current.length, remaining.length);
                let cut = remaining.lastIndexOf('\n', take);
                if (cut <= 0) cut = remaining.lastIndexOf(' ', take);
                if (cut <= 0) cut = take;
                current += remaining.slice(0, cut);
                remaining = remaining.slice(cut);
                if (remaining.length > 0) flushCurrent();
              }
              if (current.length + 2 <= SAFE_LIMIT) current += '\n\n';
            } else {
              current += toAdd;
            }
          }
        }
      } else {
        flushCurrent();
        current += p.text;
      }
    }
  } else {
    // code block
    const block = p.html;
    if (current.length + block.length <= SAFE_LIMIT) {
      current += block;
    } else {
      flushCurrent();
      if (block.length <= SAFE_LIMIT) {
        current += block;
      } else {
        // split big code by lines into multiple <pre><code> blocks
        const lines = (p.rawCode || '').split('\n');
        let buf = [];
        let lenSoFar = 0;
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const addLen = line.length + 1;
          if (lenSoFar + addLen > SAFE_LIMIT - 120 && buf.length > 0) {
            const blockHtml = `<pre><code${p.lang ? ` class="language-${escapeHtml(p.lang)}"` : ''}>${escapeHtml(buf.join('\n'))}</code></pre>`;
            if (blockHtml.length <= SAFE_LIMIT) {
              chunks.push(blockHtml);
            } else {
              // fallback: hard-slice escaped code
              const rawEsc = escapeHtml(buf.join('\n'));
              let s = 0;
              while (s < rawEsc.length) {
                const piece = rawEsc.slice(s, s + SAFE_LIMIT - 120);
                chunks.push(`<pre><code${p.lang ? ` class="language-${escapeHtml(p.lang)}"` : ''}>${piece}</code></pre>`);
                s += SAFE_LIMIT - 120;
              }
            }
            buf = [];
            lenSoFar = 0;
          }
          buf.push(line);
          lenSoFar += addLen;
        }
        if (buf.length > 0) {
          const blockHtml = `<pre><code${p.lang ? ` class="language-${escapeHtml(p.lang)}"` : ''}>${escapeHtml(buf.join('\n'))}</code></pre>`;
          chunks.push(blockHtml);
        }
      }
    }
  }
}
flushCurrent();
if (chunks.length === 0) chunks.push('');

// === Transform lists: replace asterisk bullets with '• <b>Label:</b> desc' (ONLY outside code) ===
function transformAsteriskListsInChunks(chunksArr) {
  const CODE_PLACEHOLDER = '___CODEBLOCK___';
  return chunksArr.map(chunk => {
    // mask code blocks
    const codeBlocks = [];
    const masked = chunk.replace(/<pre><code(?:\s+class="[^"]*")?>[\s\S]*?<\/code><\/pre>/g, function(m) {
      const id = codeBlocks.length;
      codeBlocks.push(m);
      return CODE_PLACEHOLDER + id + CODE_PLACEHOLDER;
    });

    // transform list lines (multiline)
    let transformed = masked.replace(/^[ \t]*[\*\-]\s*(\*\*(.+?)\*\*[:\s]*)?(.*)$/gmi, function(_, boldPart, boldLabel, rest) {
      if (typeof boldLabel !== 'undefined' && boldLabel !== null) {
        const label = boldLabel.trim();
        const desc = (rest || '').trim();
        if (desc.length > 0) return `• <b>${label}:</b> ${desc}`;
        return `• <b>${label}</b>`;
      } else {
        const desc = (rest || '').trim();
        return desc.length > 0 ? `• ${desc}` : '•';
      }
    });

    // also transform cases like "**Label:** description" (no leading asterisk)
    transformed = transformed.replace(/^\s*\*\*(.+?)\*\*[:\s]+\s*(.+)$/gmi, function(_, label, desc) {
      return `• <b>${label.trim()}:</b> ${desc.trim()}`;
    });

    // restore code blocks
    const restored = transformed.replace(new RegExp(CODE_PLACEHOLDER + '(\\d+)' + CODE_PLACEHOLDER, 'g'), function(_, idx) {
      return codeBlocks[parseInt(idx, 10)] || '';
    });

    return restored;
  });
}

let transformedChunks = transformAsteriskListsInChunks(chunks);

// === IMPORTANT: restore placeholders (headings & bold) ONLY outside code blocks ===
const CODE_PLACEHOLDER = '___CODEBLOCK___';
for (let i = 0; i < transformedChunks.length; i++) {
  const text = transformedChunks[i];
  const codeBlocks = [];
  const masked = text.replace(/<pre><code(?:\s+class="[^"]*")?>[\s\S]*?<\/code><\/pre>/g, function(m) {
    const id = codeBlocks.length;
    codeBlocks.push(m);
    return CODE_PLACEHOLDER + id + CODE_PLACEHOLDER;
  });

  // restore placeholders on masked (non-code) content
  let restored = restoreBoldAndHeadings(masked);

  // put code blocks back
  restored = restored.replace(new RegExp(CODE_PLACEHOLDER + '(\\d+)' + CODE_PLACEHOLDER, 'g'), function(_, idx) {
    return codeBlocks[parseInt(idx, 10)] || '';
  });

  // collapse excessive blank lines
  restored = restored.replace(/\n{3,}/g, '\n\n');

  transformedChunks[i] = restored;
}

// Optional numbering header (1/N)
if (transformedChunks.length > 1) {
  for (let i = 0; i < transformedChunks.length; i++) {
    transformedChunks[i] = `<b>(${i+1}/${transformedChunks.length})</b>\n\n` + transformedChunks[i];
  }
}

// Return items array for Telegram node (use {{$json["text"]}})
const output = transformedChunks.map(c => ({ json: { text: c } }));
return output;
