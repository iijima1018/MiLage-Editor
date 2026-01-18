// Utility helpers for Markdown/HTML conversions and slide line calculations.
// These were extracted from melage-editor to keep the main component lean.

// ==================== Markdown ⇄ HTML ====================

const splitMarkdownSlides = (markdown: any): string[] => {
  const source = typeof markdown === 'string' ? markdown : '';
  if (!source) return [''];
  const lines = source.split(/\r?\n/);
  const slides: string[] = [];
  let current: string[] = [];
  lines.forEach((line) => {
    if (line.trim() === '---') {
      slides.push(current.join('\n'));
      current = [];
      return;
    }
    current.push(line);
  });
  slides.push(current.join('\n'));
  return slides;
};

export const parseMarkdown = (markdown: any) => {
  return splitMarkdownSlides(markdown).map((slideContent: any, index: any) => {
    const raw = slideContent;
    
    // インデントコメントを抽出してマッピングを作成
    // 形式: <!-- indent:XXpx --> (次の行に適用)
    const indentMap = new Map<number, number>();
    const linesWithIndent = raw.split('\n');
    // インデントコメント行を除外したインデックスマッピングを作成
    let adjustedIdx = 0;
    const originalToAdjusted = new Map<number, number>();
    linesWithIndent.forEach((line: string, idx: number) => {
      const indentMatch = line.match(/<!--\s*indent:(\d+)px\s*-->/);
      if (indentMatch) {
        // 次の行にインデントを適用（調整後のインデックスで）
        if (idx + 1 < linesWithIndent.length) {
          // 次の非コメント行のインデックスを計算
          let nextNonCommentIdx = idx + 1;
          while (nextNonCommentIdx < linesWithIndent.length && /<!--\s*indent:\d+px\s*-->/.test(linesWithIndent[nextNonCommentIdx])) {
            nextNonCommentIdx++;
          }
          if (nextNonCommentIdx < linesWithIndent.length) {
            indentMap.set(adjustedIdx, parseInt(indentMatch[1], 10));
          }
        }
        // インデントコメント行はスキップ
      } else {
        originalToAdjusted.set(idx, adjustedIdx);
        adjustedIdx++;
      }
    });
    
    // 各行を個別に処理して、適切なHTMLタグに変換（インデントコメント行を除外）
    const lines = raw.split('\n').filter((line: string) => !/<!--\s*indent:\d+px\s*-->/.test(line));
    const processedLines = lines.map((line: string, lineIdx: number) => {
      // 空行はそのまま保持
      if (line.trim() === '') return '';
      
      // この行に適用するインデント値を取得
      const indentPx = indentMap.get(lineIdx) || 0;
      const indentAttr = indentPx > 0 ? ` data-melage-indent="${indentPx}" style="margin-left:${indentPx}px"` : '';
      
      let processed = line
        .replace(/\*\*(.+?)\*\*/g, '<strong class="font-bold">$1</strong>')
        .replace(/\*(.+?)\*/g, '<em class="italic">$1</em>');
      
      // 見出し
      if (/^# (.+)$/.test(processed)) {
        return processed.replace(/^# (.+)$/, `<h1 class="text-4xl font-bold mb-4 text-blue-800"${indentAttr}>$1</h1>`);
      }
      if (/^## (.+)$/.test(processed)) {
        return processed.replace(/^## (.+)$/, `<h2 class="text-3xl font-semibold mb-3 text-blue-700"${indentAttr}>$1</h2>`);
      }
      if (/^### (.+)$/.test(processed)) {
        return processed.replace(/^### (.+)$/, `<h3 class="text-2xl font-medium mb-2 text-blue-600"${indentAttr}>$1</h3>`);
      }
      
      // 順序付きリスト（括弧）
      if (/^(\d+)\)\s+(.+)$/.test(processed)) {
        return processed.replace(/^(\d+)\)\s+(.+)$/, (_m: string, num: string, txt: string) => {
          return `<li class="mb-1 ordered-paren" data-melage-order="${num}" value="${num}"${indentAttr}>${num}) ${txt}</li>`;
        });
      }
      
      // 順序付きリスト（ドット）
      if (/^(\d+)\.\s+(.+)$/.test(processed)) {
        return processed.replace(/^(\d+)\.\s+(.+)$/, (_m: string, num: string, txt: string) => {
          return `<li class="mb-1 ordered-dot" data-melage-order="${num}" value="${num}"${indentAttr}>${txt}</li>`;
        });
      }
      
      // 順序なしリスト
      if (/^\*\s*(.*)$/.test(processed)) {
        return processed.replace(/^\*\s*(.*)$/, `<li class="asterisk-item" style="list-style-type:circle"${indentAttr ? indentAttr.replace('style="', 'style="list-style-type:circle;') : ''}>$1</li>`);
      }
      if (/^\+\s(.+)$/.test(processed)) {
        const plusIndentStyle = indentPx > 0 ? ` data-melage-indent="${indentPx}" style="list-style-type:square;margin-left:${indentPx}px"` : ' style="list-style-type:square"';
        return processed.replace(/^\+\s(.+)$/, `<li class="plus-item"${plusIndentStyle}>$1</li>`);
      }
      if (/^-\s\[\s?\]\s(.+)$/.test(processed)) {
        // Checkbox unchecked
        const checkboxIndentAttr = indentPx > 0 ? ` data-melage-indent="${indentPx}" style="margin-left:${indentPx}px"` : '';
        return processed.replace(/^-\s\[\s?\]\s(.+)$/, `<li class="checkbox-item"${checkboxIndentAttr}><input type="checkbox" disabled style="margin-left:-0.5rem;margin-right:0.25rem" /> <span>$1</span></li>`);
      }
      if (/^-\s\[x\]\s(.+)$/i.test(processed)) {
        // Checkbox checked
        const checkboxIndentAttr = indentPx > 0 ? ` data-melage-indent="${indentPx}" style="margin-left:${indentPx}px"` : '';
        return processed.replace(/^-\s\[x\]\s(.+)$/i, `<li class="checkbox-item"${checkboxIndentAttr}><input type="checkbox" checked disabled style="margin-left:-0.5rem;margin-right:0.25rem" /> <span>$1</span></li>`);
      }
      if (/^-(\s?)(.+)$/.test(processed)) {
        return processed.replace(/^-(\s?)(.+)$/, (_m: string, maybeSpace: string, txt: string) => {
          if (maybeSpace === '') {
            const dashIndentStyle = indentPx > 0 ? ` data-melage-indent="${indentPx}" style="list-style-type:&quot;-&quot;;margin-left:${indentPx}px"` : ' style="list-style-type:&quot;-&quot;"';
            return `<li data-melage-nospace="1"${dashIndentStyle}>${txt}</li>`;
          }
          const discIndentStyle = indentPx > 0 ? ` data-melage-indent="${indentPx}" style="list-style-type:disc;margin-left:${indentPx}px"` : ' style="list-style-type:disc"';
          return `<li${discIndentStyle}>${txt}</li>`;
        });
      }
      
      // 画像
      if (/!\[([^\]]*)\]\(([^)]+)\)/.test(processed)) {
        return processed.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m: string, alt: string, url: string) => {
          const safeUrl = url || '';
          const safeAlt = (alt || '').replace(/"/g, '&quot;');
          return `<img src="${safeUrl}" alt="${safeAlt}" style="width:40%; max-width:40%; height:auto; max-height:40vh;" />`;
        });
      }
      
      // Shape placeholder - process and convert to div
      if (/<!--\s*shape\s+/.test(processed)) {
        return processed.replace(/<!--\s*shape\s+([^>]+?)\s*-->/g, (_m: string, attrStr: string) => {
          try {
            const attrs: Record<string,string> = {};
            attrStr.trim().split(/\s+/).forEach(pair => {
              const eq = pair.indexOf('=');
              if (eq === -1) return;
              const k = pair.substring(0, eq);
              let v = pair.substring(eq + 1);
              if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith('\'') && v.endsWith('\''))) {
                v = v.substring(1, v.length - 1);
              }
              try { v = decodeURIComponent(v); } catch (e) {}
              attrs[k] = v;
            });

            const id = attrs.id || `shape_${Date.now()}`;
            const type = (attrs.type || 'rectangle').toLowerCase();
            const w = attrs.w || attrs.width || '160';
            const h = attrs.h || attrs.height || '100';
            const x = attrs.x || '0';
            const y = attrs.y || '0';
            const fill = attrs.fill || '#e5e7eb';
            const stroke = attrs.stroke || '#374151';
            const sw = attrs.sw || '';
            const text = attrs.text || '';
            const x1 = attrs.x1 != null ? attrs.x1 : '8';
            const y1 = attrs.y1 != null ? attrs.y1 : String(Math.max(0, Number(h) - 8));
            const x2 = attrs.x2 != null ? attrs.x2 : String(Math.max(0, Number(w) - 8));
            const y2 = attrs.y2 != null ? attrs.y2 : '8';

            let svg = '';
            if (type === 'circle') {
              svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><circle cx="${Number(w)/2}" cy="${Number(h)/2}" r="${Math.max(0, Math.min(Number(w),Number(h))/2 - 8)}" fill="${fill}" stroke="${stroke}"/><text x="${Number(w)/2}" y="${Number(h)/2}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text">${text}</text></svg>`;
            } else if (type === 'triangle') {
              svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><polygon points="${Number(w)/2},12 ${Number(w)-12},${Number(h)-12} 12,${Number(h)-12}" fill="${fill}" stroke="${stroke}"/><text x="${Number(w)/2}" y="${Number(h)/2 + 10}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text">${text}</text></svg>`;
            } else if (type === 'line') {
              const swVal = sw || '3';
              const tx = (Number(x1) + Number(x2)) / 2;
              const ty = (Number(y1) + Number(y2)) / 2;
              svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${swVal}"/><text x="${tx}" y="${ty}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text">${text}</text></svg>`;
            } else {
              svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" fill="${fill}" stroke="${stroke}"/><text x="${Number(w)/2}" y="${Number(h)/2}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text">${text}</text></svg>`;
            }

            const transformStyle = (x !== '0' || y !== '0') ? `transform:translate(${x}px, ${y}px);` : '';
            return `<div class="shape" data-shape-id="${id}" style="position:absolute;left:0;top:0;cursor:move;z-index:1;${transformStyle}">${svg}</div>`;
          } catch (e) {
            return '';
          }
        });
      }
      
      // 通常のテキスト行は段落に
      const pIndentAttr = indentPx > 0 ? ` data-melage-indent="${indentPx}" style="margin-left:${indentPx}px"` : '';
      return `<p class="mb-0"${pIndentAttr}>${processed}</p>`;
    });
    
    // 空行で区切られたグループに分割
    let html = '';
    let currentGroup: string[] = [];
    
    processedLines.forEach((line, idx) => {
      if (line === '') {
        // 空行に遭遇したらグループを処理
        if (currentGroup.length > 0) {
          html += processGroup(currentGroup);
          currentGroup = [];
          // 次の行がある場合は空行マーカーを追加
          if (idx < processedLines.length - 1 && processedLines[idx + 1] !== '') {
            html += '<div class="slide-blank" data-melage-blank style="height:1.5em;"></div>';
          }
        }
      } else {
        currentGroup.push(line);
      }
    });
    
    // 最後のグループを処理
    if (currentGroup.length > 0) {
      html += processGroup(currentGroup);
    }
    
    // 連続する <li> 要素を適切に <ul> または <ol> でラップ
    function processGroup(group: string[]): string {
      const content = group.join('\n');

      if (/<li\b/.test(content)) {
        const liSequenceRegex = /((?:<li\b[\s\S]*?<\/li>\s*)+)/g;
        return content.replace(liSequenceRegex, (match: string) => {
          const liRegex = /<li[\s\S]*?<\/li>\s*/g;
          const liMatches = match.match(liRegex);
          if (!liMatches) return match;

          const determineType = (li: string) => {
            if (li.indexOf('ordered-dot') !== -1) return 'ordered-dot';
            if (li.indexOf('ordered-paren') !== -1) return 'ordered-paren';
            if (li.indexOf('checkbox-item') !== -1 || /input[^>]+type="checkbox"/i.test(li)) return 'checkbox';
            if (li.indexOf('asterisk-item') !== -1 || /list-style-type:\s*circle/i.test(li)) return 'asterisk';
            if (li.indexOf('plus-item') !== -1 || /list-style-type:\s*square/i.test(li)) return 'plus';
            if (li.indexOf('data-melage-nospace') !== -1 || /list-style-type:\s*&quot;-&quot;/i.test(li) || /list-style-type:\s*"-"/i.test(li)) return 'dash';
            if (/list-style-type:\s*decimal/i.test(li)) return 'ordered-dot';
            return 'disc';
          };

          const extractOrderValue = (li: string) => {
            const orderMatch = li.match(/data-melage-order\s*=\s*"(\d+)"/i) || li.match(/data-melage-order\s*=\s*'(\d+)'/i) || li.match(/data-melage-order\s*=\s*(\d+)/i);
            const valueMatch = li.match(/\bvalue\s*=\s*"(\d+)"/i) || li.match(/\bvalue\s*=\s*'(\d+)'/i) || li.match(/\bvalue\s*=\s*(\d+)/i);
            const raw = orderMatch ? orderMatch[1] : valueMatch ? valueMatch[1] : null;
            if (!raw) return null;
            const val = parseInt(raw, 10);
            return Number.isNaN(val) ? null : val;
          };

          const wrapGroupByType = (group: { type: string; items: string[]; start?: number | null }) => {
            const { type, items, start } = group;
            const body = items.join('');
            const startAttr = typeof start === 'number' && !Number.isNaN(start) ? ` start="${start}"` : '';
            switch (type) {
              case 'ordered-dot':
                return `<ol style="list-style-type:decimal;margin:0;padding-left:0.5rem;list-style-position:inside;box-sizing:border-box" class="list-decimal"${startAttr}>${body}</ol>`;
              case 'ordered-paren':
                return `<ol style="list-style-type:none;margin:0;padding-left:0.5rem;list-style-position:inside;box-sizing:border-box">${body}</ol>`;
              case 'checkbox':
                return `<ul style="list-style-type:none;margin:0;padding-left:0.5rem;list-style-position:inside;box-sizing:border-box" class="list-checkbox">${body}</ul>`;
              case 'asterisk':
                return `<ul style="list-style-type:circle;margin:0;padding-left:0.5rem;list-style-position:inside;box-sizing:border-box" class="list-asterisk">${body}</ul>`;
              case 'plus':
                return `<ul style="list-style-type:square;margin:0;padding-left:0.5rem;list-style-position:inside;box-sizing:border-box" class="list-plus">${body}</ul>`;
              case 'dash':
                return `<ul style="list-style-type:"-";margin:0;padding-left:0.5rem;list-style-position:inside;box-sizing:border-box" class="list-dash">${body}</ul>`;
              case 'disc':
              default:
                return `<ul style="list-style-type:disc;margin:0;padding-left:0.5rem;list-style-position:inside;box-sizing:border-box" class="list-disc">${body}</ul>`;
            }
          };

          const groups: { type: string; items: string[]; start?: number | null }[] = [];
          liMatches.forEach((li) => {
            const type = determineType(li);
            const orderValue = extractOrderValue(li);
            const lastGroup = groups[groups.length - 1];
            if (!lastGroup || lastGroup.type !== type) {
              groups.push({ type, items: [li], start: orderValue });
            } else {
              lastGroup.items.push(li);
            }
          });

          return groups.map((group) => wrapGroupByType(group)).join('');
        });
      }

      return content;
    }

    return {
      id: index,
      content: raw,
      html: `<div class="slide-content h-full" style="padding-left:0rem; box-sizing:border-box; position: relative;">${html}</div>`
    };
  });
};

export const htmlToMarkdown = (html: string) => {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html').body.firstElementChild as HTMLElement;

    const slideContent = doc.querySelector('.slide-content');
    const rootElement = slideContent || doc;
    removeEmptyBlocksAdjacentToLists(rootElement as HTMLElement | null);

    const convertNode = (node: Node): string => {
      if (!node) return '';
      if (node.nodeType === Node.TEXT_NODE) {
        let txt = node.nodeValue || '';
        txt = txt.replace(/\r\n?/g, '\n');
        if (/^\s*$/.test(txt)) return '';
        txt = txt.replace(/[ \t]+/g, ' ');
        txt = txt.replace(/[ \t]*\n[ \t]*/g, '\n');
        return txt;
      }
      if ((node as HTMLElement).nodeType !== Node.ELEMENT_NODE) return '';
      const el = node as HTMLElement;
      const tag = (el.tagName || '').toLowerCase();

      if (tag === 'br') return '\n';
      if ((el.getAttribute && el.getAttribute('data-melage-blank') != null) || (el.classList && el.classList.contains('slide-blank'))) {
        return '';
      }
      // 見出しタグのインデント情報
      const getIndentPrefix = (element: HTMLElement) => {
        const indentAttr = element.getAttribute('data-melage-indent');
        const indentPx = indentAttr ? parseInt(indentAttr, 10) : 0;
        return indentPx > 0 ? `<!-- indent:${indentPx}px -->\n` : '';
      };
      if (tag === 'h1') return getIndentPrefix(el) + '# ' + Array.from(el.childNodes).map(convertNode).join('');
      if (tag === 'h2') return getIndentPrefix(el) + '## ' + Array.from(el.childNodes).map(convertNode).join('');
      if (tag === 'h3') return getIndentPrefix(el) + '### ' + Array.from(el.childNodes).map(convertNode).join('');
      if (tag === 'strong' || tag === 'b') return '**' + Array.from(el.childNodes).map(convertNode).join('') + '**';
      if (tag === 'em' || tag === 'i') return '*' + Array.from(el.childNodes).map(convertNode).join('') + '*';
      if (tag === 'img') {
        const src = el.getAttribute('src') || '';
        const alt = el.getAttribute('alt') || '';
        return `![${alt}](${src})`;
      }

      if (el.classList && el.classList.contains('shape')) {
        const svg = el.tagName.toLowerCase() === 'svg' ? el as unknown as SVGElement : el.querySelector('svg');
        const id = el.getAttribute('data-shape-id') || `shape_${Date.now()}`;
        let type = 'rectangle';
        let w = '';
        let h = '';
        let fill = '';
        let stroke = '';
        let sw = '';
        let x = '0';
        let y = '0';
        let text = '';
        const transform = (el as HTMLElement).style.transform || '';
        const translateMatch = transform.match(/translate\(([^,]+)px,\s*([^)]+)px\)/);
        if (translateMatch) {
          x = translateMatch[1];
          y = translateMatch[2];
        }
        if (svg) {
          const s = svg as SVGElement;
          w = s.getAttribute('width') || s.getAttribute('viewBox')?.split(' ')[2] || '';
          h = s.getAttribute('height') || s.getAttribute('viewBox')?.split(' ')[3] || '';
          if (s.querySelector('circle')) type = 'circle';
          else if (s.querySelector('polygon')) type = 'triangle';
          else if (s.querySelector('line')) type = 'line';
          else type = 'rectangle';
          const shapeEl = (s.querySelector('rect, circle, polygon, line') || s) as SVGElement | null;
          if (shapeEl) {
            fill = shapeEl.getAttribute('fill') || '';
            stroke = shapeEl.getAttribute('stroke') || '';
          }
          if (type === 'line') {
            const ln = s.querySelector('line');
            sw = (ln && ln.getAttribute('stroke-width')) || '';
          }
          const textEl = s.querySelector('.shape-text');
          if (textEl) {
            text = textEl.textContent || '';
          }
        }
        let extra = '';
        if (type === 'line' && svg) {
          const ln = (svg as SVGElement).querySelector('line');
          if (ln) {
            const x1 = ln.getAttribute('x1') || '8';
            const y1 = ln.getAttribute('y1') || String(Math.max(0, (parseFloat(h||'0')||0) - 8));
            const x2 = ln.getAttribute('x2') || String(Math.max(0, (parseFloat(w||'0')||0) - 8));
            const y2 = ln.getAttribute('y2') || '8';
            extra = ` x1=${encodeURIComponent(x1)} y1=${encodeURIComponent(y1)} x2=${encodeURIComponent(x2)} y2=${encodeURIComponent(y2)}`;
          }
        }
        const ph = `<!--shape id=${id} type=${type} w=${w} h=${h} x=${x} y=${y} fill=${encodeURIComponent(fill||'')} stroke=${encodeURIComponent(stroke||'')} sw=${encodeURIComponent(sw||'')} text=${encodeURIComponent(text)}${extra}-->`;
        return ph;
      }

      if (tag === 'ul') {
        const items: string[] = [];
        const trailing: string[] = [];
        const ulStyleAttr = el.getAttribute('style') || '';
        const ulClassAttr = el.getAttribute('class') || '';
        const isDashList = ulStyleAttr.includes('list-style-type:"-"') || ulStyleAttr.includes('list-style-type: "-"') || ulClassAttr.includes('list-dash');
        const isAsteriskList = ulClassAttr.includes('list-asterisk') || ulStyleAttr.includes('list-style-type: circle') || ulStyleAttr.includes('list-style-type:circle');
        const isPlusList = ulClassAttr.includes('list-plus') || ulStyleAttr.includes('list-style-type: square') || ulStyleAttr.includes('list-style-type:square');
        const isCheckboxList = ulClassAttr.includes('list-checkbox');
        
        // インデント値を取得
        const indentAttr = el.getAttribute('data-melage-indent');
        const indentPx = indentAttr ? parseInt(indentAttr, 10) : 0;
        const indentPrefix = indentPx > 0 ? `<!-- indent:${indentPx}px -->\n` : '';
        
        Array.from(el.children).forEach(li => {
          const node = li as HTMLElement;
          const itemParts: string[] = [];
          const afterParts: string[] = [];
          let inAfter = false;
          
          const isCheckboxItem = node.classList && node.classList.contains('checkbox-item');
          const checkbox = node.querySelector('input[type="checkbox"]');
          
          // li要素のインデント値を取得
          const liIndentAttr = node.getAttribute('data-melage-indent');
          const liIndentPx = liIndentAttr ? parseInt(liIndentAttr, 10) : 0;
          const liIndentPrefix = liIndentPx > 0 ? `<!-- indent:${liIndentPx}px -->\n` : '';
          
          Array.from(li.childNodes).forEach(child => {
            const isBlockEl = child.nodeType === Node.ELEMENT_NODE && /^(div|p|section|h1|h2|h3|h4|h5|h6|ul|ol)$/i.test((child as Element).tagName || '');
            if (inAfter || (isBlockEl && itemParts.length > 0)) {
              inAfter = true;
              afterParts.push(convertNode(child));
            } else {
              if (child.nodeType === Node.ELEMENT_NODE && (child as Element).tagName.toLowerCase() === 'input') {
                // skip input
              } else {
                itemParts.push(convertNode(child));
              }
            }
          });
          const text = itemParts.join('').trim();
          
          if (isCheckboxList || isCheckboxItem || checkbox) {
            const checked = checkbox && (checkbox as HTMLInputElement).checked;
            items.push(liIndentPrefix + (checked ? '- [x] ' + text : '- [ ] ' + text));
          } else if (isAsteriskList) {
            items.push(liIndentPrefix + '* ' + text);
          } else if (isPlusList) {
            items.push(liIndentPrefix + '+ ' + text);
          } else {
            const liStyleAttr = node.getAttribute('style') || '';
            const hasLiDashStyle = liStyleAttr.includes('list-style-type:"-"') || liStyleAttr.includes('list-style-type: "-"');
            const hasDataAttr = node.getAttribute && node.getAttribute('data-melage-nospace') != null;
            
            if (isDashList || hasDataAttr || hasLiDashStyle) {
              items.push(liIndentPrefix + '-' + text);
            } else {
              items.push(liIndentPrefix + '- ' + text);
            }
          }
          const afterStr = afterParts.join('').trim();
          if (afterStr) trailing.push(afterStr);
        });
        // インデントプレフィックスを含むアイテムを正しく結合
        const listMd = items.map(item => item.trimEnd()).join('\n');
        const trailingMd = trailing.join('\n');
        return trailingMd ? `${indentPrefix}${listMd}\n${trailingMd}` : `${indentPrefix}${listMd}`;
      }
      if (tag === 'ol') {
        const items: string[] = [];
        const trailing: string[] = [];
        const startAttr = parseInt(el.getAttribute('start') || '1', 10);
        let counter = Number.isNaN(startAttr) ? 1 : startAttr;
        
        // インデント値を取得
        const indentAttr = el.getAttribute('data-melage-indent');
        const indentPx = indentAttr ? parseInt(indentAttr, 10) : 0;
        const indentPrefix = indentPx > 0 ? `<!-- indent:${indentPx}px -->\n` : '';
        
        Array.from(el.children).forEach((li) => {
          const node = li as HTMLElement;
          const itemParts: string[] = [];
          const afterParts: string[] = [];
          let inAfter = false;
          
          // li要素のインデント値を取得
          const liIndentAttr = node.getAttribute('data-melage-indent');
          const liIndentPx = liIndentAttr ? parseInt(liIndentAttr, 10) : 0;
          const liIndentPrefix = liIndentPx > 0 ? `<!-- indent:${liIndentPx}px -->\n` : '';
          
          Array.from(li.childNodes).forEach(child => {
            const isBlockEl = child.nodeType === Node.ELEMENT_NODE && /^(div|p|section|h1|h2|h3|h4|h5|h6|ul|ol)$/i.test((child as Element).tagName || '');
            if (inAfter || (isBlockEl && itemParts.length > 0)) {
              inAfter = true;
              afterParts.push(convertNode(child));
            } else {
              itemParts.push(convertNode(child));
            }
          });
          const isParenItem = node.classList?.contains('ordered-paren');
          const attrVal = node.getAttribute('data-melage-order');
          const valueAttr = node.getAttribute('value');
          const explicitFromData = attrVal ? parseInt(attrVal, 10) : NaN;
          const explicitFromValue = Number.isNaN(explicitFromData) && valueAttr ? parseInt(valueAttr, 10) : NaN;
          const resolvedExplicit = Number.isNaN(explicitFromData) ? explicitFromValue : explicitFromData;
          const orderNumber = Number.isNaN(resolvedExplicit) ? counter : resolvedExplicit;
          const rawText = itemParts.join('').trim();
          const text = isParenItem ? rawText.replace(/^\d+\)\s*/, '') : rawText;
          const marker = isParenItem ? `${orderNumber})` : `${orderNumber}.`;
          items.push(liIndentPrefix + `${marker} ${text}`.trim());
          const afterStr = afterParts.join('').trim();
          if (afterStr) trailing.push(afterStr);
          counter = orderNumber + 1;
        });
        // インデントプレフィックスを含むアイテムを正しく結合
        const listMd = items.map(item => item.trimEnd()).join('\n');
        const trailingMd = trailing.join('\n');
        return trailingMd ? `${indentPrefix}${listMd}\n${trailingMd}` : `${indentPrefix}${listMd}`;
      }

      if (tag === 'p') {
        // pタグのインデント情報も保存
        const indentAttr = el.getAttribute('data-melage-indent');
        const indentPx = indentAttr ? parseInt(indentAttr, 10) : 0;
        const indentPrefix = indentPx > 0 ? `<!-- indent:${indentPx}px -->\n` : '';
        const inner = Array.from(el.childNodes).map(convertNode).join('');
        if (inner.trim() === '') return '';
        return indentPrefix + inner;
      }
      if (tag === 'div' || tag === 'section') {
        const segments: string[] = [];
        let inlineBuf: string[] = [];
        const flushInline = () => {
          const txt = inlineBuf.join('');
          if (txt.trim() !== '') segments.push(txt.trim());
          inlineBuf = [];
        };
        const isBlockTag = (tn: string) => /^(ul|ol|p|div|section|h1|h2|h3|h4|h5|h6)$/i.test(tn);

        Array.from(el.childNodes).forEach(child => {
          if (child.nodeType === Node.ELEMENT_NODE) {
            const ctag = ((child as Element).tagName || '').toLowerCase();
            if (isBlockTag(ctag)) {
              flushInline();
              const blockStr = convertNode(child);
              if (blockStr !== '') {
                segments.push(blockStr);
              }
              // 空のブロックは無視（余分な空行を防ぐ）
              return;
            }
          }
          inlineBuf.push(convertNode(child));
        });
        flushInline();
        if (segments.length === 0) return '';
        let joined = segments.join('\n');
        joined = joined.replace(/\n{3,}/g, '\n\n');
        return joined;
      }

      return Array.from(el.childNodes).map(convertNode).join('');
    };

    const parts = Array.from(rootElement.childNodes)
      .filter(node => {
        if (node.nodeType === Node.ELEMENT_NODE) return true;
        if (node.nodeType === Node.TEXT_NODE) {
          const txt = node.nodeValue || '';
          return !/^\s*$/.test(txt);
        }
        return true;
      })
      .map(convertNode);
  
    const filtered = parts.filter((p) => {
      const str = String(p);
      if (!/^\s*$/.test(str)) return true;
      if (str === '') return true;
      return false;
    });
    
    const normalized: string[] = [];
    for (let i = 0; i < filtered.length; i++) {
      const cur = filtered[i];
      if (cur === '') {
        if (normalized.length === 0 || normalized[normalized.length - 1] !== '') {
          normalized.push('');
        }
      } else {
        normalized.push(cur);
      }
    }
    const isBlankSegment = (segment: string) => segment === '' || /^\s*$/.test(segment);

    while (normalized.length > 0 && isBlankSegment(normalized[0])) {
      normalized.shift();
    }

    const getListSignature = (text: string) => {
      if (!text) return null;
      const lines = String(text).split('\n').map(line => line.trim()).filter(Boolean);
      if (lines.length === 0) return null;
      const first = lines[0];
      if (/^- \[[ xX]\]/i.test(first)) return 'checkbox';
      if (/^\d+\./.test(first)) return 'ordered';
      if (/^\*/.test(first)) return 'asterisk';
      if (/^\+/.test(first)) return 'plus';
      if (/^-\s/.test(first)) return 'dash';
      return null;
    };

    const peekNextListSignature = (startIdx: number, parts: string[]) => {
      for (let j = startIdx + 1; j < parts.length; j++) {
        const nextVal = parts[j];
        if (nextVal === '') continue;
        return getListSignature(nextVal);
      }
      return null;
    };

    const sourceParts = normalized;
    const mdParts: string[] = [];
    let lastListSignature: string | null = null;
    for (let i = 0; i < sourceParts.length; i++) {
      const cur = sourceParts[i];
      if (isBlankSegment(cur)) {
        if (mdParts.length === 0) {
          continue;
        }
        const prevSig = lastListSignature;
        const nextSig = peekNextListSignature(i, sourceParts);
        if (prevSig && nextSig) {
          continue;
        }
        if (!isBlankSegment(mdParts[mdParts.length - 1])) {
          mdParts.push('');
        }
        lastListSignature = null;
      } else {
        const curSignature = getListSignature(cur);
        mdParts.push(cur);
        lastListSignature = curSignature;
      }
    }

    let md = mdParts.join('\n');
    md = md.replace(/^\n+/, '');
    return md;
  } catch (e) {
    return '';
  }
};

export const removeEmptyBlocksAdjacentToLists = (rootEl: HTMLElement | null) => {
  if (!rootEl) return;
  let scope: HTMLElement | null = rootEl;
  if (!scope.classList?.contains('slide-content')) {
    const inner = scope.querySelector?.('.slide-content') as HTMLElement | null;
    if (inner) {
      scope = inner;
    }
  }
  if (!scope) return;

  const isOrWrapsList = (el: Element | null) => {
    if (!el) return false;
    const tag = el.tagName?.toLowerCase();
    if (tag === 'ul' || tag === 'ol') return true;
    if ('querySelector' in el) {
      try {
        return !!(el as HTMLElement).querySelector('ul,ol');
      } catch (e) {
        return false;
      }
    }
    return false;
  };

  const children = Array.from(scope.children) as HTMLElement[];
  children.forEach((child) => {
    const tag = child.tagName?.toLowerCase();
    if (tag !== 'div' && tag !== 'p' && tag !== 'section') return;

    const isSlideBlank = child.getAttribute('data-melage-blank') != null || child.classList?.contains('slide-blank');

    const hasMeaningfulContent = isSlideBlank ? false : Array.from(child.childNodes).some((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = (node.nodeValue || '').replace(/\u200b/g, '').replace(/\u00a0/g, '').trim();
        return text.length > 0;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        const childTag = el.tagName.toLowerCase();
        if (childTag === 'br') return false;
        if (childTag === 'span' && (el.textContent || '').replace(/\u200b/g, '').replace(/\u00a0/g, '').trim() === '') {
          return false;
        }
        if (childTag === 'ul' || childTag === 'ol') return true;
        return true;
      }
      return false;
    });

    if (hasMeaningfulContent) return;

    const prev = child.previousElementSibling;
    const next = child.nextElementSibling;
    const prevIsList = isOrWrapsList(prev);
    const nextIsList = isOrWrapsList(next);

    if (prevIsList || nextIsList) {
      child.remove();
    }
  });
};

// 裸のテキストノードを<p>でラップする
export const wrapBareTextNodes = (rootEl: HTMLElement | null) => {
  if (!rootEl) return;
  let scope: HTMLElement | null = rootEl;
  if (!scope.classList?.contains('slide-content')) {
    const inner = scope.querySelector?.('.slide-content') as HTMLElement | null;
    if (inner) {
      scope = inner;
    }
  }
  if (!scope) return;

  // slide-content直下の子ノードを走査
  const childNodes = Array.from(scope.childNodes);
  childNodes.forEach((node) => {
    // テキストノードで、空白以外の文字を含む場合
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.nodeValue || '').replace(/\u200b/g, '').replace(/\u00a0/g, ' ');
      if (text.trim().length > 0) {
        // <p>でラップ
        const p = document.createElement('p');
        p.className = 'mb-0';
        p.textContent = text;
        node.parentNode?.replaceChild(p, node);
      }
    }
  });
};

// ==================== Line utilities ====================

export const calculateSlideStartLine = (slideIndex: any, markdown: any) => {
  const index = typeof slideIndex === 'number' ? slideIndex : parseInt(String(slideIndex), 10);
  if (!index || index <= 0) return 0;
  const source = typeof markdown === 'string' ? markdown : '';
  const lines = source.split(/\r?\n/);
  let currentSlide = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].trim() === '---') {
      currentSlide += 1;
      if (currentSlide === index) {
        return i + 1;
      }
    }
  }
  return lines.length;
};

export const findTextPosition = (lines: any, textContent: any) => {
  const searchLines = textContent.split('\n');
  const firstLine = searchLines[0]?.trim();
  
  if (!firstLine) return -1;
  
  // マークダウンの行からリストマーカーや見出しマーカーを除去するヘルパー
  const stripMarkers = (line: string): string => {
    let stripped = line.trim();
    // 順序付きリストマーカー (e.g., "1. ", "2) ")
    stripped = stripped.replace(/^\d+[.)]\s+/, '');
    // 順序なしリストマーカー (e.g., "- ", "* ", "・", "+ ")
    stripped = stripped.replace(/^[-*・+]\s*/, '');
    // 見出しマーカー (e.g., "# ", "## ")
    stripped = stripped.replace(/^#{1,6}\s+/, '');
    return stripped.trim();
  };
  
  // 完全一致を優先（マーカーを除去した後の比較）
  const exactMatchIndex = lines.findIndex((line: any) => {
    const strippedLine = stripMarkers(line);
    return strippedLine === firstLine;
  });
  
  if (exactMatchIndex !== -1) return exactMatchIndex;
  
  // 複数行の完全一致
  const multiLineMatchIndex = lines.findIndex((_: any, i: any) => {
    if (i > lines.length - searchLines.length) return false;
    return searchLines.every((searchLine: any, j: any) => {
      const strippedLine = stripMarkers(lines[i + j] || '');
      return strippedLine === searchLine?.trim();
    });
  });
  
  if (multiLineMatchIndex !== -1) return multiLineMatchIndex;
  
  // 部分一致（最後の手段）- ただし、検索テキストが行のテキストを完全に含む場合のみ
  return lines.findIndex((line: any) => {
    const strippedLine = stripMarkers(line);
    // 検索テキストが行のテキストを含む、または行のテキストが検索テキストと同じ
    return strippedLine === firstLine || strippedLine.includes(firstLine);
  });
};

export const updateRowTextContent = (row: any, slideIndex: any, slides: any[], markdown: any) => {
  const slideContent = slides[slideIndex]?.content || '';
  const lines = slideContent.split('\n');
  const slideStartLine = calculateSlideStartLine(slideIndex, markdown);
  let textContent = '';
  if (Array.isArray(row.lineRanges)) {
    textContent = row.lineRanges.map((rg: any) => {
      const relStart = rg.start - slideStartLine - 1;
      const relEnd = rg.end - slideStartLine - 1;
      if (relStart >= 0 && relEnd < lines.length) {
        return lines.slice(relStart, relEnd + 1).join('\n');
      }
      return '';
    }).filter(Boolean).join('\n---\n');
  }
  return { ...row, textContent, lastKnownPosition: Array.isArray(row.lineRanges) && row.lineRanges[0] ? row.lineRanges[0].start : undefined };
};
