import { useState, useEffect, useRef, useCallback, useMemo, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Trash2, 
  Copy, 
  Move, 
  Type, 
  Image, 
  List, 
  Bold, 
  Italic, 
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Palette,
  Settings,
  Play,
  Save,
  Download,
  Upload,
  Search,
  ZoomIn,
  ZoomOut,
  Pause
} from 'lucide-react';

// Use shared components from src/components/ to keep this file focused on
// editor logic. These components were split out during refactor.
import Header from './components/Header';
import LineNumberTextarea from './components/LineNumberTextarea';
import Toolbar from './components/Toolbar';
import SlidePreview from './components/SlidePreview';
import Divider from './components/Divider';
// StatusBar component is now imported from src/components/StatusBar
import StatusBar from './components/StatusBar';

// ==================== 繝ｦ繝ｼ繝・ぅ繝ｪ繝・ぅ髢｢謨ｰ ====================

// 繝槭・繧ｯ繝繧ｦ繝ｳ繧偵ヱ繝ｼ繧ｹ縺励※繧ｹ繝ｩ繧､繝峨↓螟画鋤縺吶ｋ髢｢謨ｰ
const parseMarkdown = (markdown: any) => {
  return markdown.split('---').map((slideContent: any, index: any) => {
    const raw = slideContent;
    
    // 蜷・｡後ｒ蛟句挨縺ｫ蜃ｦ逅・＠縺ｦ縲・←蛻・↑HTML繧ｿ繧ｰ縺ｫ螟画鋤
    const lines = raw.split('\n');
    const processedLines = lines.map((line: string) => {
      // 遨ｺ陦後・縺昴・縺ｾ縺ｾ菫晄戟
      if (line.trim() === '') return '';
      
      let processed = line
        .replace(/\*\*(.+?)\*\*/g, '<strong class="font-bold">$1</strong>')
        .replace(/\*(.+?)\*/g, '<em class="italic">$1</em>');
      
      // 隕句・縺・      if (/^# (.+)$/.test(processed)) {
        return processed.replace(/^# (.+)$/, '<h1 class="text-4xl font-bold mb-4 text-blue-800">$1</h1>');
      }
      if (/^## (.+)$/.test(processed)) {
        return processed.replace(/^## (.+)$/, '<h2 class="text-3xl font-semibold mb-3 text-blue-700">$1</h2>');
      }
      if (/^### (.+)$/.test(processed)) {
        return processed.replace(/^### (.+)$/, '<h3 class="text-2xl font-medium mb-2 text-blue-600">$1</h3>');
      }
      
      // 鬆・ｺ丈ｻ倥″繝ｪ繧ｹ繝茨ｼ域峡蠑ｧ・・      if (/^(\d+)\)\s+(.+)$/.test(processed)) {
        return processed.replace(/^(\d+)\)\s+(.+)$/, (_m: string, num: string, txt: string) => {
          return `<li class="mb-1 ordered-paren" data-melage-order="${num}" value="${num}">${num}) ${txt}</li>`;
        });
      }
      
      // 鬆・ｺ丈ｻ倥″繝ｪ繧ｹ繝茨ｼ医ラ繝・ヨ・・      if (/^(\d+)\.\s+(.+)$/.test(processed)) {
        return processed.replace(/^(\d+)\.\s+(.+)$/, (_m: string, num: string, txt: string) => {
          return `<li class="mb-1 ordered-dot" data-melage-order="${num}" value="${num}">${txt}</li>`;
        });
      }
      
      // 鬆・ｺ上↑縺励Μ繧ｹ繝・      if (/^\*\s(.+)$/.test(processed)) {
        return processed.replace(/^\*\s(.+)$/, '<li class="asterisk-item" style="list-style-type:circle">$1</li>');
      }
      if (/^\+\s(.+)$/.test(processed)) {
        return processed.replace(/^\+\s(.+)$/, '<li class="plus-item" style="list-style-type:square">$1</li>');
      }
      if (/^-\s\[\s?\]\s(.+)$/.test(processed)) {
        // Checkbox unchecked
        return processed.replace(/^-\s\[\s?\]\s(.+)$/, '<li class="checkbox-item"><input type="checkbox" disabled style="margin-left:-0.5rem;margin-right:0.25rem" /> <span>$1</span></li>');
      }
      if (/^-\s\[x\]\s(.+)$/i.test(processed)) {
        // Checkbox checked
        return processed.replace(/^-\s\[x\]\s(.+)$/i, '<li class="checkbox-item"><input type="checkbox" checked disabled style="margin-left:-0.5rem;margin-right:0.25rem" /> <span>$1</span></li>');
      }
      if (/^-(\s?)(.+)$/.test(processed)) {
        return processed.replace(/^-(\s?)(.+)$/, (_m: string, maybeSpace: string, txt: string) => {
          if (maybeSpace === '') {
            return `<li data-melage-nospace="1" style="list-style-type:&quot;-&quot;">${txt}</li>`;
          }
          return `<li style="list-style-type:disc">${txt}</li>`;
        });
      }
      
      // 逕ｻ蜒・      if (/!\[([^\]]*)\]\(([^)]+)\)/.test(processed)) {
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
      
      // 騾壼ｸｸ縺ｮ繝・く繧ｹ繝郁｡後・谿ｵ關ｽ縺ｫ
      return `<p class="mb-0">${processed}</p>`;
    });
    
    // 遨ｺ陦後〒蛹ｺ蛻・ｉ繧後◆繧ｰ繝ｫ繝ｼ繝励↓蛻・牡
    let html = '';
    let currentGroup: string[] = [];
    
    processedLines.forEach((line, idx) => {
      if (line === '') {
        // 遨ｺ陦後↓驕ｭ驕・＠縺溘ｉ繧ｰ繝ｫ繝ｼ繝励ｒ蜃ｦ逅・        if (currentGroup.length > 0) {
          html += processGroup(currentGroup);
          currentGroup = [];
          // 谺｡縺ｮ陦後′縺ゅｋ蝣ｴ蜷医・遨ｺ陦後・繝ｼ繧ｫ繝ｼ繧定ｿｽ蜉
          if (idx < processedLines.length - 1 && processedLines[idx + 1] !== '') {
            html += '<div class="slide-blank" data-melage-blank style="height:1.5em;"></div>';
          }
        }
      } else {
        currentGroup.push(line);
      }
    });
    
    // 譛蠕後・繧ｰ繝ｫ繝ｼ繝励ｒ蜃ｦ逅・    if (currentGroup.length > 0) {
      html += processGroup(currentGroup);
    }
    
    // 騾｣邯壹☆繧・<li> 隕∫ｴ繧帝←蛻・↓ <ul> 縺ｾ縺溘・ <ol> 縺ｧ繝ｩ繝・・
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

// Convert HTML (from contentEditable) back into Markdown-ish text.
const htmlToMarkdown = (html: string) => {
  // console.log('DEBUG input HTML:', html);
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html').body.firstElementChild as HTMLElement;

    // slide-content繝ｩ繝・ヱ繝ｼ繧帝勁蜴ｻ・亥・繝ｬ繝ｳ繝繝ｪ繝ｳ繧ｰ蠕後・HTML縺ｮ蝣ｴ蜷茨ｼ・    const slideContent = doc.querySelector('.slide-content');
    const rootElement = slideContent || doc;
    removeEmptyBlocksAdjacentToLists(rootElement as HTMLElement | null);

    const convertNode = (node: Node): string => {
      if (!node) return '';
      if (node.nodeType === Node.TEXT_NODE) {
        let txt = node.nodeValue || '';
        // normalize CRLF/CR to LF
        txt = txt.replace(/\r\n?/g, '\n');
        // if it's only whitespace (incl. newlines), ignore here and let block elements decide spacing
        if (/^\s*$/.test(txt)) return '';
        // collapse spaces and tabs but preserve explicit newlines
        txt = txt.replace(/[ \t]+/g, ' ');
        // trim spaces around newlines
        txt = txt.replace(/[ \t]*\n[ \t]*/g, '\n');
        return txt;
      }
      if ((node as HTMLElement).nodeType !== Node.ELEMENT_NODE) return '';
      const el = node as HTMLElement;
      const tag = (el.tagName || '').toLowerCase();

      if (tag === 'br') return '\n';
      // blank placeholder: emit as empty marker
      if ((el.getAttribute && el.getAttribute('data-melage-blank') != null) || (el.classList && el.classList.contains('slide-blank'))) {
        return '';
      }
      if (tag === 'h1') return '# ' + Array.from(el.childNodes).map(convertNode).join('');
      if (tag === 'h2') return '## ' + Array.from(el.childNodes).map(convertNode).join('');
      if (tag === 'h3') return '### ' + Array.from(el.childNodes).map(convertNode).join('');
      if (tag === 'strong' || tag === 'b') return '**' + Array.from(el.childNodes).map(convertNode).join('') + '**';
      if (tag === 'em' || tag === 'i') return '*' + Array.from(el.childNodes).map(convertNode).join('') + '*';
      if (tag === 'img') {
        const src = el.getAttribute('src') || '';
        const alt = el.getAttribute('alt') || '';
        return `![${alt}](${src})`;
      }

      // shape wrapper: emit placeholder comment with position
      if (el.classList && el.classList.contains('shape')) {
        // look for inner svg and try to extract attributes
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
        
        // Extract position from transform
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
          // infer type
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
          // Extract text content
          const textEl = s.querySelector('.shape-text');
          if (textEl) {
            text = textEl.textContent || '';
          }
        }
        // If line, also capture endpoints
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
        // Check UL-level style and class to determine list marker type
        const ulStyleAttr = el.getAttribute('style') || '';
        const ulClassAttr = el.getAttribute('class') || '';
        const isDashList = ulStyleAttr.includes('list-style-type:"-"') || ulStyleAttr.includes('list-style-type: "-"') || ulClassAttr.includes('list-dash');
        const isAsteriskList = ulClassAttr.includes('list-asterisk') || ulStyleAttr.includes('list-style-type: circle') || ulStyleAttr.includes('list-style-type:circle');
        const isPlusList = ulClassAttr.includes('list-plus') || ulStyleAttr.includes('list-style-type: square') || ulStyleAttr.includes('list-style-type:square');
        const isCheckboxList = ulClassAttr.includes('list-checkbox');
        
        Array.from(el.children).forEach(li => {
          const node = li as HTMLElement;
          const itemParts: string[] = [];
          const afterParts: string[] = [];
          let inAfter = false;
          
          // Check if this is a checkbox item
          const isCheckboxItem = node.classList && node.classList.contains('checkbox-item');
          const checkbox = node.querySelector('input[type="checkbox"]');
          
          Array.from(li.childNodes).forEach(child => {
            const isBlockEl = child.nodeType === Node.ELEMENT_NODE && /^(div|p|section|h1|h2|h3|h4|h5|h6|ul|ol)$/i.test((child as Element).tagName || '');
            if (inAfter || (isBlockEl && itemParts.length > 0)) {
              inAfter = true;
              afterParts.push(convertNode(child));
            } else {
              // Skip checkbox input element itself, we'll add the markdown syntax
              if (child.nodeType === Node.ELEMENT_NODE && (child as Element).tagName.toLowerCase() === 'input') {
                // skip
              } else {
                itemParts.push(convertNode(child));
              }
            }
          });
          const text = itemParts.join('').trim();
          
          // Determine marker based on list type
          if (isCheckboxList || isCheckboxItem || checkbox) {
            const checked = checkbox && (checkbox as HTMLInputElement).checked;
            items.push(checked ? '- [x] ' + text : '- [ ] ' + text);
          } else if (isAsteriskList) {
            items.push('* ' + text);
          } else if (isPlusList) {
            items.push('+ ' + text);
          } else {
            // Use UL-level style or fall back to LI-level attributes for dash detection
            const liStyleAttr = node.getAttribute('style') || '';
            const hasLiDashStyle = liStyleAttr.includes('list-style-type:"-"') || liStyleAttr.includes('list-style-type: "-"');
            const hasDataAttr = node.getAttribute && node.getAttribute('data-melage-nospace') != null;
            
            if (isDashList || hasDataAttr || hasLiDashStyle) {
              items.push('-' + text);
            } else {
              items.push('- ' + text);
            }
          }
          const afterStr = afterParts.join('').trim();
          if (afterStr) trailing.push(afterStr);
        });
        const listMd = items.join('\n');
        const trailingMd = trailing.join('\n');
        return trailingMd ? `${listMd}\n${trailingMd}` : listMd;
      }
      if (tag === 'ol') {
        const items: string[] = [];
        const trailing: string[] = [];
        const startAttr = parseInt(el.getAttribute('start') || '1', 10);
        let counter = Number.isNaN(startAttr) ? 1 : startAttr;
        Array.from(el.children).forEach((li) => {
          const node = li as HTMLElement;
          const itemParts: string[] = [];
          const afterParts: string[] = [];
          let inAfter = false;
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
          items.push(`${marker} ${text}`.trim());
          const afterStr = afterParts.join('').trim();
          if (afterStr) trailing.push(afterStr);
          counter = orderNumber + 1;
        });
        const listMd = items.join('\n');
        const trailingMd = trailing.join('\n');
        return trailingMd ? `${listMd}\n${trailingMd}` : listMd;
      }

      if (tag === 'p') {
        const inner = Array.from(el.childNodes).map(convertNode).join('');
        if (inner.trim() === '') return '';
        return inner;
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
              if (blockStr === '') {
                // treat as explicit blank line between blocks
                segments.push('\n\n');
              } else {
                segments.push(blockStr);
              }
              return;
            }
          }
          // inline or text
          inlineBuf.push(convertNode(child));
        });
        flushInline();
        if (segments.length === 0) return '';
        // join blocks with single newline; preserve any '\n\n' markers inserted above
        let joined = segments.join('\n');
        // collapse triple+ newlines to double
        joined = joined.replace(/\n{3,}/g, '\n\n');
        return joined;
      }

      // default: recurse
      return Array.from(el.childNodes).map(convertNode).join('');
    };

  // rootElement縺ｮ逶ｴ謗･縺ｮ蟄舌ヮ繝ｼ繝峨ｒ蜃ｦ逅・☆繧矩圀縲∫ｩｺ逋ｽ縺ｮ縺ｿ縺ｮTEXT_NODE繧帝勁螟・  const parts = Array.from(rootElement.childNodes)
    .filter(node => {
      // 隕∫ｴ繝弱・繝峨・蟶ｸ縺ｫ菫晄戟
      if (node.nodeType === Node.ELEMENT_NODE) return true;
      // TEXT_NODE縺ｮ蝣ｴ蜷医∫ｩｺ逋ｽ縺ｮ縺ｿ縺ｪ繧蛾勁螟厄ｼ・TML縺ｮ謨ｴ蠖｢逕ｨ謾ｹ陦鯉ｼ・      if (node.nodeType === Node.TEXT_NODE) {
        const txt = node.nodeValue || '';
        return !/^\s*$/.test(txt);
      }
      return true;
    })
    .map(convertNode);
  // console.log('DEBUG parts:', parts);
  // Filter out pure whitespace parts that come from HTML formatting (not from slide-blank)
  // Keep only: non-empty parts OR empty strings that represent actual blank lines
  const filtered = parts.filter((p, idx) => {
    const str = String(p);
    // Keep non-whitespace content
    if (!/^\s*$/.test(str)) return true;
    // For whitespace-only parts, check if it's from slide-blank (previous sibling check)
    // Since we converted slide-blank to '', we need to be more careful
    // Actually, just filter out single newline or whitespace-only that's not explicitly empty string
    if (str === '') return true; // explicit empty from slide-blank
    return false; // filter out whitespace from HTML formatting
  });
  
  // Collapse consecutive empties to single empty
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
  // console.log('DEBUG normalized:', normalized);
  const isBlankSegment = (segment: string) => segment === '' || /^\s*$/.test(segment);

  while (normalized.length > 0 && isBlankSegment(normalized[0])) {
    normalized.shift();
  }

  const isListText = (text: string) => getListSignature(text) != null;
  const trimmedNormalized: string[] = [];
  for (let i = 0; i < normalized.length; i++) {
    const cur = normalized[i];
    if (isBlankSegment(cur)) {
      const prev = (() => {
        for (let j = i - 1; j >= 0; j--) {
          if (!isBlankSegment(normalized[j])) return normalized[j];
        }
        return '';
      })();
      const next = (() => {
        for (let j = i + 1; j < normalized.length; j++) {
          if (!isBlankSegment(normalized[j])) return normalized[j];
        }
        return '';
      })();
      if (prev && next && isListText(prev) && isListText(next)) {
        continue;
      }
    }
    trimmedNormalized.push(cur);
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

  // Build final markdown parts without auto-inserting blanks around lists.
  const sourceParts = trimmedNormalized;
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
  // console.log('DEBUG mdParts:', mdParts);

  let md = mdParts.join('\n');
  // Remove accidental leading newlines caused by editor placeholders so first block stays on line 1
  md = md.replace(/^\n+/, '');
  // Do not trim further; preserve intentional trailing blank lines
  return md;
  } catch (e) {
    return '';
  }
};

// Remove empty placeholder blocks (e.g., <div><br></div>) that end up next to list elements
// so we don't emit unintended blank lines when converting back to Markdown.
const removeEmptyBlocksAdjacentToLists = (rootEl: HTMLElement | null) => {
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
// 繧ｹ繝ｩ繧､繝峨・髢句ｧ玖｡後ｒ險育ｮ・const calculateSlideStartLine = (slideIndex: any, markdown: any) => {
  const slideMarkdowns = markdown.split('---');
  return slideMarkdowns
    .slice(0, slideIndex)
  .reduce((acc: any, slide: any) => acc + slide.split('\n').length + 1, 0);
};

// 繝・く繧ｹ繝亥・螳ｹ縺ｮ譁ｰ縺励＞菴咲ｽｮ繧呈､懃ｴ｢
const findTextPosition = (lines: any, textContent: any) => {
  const searchLines = textContent.split('\n');
  const firstLine = searchLines[0]?.trim();
  
  if (!firstLine) return -1;
  
  // 螳悟・荳閾ｴ繧呈怙蛻昴↓隧ｦ縺・  const exactMatchIndex = lines.findIndex((_: any, i: any) => {
    if (i > lines.length - searchLines.length) return false;
    return searchLines.every((searchLine: any, j: any) => 
      lines[i + j]?.trim() === searchLine?.trim()
    );
  });
  
  if (exactMatchIndex !== -1) return exactMatchIndex;
  
  // 驛ｨ蛻・ｸ閾ｴ縺ｧ讀懃ｴ｢
  return lines.findIndex((line: any) => 
    line.includes(firstLine) || firstLine.includes(line.trim())
  );
};

// ==================== 繧ｹ繧ｿ繧､繝ｫ螳壽焚 ====================

const styles = {
  button: {
    base: "p-2 hover:bg-gray-100 rounded tooltip",
    primary: "bg-green-50 hover:bg-green-100",
    danger: "text-red-600 hover:bg-red-50"
  },
  panel: {
    divider: "border-r border-gray-200 pr-3"
  },
  slide: {
    thumbnail: "relative flex-shrink-0 border rounded-lg bg-white shadow p-2 w-32 h-24 cursor-pointer overflow-hidden transition-all hover:shadow-md",
    selected: "border-blue-500 ring-2 ring-blue-300",
    notSelected: "border-gray-300"
  },
  semantic: {
    rowBase: "transition-colors",
    selected: "bg-yellow-200 hover:bg-yellow-300 border-2 border-yellow-600",
    hovered: "bg-pink-100 bg-opacity-50",
    implicit: "bg-cyan-100 hover:bg-cyan-200",
    explicit: "bg-green-100 hover:bg-green-200",
    currentSlide: "bg-blue-50 hover:bg-blue-100"
  }
};

// ==================== 蛻晄悄繝・・繧ｿ ====================
const initialMarkdown = ``;

// ==================== 繧ｳ繝ｳ繝昴・繝阪Φ繝・====================

// Header moved to src/components/Header.tsx

// Divider moved to src/components/Divider.tsx

// LineNumberTextarea, ToolbarButtonGroup, Header and Divider are now
// imported from `src/components/*` above. The toolbar subcomponents
// (ShapePicker, ColorPicker, ListPicker) and Toolbar are also provided
// by `src/components/Toolbar.tsx` and should be used from there.

// Toolbar and its small subcomponents are defined in `src/components/Toolbar.tsx`.
// We use the imported `Toolbar` instead of local definitions.

// ==================== 繧ｳ繝ｳ繝・く繧ｹ繝医Γ繝九Η繝ｼ繧ｳ繝ｳ繝昴・繝阪Φ繝・====================
const ContextMenu = ({ x, y, onClose, onAction, slideIndex }: any) => {
  const menuItems = [
    { label: '譁ｰ縺励＞繧ｹ繝ｩ繧､繝峨ｒ謖ｿ蜈･', action: () => onAction('insert', slideIndex) },
    { label: '繧ｹ繝ｩ繧､繝峨ｒ繧ｳ繝斐・', action: () => onAction('copy', slideIndex) },
    { label: '繧ｹ繝ｩ繧､繝峨ｒ蜑企勁', action: () => onAction('delete', slideIndex) },
    { label: '---', divider: true },
    { label: '荳翫↓遘ｻ蜍・, action: () => onAction('moveUp', slideIndex) },
    { label: '荳九↓遘ｻ蜍・, action: () => onAction('moveDown', slideIndex) },
  ];

  return (
    <div 
      className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50"
      style={{ left: x, top: y }}
      onMouseLeave={onClose}
    >
      {menuItems.map((item: any, idx: any) => (
        item.divider ? (
          <div key={idx} className="border-t border-gray-200 my-1" />
        ) : (
          <button
            key={idx}
            onClick={item.action}
            className="w-full text-left px-4 py-2 hover:bg-gray-100 text-sm"
          >
            {item.label}
          </button>
        )
      ))}
    </div>
  );
};

// ==================== 繝槭・繧ｯ繝繧ｦ繝ｳ繧ｳ繝ｳ繝・く繧ｹ繝医Γ繝九Η繝ｼ繧ｳ繝ｳ繝昴・繝阪Φ繝・====================
// ==================== slide-content蜿ｳ繧ｯ繝ｪ繝・け繝｡繝九Η繝ｼ・亥ｯｾ蠢應ｻ倥￠逕ｨ・・====================
const SlideContentContextMenu = ({ x, y, onClose, onAssociate }: any) => (
  <div 
    className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50"
    style={{ left: x, top: y }}
    onClick={(e) => e.stopPropagation()}
  >
    <button
      onClick={() => {
        onAssociate();
        onClose();
      }}
      className="w-full text-left px-4 py-2 hover:bg-gray-100 text-sm flex items-center"
    >
      諢丞袖陦後→蟇ｾ蠢應ｻ倥￠
    </button>
    <button
      onClick={onClose}
      className="w-full text-left px-4 py-2 hover:bg-gray-100 text-sm text-gray-600"
    >
      繧ｭ繝｣繝ｳ繧ｻ繝ｫ
    </button>
  </div>
);

const NodeContextMenu = ({ x, y, onClose, onDelete, onStartEdge }: { x: number; y: number; onClose: () => void; onDelete: () => void; onStartEdge?: () => void }) => (
  <div
    className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50 min-w-[160px]"
    style={{ left: x, top: y }}
    onClick={(e) => e.stopPropagation()}
  >
    {onStartEdge && (
      <button
        onClick={onStartEdge}
        className="w-full text-left px-4 py-2 hover:bg-blue-50 text-sm text-blue-600 flex items-center gap-2"
      >
        <span className="inline-block h-3 w-3 rounded-full bg-blue-500" aria-hidden />
        縺薙・繝弱・繝峨°繧峨お繝・ず霑ｽ蜉
      </button>
    )}
    {onStartEdge && (
      <div className="border-t border-gray-200 my-1" />
    )}
    <button
      onClick={onDelete}
      className="w-full text-left px-4 py-2 hover:bg-red-50 text-sm text-red-600 flex items-center gap-2"
    >
      <span className="inline-block h-3 w-3 rounded-full bg-red-500" aria-hidden />
      繝弱・繝峨・蜑企勁
    </button>
    <button
      onClick={onClose}
      className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm text-gray-600"
    >
      繧ｭ繝｣繝ｳ繧ｻ繝ｫ
    </button>
  </div>
);

const EdgeContextMenu = ({ x, y, showVisibilityOptions, onClose, onSelectVisibility, onDelete }: {
  x: number;
  y: number;
  showVisibilityOptions: boolean;
  onClose: () => void;
  onSelectVisibility: (mode: 'explicit' | 'implicit') => void;
  onDelete: () => void;
}) => (
  <div
    className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50 min-w-[180px]"
    style={{ left: x, top: y }}
    onClick={(e) => e.stopPropagation()}
  >
    {showVisibilityOptions && (
      <>
        <button
          onClick={() => onSelectVisibility('explicit')}
          className="w-full text-left px-4 py-2 hover:bg-green-50 text-sm flex items-center gap-2"
        >
          <span className="inline-block h-3 w-3 rounded-full bg-green-300 border border-black" aria-hidden />
          譏守､ｺ逧・ｼ育ｷ托ｼ・        </button>
        <button
          onClick={() => onSelectVisibility('implicit')}
          className="w-full text-left px-4 py-2 hover:bg-cyan-50 text-sm flex items-center gap-2"
        >
          <span className="inline-block h-3 w-3 rounded-full bg-cyan-300 border border-black" aria-hidden />
          證鈴ｻ咏噪・域ｰｴ濶ｲ・・        </button>
        <div className="border-t border-gray-200 my-1" />
      </>
    )}
    <button
      onClick={onDelete}
      className="w-full text-left px-4 py-2 hover:bg-red-50 text-sm text-red-600 flex items-center gap-2"
    >
      <Trash2 size={14} />
      繧ｨ繝・ず縺ｮ蜑企勁
    </button>
    <button
      onClick={onClose}
      className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm text-gray-600"
    >
      繧ｭ繝｣繝ｳ繧ｻ繝ｫ
    </button>
  </div>
);

const MarkdownContextMenu = ({ x, y, onClose, onCreateNew, onAttachExisting, selectedRange, hasSelectedSemantic }: any) => (
  <div 
    className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50"
    style={{ left: x, top: y }}
    onMouseLeave={onClose}
  >
    <div className="px-3 py-1 text-xs text-gray-500 border-b border-gray-200">
      驕ｸ謚樒ｯ・峇: {selectedRange?.startLine}陦檎岼 縲・{selectedRange?.endLine}陦檎岼
    </div>
    <button
      onClick={onCreateNew}
      className="w-full text-left px-4 py-2 hover:bg-gray-100 text-sm flex items-center"
    >
      <Plus size={14} className="mr-2" />
      譁ｰ隕上そ繝槭Φ繝・ぅ繧ｯ繧ｹ繧剃ｽ懊ｋ
    </button>
    <button
      onClick={hasSelectedSemantic ? onAttachExisting : undefined}
      className={`w-full text-left px-4 py-2 text-sm flex items-center ${
        hasSelectedSemantic 
          ? 'hover:bg-gray-100 cursor-pointer' 
          : 'text-gray-400 cursor-not-allowed'
      }`}
      disabled={!hasSelectedSemantic}
    >
      <Copy size={14} className="mr-2" />
      譌｢蟄倥そ繝槭Φ繝・ぅ繧ｹ縺ｫ莉倅ｸ弱☆繧・    </button>
  </div>
);

// ==================== 繝峨Λ繝・げ蜿ｯ閭ｽ縺ｪ繧ｹ繝ｩ繧､繝峨し繝繝阪う繝ｫ ====================
const DraggableSlide = ({ slide, index, isSelected, onSelect, onDragStart, onDragOver, onDrop, onContextMenu }: any) => {
  const thumbnailClass = `${styles.slide.thumbnail} ${
    isSelected ? styles.slide.selected : styles.slide.notSelected
  }`;

  return (
    <div
      className={thumbnailClass}
      draggable
      onDragStart={(e) => onDragStart(e, index)}
      onDragOver={onDragOver}
      onDrop={(e) => onDrop(e, index)}
      onClick={() => onSelect(index)}
      onContextMenu={(e) => onContextMenu(e, index)}
    >
      <div 
        className="absolute inset-0 overflow-hidden"
        style={{ 
          transform: 'scale(0.15)', 
          transformOrigin: 'top left',
          width: '640px',
          height: '480px'
        }}
      >
        <div 
          className="bg-white p-8"
          dangerouslySetInnerHTML={{ __html: slide.html }} 
        />
      </div>
      <div className="absolute bottom-1 right-2 text-xs bg-gray-100 px-1 rounded z-10">
        {index + 1}
      </div>
      <div className="absolute top-1 left-1 opacity-0 hover:opacity-100 transition-opacity z-10">
        <Move size={12} className="text-gray-400" />
      </div>
    </div>
  );
};

// SlidePreview component is now imported from src/components/SlidePreview

// ==================== 繧ｫ繝ｩ繝繝ｪ繧ｵ繧､繧ｶ繝ｼ繧ｳ繝ｳ繝昴・繝阪Φ繝・====================
const ColumnResizer = ({ columnKey, columnWidths, onResize }: any) => {
  const resizerRef = useRef(null);
  const isDragging = useRef(false);
  const startX = useRef(0);
  const startWidth = useRef(0);

  const handleMouseDown = useCallback((e: any) => {
    isDragging.current = true;
    startX.current = e.clientX;
    startWidth.current = columnWidths[columnKey];
    document.body.style.cursor = 'col-resize';
    
  const handleMouseMove = (e: any) => {
      if (!isDragging.current) return;
      const deltaX = e.clientX - startX.current;
      const newWidth = startWidth.current + deltaX;
      onResize(columnKey, newWidth);
    };

    const handleMouseUp = () => {
      isDragging.current = false;
      document.body.style.cursor = 'default';
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    e.preventDefault();
  }, [columnKey, columnWidths, onResize]);

  return (
    <div
      ref={resizerRef}
      className="absolute top-0 right-0 w-1 h-full cursor-col-resize bg-transparent hover:bg-blue-300 transition-colors"
      onMouseDown={handleMouseDown}
      style={{ zIndex: 10 }}
    />
  );
};

// ==================== 蝙句ｮ夂ｾｩ ====================
interface LineRange { start: number; end: number }
interface SemanticRow {
  lineRanges: LineRange[];
  [key: string]: any;
}

// ==================== 邨ｱ蜷医そ繝槭Φ繝・ぅ繧ｯ繧ｹ繧ｨ繝・ぅ繧ｿ繧ｳ繝ｳ繝昴・繝阪Φ繝・====================
const UnifiedSemanticEditor = ({ 
  slides, 
  currentSlideIndex, 
  semanticData, 
  onSemanticChange, 
  markdown, 
  selectedSemanticRow, 
  setSelectedSemanticRow, 
  selectedSemanticRows,
  setSelectedSemanticRows,
  onRowHover,
  setHighlightedMetaAreas,
  setSemanticHighlightedLines,
  metaCognitionAreaCount,
  highlightedSemanticRows, // 蜿ｳ繧ｯ繝ｪ繝・け譎ゅ・蠑ｷ隱ｿ陦ｨ遉ｺ逕ｨ
  slideContentContextMenu, // 蜿ｳ繧ｯ繝ｪ繝・け譎ゅ・繧ｳ繝ｳ繝・く繧ｹ繝域ュ蝣ｱ
  setSlideContentContextMenu, // 蜿ｳ繧ｯ繝ｪ繝・け迥ｶ諷九ｒ繧ｯ繝ｪ繧｢縺吶ｋ縺溘ａ
  setHighlightedSemanticRows, // 蠑ｷ隱ｿ陦ｨ遉ｺ繧偵け繝ｪ繧｢縺吶ｋ縺溘ａ
  metaCognitionContextMenu, // MetaCognitionPanel縺ｮ蜿ｳ繧ｯ繝ｪ繝・け諠・ｱ
  setMetaCognitionContextMenu, // MetaCognitionPanel縺ｮ蜿ｳ繧ｯ繝ｪ繝・け迥ｶ諷九ｒ繧ｯ繝ｪ繧｢
  clearSavedSelection, // saved-selection・磯搨濶ｲ驕ｸ謚樒ｯ・峇・峨ｒ繧ｯ繝ｪ繧｢縺吶ｋ縺溘ａ
  showTable = true,
  onToggleTable
}: any) => {
  console.debug('[UnifiedSemanticEditor] Component rendered');

  // 陦悟炎髯､髢｢謨ｰ
  const deleteRow = (globalIndex) => {
    const row = allSemanticData[globalIndex];
    if (!row) return;
    const { originalSlideIndex, localIndex } = row;
    const currentSlideData = semanticData[originalSlideIndex] || [];
    const newSlideData = currentSlideData.filter((_: any, idx: any) => idx !== localIndex);
    // 譖ｴ譁ｰ繧ｳ繝ｼ繝ｫ繝舌ャ繧ｯ繧定ｦｪ縺ｫ貂｡縺励※繝・・繧ｿ繧貞渚譏
    if (typeof onSemanticChange === 'function') {
      onSemanticChange(originalSlideIndex, newSlideData);
    }
    // 驕ｸ謚樒憾諷九′蜑企勁縺輔ｌ縺溯｡後ｒ謖・＠縺ｦ縺・◆繧芽ｧ｣髯､
    if (selectedSemanticRow === globalIndex) {
      setSelectedSemanticRow(null);
    }
    // 隍・焚驕ｸ謚樣・蛻励↓繧ょ性縺ｾ繧後※縺・ｌ縺ｰ蜑企勁
    if (selectedSemanticRows && selectedSemanticRows.length > 0) {
      setSelectedSemanticRows(selectedSemanticRows.filter(i => i !== globalIndex));
    }
    // 繧ゅ＠ setSemanticHighlightedLines 縺梧ｸ｡縺輔ｌ縺ｦ縺・ｌ縺ｰ縲√％縺ｮ陦後↓蟇ｾ蠢懊☆繧九ワ繧､繝ｩ繧､繝郁｡後ｒ蜑企勁縺吶ｋ
    try {
      if (typeof setSemanticHighlightedLines === 'function' && Array.isArray(row.lineRanges)) {
        let indicesToRemove: number[] = [];
        row.lineRanges.forEach(rg => {
          if (typeof rg.start === 'number' && typeof rg.end === 'number') {
            for (let ln = Math.min(rg.start, rg.end); ln <= Math.max(rg.start, rg.end); ln++) {
              indicesToRemove.push(ln - 1);
            }
          }
        });
        setSemanticHighlightedLines((prev: number[]) => (prev || []).filter(i => !indicesToRemove.includes(i)));
      }
    } catch (e) {
      // ignore
    }
  };
  const [editingCell, setEditingCell] = useState(null);
  const [tempValue, setTempValue] = useState('');
  const [hoveredRow, setHoveredRow] = useState(null);
  const tableRef = useRef(null);
  const [draggingRow, setDraggingRow] = useState<{ globalIndex: number; originalSlideIndex: number; localIndex: number } | null>(null);
  const [dragOverRow, setDragOverRow] = useState<number | null>(null);
  
  const [columnWidths, setColumnWidths] = useState({
    select: 40,
    slide: 60,
    startLine: 80,
    endLine: 80,
    subject: 120,
    predicate: 120,
    object: 120,
    metacognition: 140,
    delete: 60
  });

  const beginRowDrag = useCallback((row: any) => (e: React.DragEvent) => {
    try { e.stopPropagation(); } catch {}
    setDraggingRow({ globalIndex: row.globalIndex, originalSlideIndex: row.originalSlideIndex, localIndex: row.localIndex });
    try {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(row.globalIndex));
      e.dataTransfer.setData('application/x-melage-semantic-row', JSON.stringify({
        globalIndex: row.globalIndex,
        originalSlideIndex: row.originalSlideIndex,
        localIndex: row.localIndex
      }));
    } catch {}
  }, []);

  const endRowDrag = useCallback(() => {
    setDraggingRow(null);
    setDragOverRow(null);
  }, []);

  const handleRowDragOver = useCallback((targetRow: any) => (e: React.DragEvent) => {
    if (!draggingRow) return;
    if (draggingRow.originalSlideIndex !== targetRow.originalSlideIndex) return; // 蜷御ｸ繧ｹ繝ｩ繧､繝牙・縺ｮ縺ｿ
    e.preventDefault(); // drop險ｱ蜿ｯ
    setDragOverRow(targetRow.globalIndex);
  }, [draggingRow]);

  const handleRowDrop = useCallback((targetRow: any) => (e: React.DragEvent) => {
    if (!draggingRow) return;
    e.preventDefault();
    setDragOverRow(null);

    if (draggingRow.originalSlideIndex !== targetRow.originalSlideIndex) {
      setDraggingRow(null);
      return;
    }

    const slideIdx = targetRow.originalSlideIndex;
    const arr = Array.isArray(semanticData[slideIdx]) ? [...semanticData[slideIdx]] : [];
    const from = draggingRow.localIndex;
    const to = targetRow.localIndex;
    if (from === to) { setDraggingRow(null); return; }

    // 隕∫ｴ繧偵せ繝ｩ繧､繝牙・縺ｧ荳ｦ縺ｳ譖ｿ縺・    const item = arr.splice(from, 1)[0];
    const adjustedTo = from < to ? to - 1 : to; // 蜿悶ｊ蜃ｺ縺怜ｾ後・繧､繝ｳ繝・ャ繧ｯ繧ｹ陬懈ｭ｣
    arr.splice(adjustedTo, 0, item);
    onSemanticChange(slideIdx, arr);
    setDraggingRow(null);
  }, [draggingRow, semanticData, onSemanticChange]);

  // 陦檎分蜿ｷ縺九ｉ繧ｹ繝ｩ繧､繝臥分蜿ｷ繧定ｨ育ｮ励☆繧矩未謨ｰ
  const getSlideIndexFromLineNumber = useCallback((lineNumber: any, markdown: any) => {
    const lines = markdown.split('\n');
    let currentLine = 0;
    let slideIndex = 0;
    
    for (let i = 0; i < lines.length && currentLine < lineNumber - 1; i++) {
      currentLine++;
      if (lines[i].trim() === '---') {
        slideIndex++;
      }
    }
    
    return slideIndex;
  }, []);

  // 蜈ｨ繧ｹ繝ｩ繧､繝峨・繧ｻ繝槭Φ繝・ぅ繧ｯ繧ｹ繝・・繧ｿ繧堤ｵｱ蜷・  const allSemanticData = useMemo(() => {
    const combinedData: any[] = [];
    (slides as any[]).forEach((slide: any, slideIndex: any) => {
      const slideData = semanticData[slideIndex] || [];
      (slideData as any[]).forEach((row: any, rowIndex: any) => {
        // 髢句ｧ玖｡後°繧峨せ繝ｩ繧､繝臥分蜿ｷ繧定・蜍戊ｨ育ｮ・        const calculatedSlideIndex = getSlideIndexFromLineNumber(row.startLine, markdown);
        combinedData.push({
          ...row,
          slideIndex: calculatedSlideIndex,
          globalIndex: combinedData.length,
          localIndex: rowIndex,
          originalSlideIndex: slideIndex
        });
      });
    });
    return combinedData;
  }, [slides, semanticData, markdown, getSlideIndexFromLineNumber]);

  // 迴ｾ蝨ｨ縺ｮ繧ｹ繝ｩ繧､繝峨・繧ｻ繝槭Φ繝・ぅ繧ｯ繧ｹ陦後ｒ閾ｪ蜍輔せ繧ｯ繝ｭ繝ｼ繝ｫ
  useEffect(() => {
    if (tableRef.current) {
      const currentSlideRows = allSemanticData.filter(row => row.slideIndex === currentSlideIndex);
      if (currentSlideRows.length > 0) {
        const firstRowIndex = currentSlideRows[0].globalIndex;
  const rowElements = (tableRef.current as any).querySelectorAll('tbody tr');
        if (rowElements[firstRowIndex]) {
          rowElements[firstRowIndex].scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }
  }, [currentSlideIndex, allSemanticData]);

  const handleColumnResize = useCallback((columnKey: any, newWidth: any) => {
    setColumnWidths(prev => ({
      ...prev,
      [columnKey]: Math.max(60, newWidth)
    }));
  }, []);

  const updateTextContentForRow = useCallback((row: any, slideIndex: any) => {
    const slideContent = slides[slideIndex]?.content || '';
    const lines = slideContent.split('\n');
    const slideStartLine = calculateSlideStartLine(slideIndex, markdown);
    let textContent = '';
    if (Array.isArray(row.lineRanges)) {
      textContent = row.lineRanges.map(rg => {
        const relStart = rg.start - slideStartLine - 1;
        const relEnd = rg.end - slideStartLine - 1;
        if (relStart >= 0 && relEnd < lines.length) {
          return lines.slice(relStart, relEnd + 1).join('\n');
        }
        return '';
      }).filter(Boolean).join('\n---\n'); // 遽・峇縺斐→縺ｫ蛹ｺ蛻・ｊ繧貞・繧後ｋ萓・    }
    return { ...row, textContent, lastKnownPosition: Array.isArray(row.lineRanges) && row.lineRanges[0] ? row.lineRanges[0].start : undefined };
  }, [slides, markdown]);

  // selectedSemanticRows 縺悟､牙喧縺励◆繧峨∝ｯｾ蠢懊☆繧・markdown 縺ｮ陦後う繝ｳ繝・ャ繧ｯ繧ｹ髮・粋繧貞・險育ｮ励＠縺ｦ貂｡縺・  useEffect(() => {
    if (typeof setSemanticHighlightedLines !== 'function') return;
    try {
      if (!selectedSemanticRows || selectedSemanticRows.length === 0) {
        setSemanticHighlightedLines([]);
        return;
      }
      const indicesSet = new Set<number>();
      selectedSemanticRows.forEach((globalIdx: number) => {
        const r = allSemanticData[globalIdx];
        if (!r) return;
        if (Array.isArray(r.lineRanges)) {
          r.lineRanges.forEach(rg => {
            if (typeof rg.start === 'number' && typeof rg.end === 'number') {
              for (let ln = Math.min(rg.start, rg.end); ln <= Math.max(rg.start, rg.end); ln++) {
                indicesSet.add(ln - 1);
              }
            }
          });
        }
      });
      setSemanticHighlightedLines(Array.from(indicesSet));
    } catch (err) {
      // ignore
    }
  }, [selectedSemanticRows, allSemanticData, setSemanticHighlightedLines]);

  const startEditing = useCallback((globalIndex: any, field: any) => {
    const row = allSemanticData[globalIndex];
    if (!row) return;
    
    // console.log('[UnifiedSemanticEditor] startEditing called, field:', field, 'globalIndex:', globalIndex);
    setEditingCell({ 
      globalIndex, 
      field, 
      slideIndex: row.slideIndex, 
      localIndex: row.localIndex,
      originalSlideIndex: row.originalSlideIndex 
    });
    setTempValue(row[field] || '');
  }, [allSemanticData]);

  const finishEditing = useCallback(() => {
    // console.log('[UnifiedSemanticEditor] finishEditing called, editingCell:', editingCell);
    if (!editingCell) return;
    
    const { slideIndex, localIndex, field, originalSlideIndex } = editingCell;
    const currentSlideData = semanticData[originalSlideIndex] || [];
    
    const updatedRow = {
      ...currentSlideData[localIndex],
      [field]: tempValue
    };
    // startLine/endLine邱ｨ髮・凾縺ｯlineRanges[0]繧呈嶌縺肴鋤縺医ｋ・域圻螳夲ｼ・    if (field === 'startLine' || field === 'endLine') {
      let lr = Array.isArray(updatedRow.lineRanges) && updatedRow.lineRanges.length > 0 ? updatedRow.lineRanges[0] : { start: 0, end: 0 };
      if (field === 'startLine') lr.start = parseInt(tempValue) || lr.start;
      if (field === 'endLine') lr.end = parseInt(tempValue) || lr.end;
      updatedRow.lineRanges = [lr];
    }

    const newSlideData = [...currentSlideData];
    newSlideData[localIndex] = updateTextContentForRow(updatedRow, originalSlideIndex);
    // DEBUG: log the updated row before sending to parent
    try {
      console.debug('[UnifiedSemanticEditor.finishEditing] originalSlideIndex=', originalSlideIndex, 'localIndex=', localIndex, 'updatedRow=', JSON.parse(JSON.stringify(updatedRow)));
      console.debug('[UnifiedSemanticEditor.finishEditing] newSlideData=', JSON.parse(JSON.stringify(newSlideData)));
    } catch (e) {
      console.debug('[UnifiedSemanticEditor.finishEditing] updatedRow=', updatedRow);
      console.debug('[UnifiedSemanticEditor.finishEditing] newSlideData=', newSlideData);
    }

    onSemanticChange(originalSlideIndex, newSlideData);
    setEditingCell(null);
    setTempValue('');
  }, [editingCell, tempValue, semanticData, onSemanticChange, updateTextContentForRow]);

  const addRow = useCallback((slideIndex: any) => {
    try {
      console.log('addRow called with slideIndex:', slideIndex);
      const slideStartLine = calculateSlideStartLine(slideIndex, markdown);
      const newRow = {
        id: Date.now() + Math.random(),
        subject: '',
        predicate: '',
        object: '',
        metacognition: '',
        visibility: '',
        startLine: slideStartLine + 1,
        endLine: slideStartLine + 1,
        textContent: '',
        lastKnownPosition: slideStartLine + 1
      };
      const currentSlideData = semanticData[slideIndex] || [];
      // console.log('currentSlideData:', currentSlideData);
      onSemanticChange(slideIndex, [...currentSlideData, newRow]);
    } catch (e) {
      const err = e as any;
      console.error('addRow error:', err);
      alert('addRow error: ' + (err && err.message ? err.message : String(err)));
    }
  }, [markdown, semanticData, onSemanticChange]);

  // --- renderCell: 繧ｻ繝ｫ謠冗判 ---
  const renderCell = useCallback((globalIndex: any, field: any, value: any, row: any) => {
    const isEditing = editingCell?.globalIndex === globalIndex && editingCell?.field === field;
    if (isEditing) {
      const unifiedHeight = '24px';
      const unifiedLineHeight = '16px';
      if (field === 'startLine' || field === 'endLine') {
        // lineRanges繝ｪ繧ｹ繝育ｷｨ髮・I
        const lrList = Array.isArray(row.lineRanges) ? row.lineRanges : [];
        const handleRangeChange = (idx: number, key: 'start'|'end', val: string) => {
          const newRanges = lrList.map((r, i) => i === idx ? { ...r, [key]: parseInt(val) || 0 } : r);
          const updatedRow = { ...row, lineRanges: newRanges };
          if (typeof onSemanticChange === 'function') {
            onSemanticChange(row.originalSlideIndex, [updatedRow], row.localIndex);
          }
        };
        const handleAddRange = () => {
          const newRanges = [...lrList, { start: 1, end: 1 }];
          const updatedRow = { ...row, lineRanges: newRanges };
          if (typeof onSemanticChange === 'function') {
            onSemanticChange(row.originalSlideIndex, [updatedRow], row.localIndex);
          }
        };
        const handleRemoveRange = (idx: number) => {
          const newRanges = lrList.filter((_, i) => i !== idx);
          const updatedRow = { ...row, lineRanges: newRanges };
          if (typeof onSemanticChange === 'function') {
            onSemanticChange(row.originalSlideIndex, [updatedRow], row.localIndex);
          }
        };
        return (
          <div style={{ minWidth: 120 }}>
            {lrList.map((rg, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', marginBottom: 2 }}>
                <input
                  type="number"
                  value={rg.start}
                  onChange={e => handleRangeChange(idx, 'start', e.target.value)}
                  style={{ width: 50, marginRight: 4 }}
                />
                縲・                <input
                  type="number"
                  value={rg.end}
                  onChange={e => handleRangeChange(idx, 'end', e.target.value)}
                  style={{ width: 50, marginLeft: 4, marginRight: 4 }}
                />
                <button onClick={() => handleRemoveRange(idx)} style={{ color: 'red', marginLeft: 2 }}>ﾃ・/button>
              </div>
            ))}
            <button onClick={handleAddRange} style={{ fontSize: 12, marginTop: 2 }}>・狗ｯ・峇霑ｽ蜉</button>
          </div>
        );
      }
      if (field === 'metacognition') {
        const areaCount = metaCognitionAreaCount;
        const handleBlur = () => {
          if (setHighlightedMetaAreas) setHighlightedMetaAreas([]);
          finishEditing();
        };
        const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
          setTempValue(e.target.value);
          if (setHighlightedMetaAreas) {
            const idx = parseInt(e.target.value);
            setHighlightedMetaAreas(isNaN(idx) ? [] : [idx - 1]);
          }
        };
        return (
          <select
            value={tempValue}
            onChange={handleChange}
            onBlur={handleBlur}
            onKeyDown={(e: any) => { if (e.key === 'Enter') { e.preventDefault(); handleBlur(); } }}
            autoFocus
            className="border border-gray-300 rounded px-1 py-0.5 bg-white text-sm"
            style={{ fontSize: '12px', minWidth: 0, height: unifiedHeight, lineHeight: unifiedLineHeight, width: '100%', boxSizing: 'border-box' }}
          >
            <option value="">荳堺ｽｿ逕ｨ</option>
            {Array.from({ length: areaCount }, (_, idx) => (
              <option key={idx + 1} value={String(idx + 1)}>
                萓宮idx + 1}
              </option>
            ))}
          </select>
        );
      }
      if (field === 'slide') {
        const handleBlur = () => finishEditing();
        const handleKeyDown = (e) => {
          if (e.key === 'Enter') finishEditing();
        };
        return (
          <input
            type="number"
            value={tempValue}
            onChange={(e) => setTempValue(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            autoFocus
            className="border border-gray-300 rounded px-1 py-0.5 bg-white text-sm"
            style={{ fontSize: '12px', minWidth: 0, height: unifiedHeight, lineHeight: unifiedLineHeight, width: '100%', boxSizing: 'border-box' }}
          />
        );
      }
      const handleBlur = (e: React.FocusEvent) => {
        const relatedTarget = e.relatedTarget as HTMLElement;
        if (relatedTarget && (
          relatedTarget.classList.contains('vis-network') ||
          relatedTarget.closest('.vis-network') ||
          relatedTarget.closest('.network-visualization')
        )) {
          const currentTarget = e.currentTarget as HTMLElement;
          setTimeout(() => {
            currentTarget?.focus();
          }, 0);
          return;
        }
        finishEditing();
      };
      const handleKeyDown = (e) => {
        if (e.key === 'Enter' && field !== 'subject' && field !== 'predicate' && field !== 'object') {
          e.preventDefault();
          finishEditing();
        }
      };

      if (field === 'subject' || field === 'predicate' || field === 'object') {
        return (
          <textarea
            value={tempValue}
            onChange={(e) => setTempValue(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            autoFocus
            className="border border-gray-300 rounded px-1 py-0.5 bg-white text-sm whitespace-pre-wrap break-words"
            style={{ fontSize: '12px', minWidth: 0, width: '100%', boxSizing: 'border-box', resize: 'none', overflow: 'hidden' }}
            rows={1}
            ref={(el) => {
              if (!el) return;
              el.style.height = 'auto';
              el.style.height = `${el.scrollHeight}px`;
            }}
            onInput={(e: any) => {
              const el = e.currentTarget as HTMLTextAreaElement;
              el.style.height = 'auto';
              el.style.height = `${el.scrollHeight}px`;
            }}
          />
        );
      }

      return (
        <input
          type="text"
          value={tempValue}
          onChange={(e) => setTempValue(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          autoFocus
          className="border border-gray-300 rounded px-1 py-0.5 bg-white text-sm"
          style={{ fontSize: '12px', minWidth: 0, height: unifiedHeight, lineHeight: unifiedLineHeight, width: '100%', boxSizing: 'border-box' }}
        />
      );
    }
    
  // 邨ｱ荳鬮倥＆
  const unifiedHeight = '24px';
  const unifiedLineHeight = '16px';
  const commonClasses = "whitespace-pre-wrap break-words px-1 py-0.5 text-sm cursor-pointer text-gray-900 border border-gray-300 rounded bg-white min-w-0";
  const commonStyle = { height: unifiedHeight, lineHeight: unifiedLineHeight, minHeight: 0, width: '100%', boxSizing: 'border-box' } as React.CSSProperties;
    switch (field) {
      case 'startLine':
      case 'endLine':
        // lineRanges繝ｪ繧ｹ繝医ｒ縲・0縲・2, 20縲・2縲榊ｽ｢蠑上〒陦ｨ遉ｺ・亥ｹ・ｶ・℃譎ゅ・逵∫払・・        if (Array.isArray(row.lineRanges)) {
          const displayText = row.lineRanges.map(rg => `${rg.start}縲・{rg.end}`).join(', ');
          return (
            <div
              className={commonClasses}
              style={{
                ...commonStyle,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
              title={displayText}
              onClick={() => startEditing(globalIndex, field)}
            >
              {displayText}
            </div>
          );
        }
        return <div className={commonClasses} style={commonStyle} onClick={() => startEditing(globalIndex, field)} />;
      case 'subject':
      case 'predicate':
      case 'object':
        return (
          <div
            className={commonClasses}
            style={{
              ...commonStyle,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
            title={value || ''}
            onClick={() => startEditing(globalIndex, field)}
          >
            {value}
          </div>
        );
      case 'slide':
        return (
          <div className={commonClasses} style={commonStyle} onClick={() => startEditing(globalIndex, field)}>{value}</div>
        );
      case 'metacognition': {
        // 繧ｯ繝ｪ繝・け縺ｧ邱ｨ髮・Δ繝ｼ繝峨↓蜈･繧具ｼ磯伜沺逡ｪ蜿ｷ驕ｸ謚朸I縺ｫ蛻・ｊ譖ｿ繧上ｋ・・        // 菫晏ｭ倥＆繧後※縺・ｋ蛟､縺ｯ 1-based ("1" = 鬆伜沺1) 縺ｮ縺溘ａ縲∬｡ｨ遉ｺ蛛ｴ縺ｧ繧ｯ繝ｪ繝・け繧ｹ繧ｿ繝ｼ繝域凾縺ｫ
        // MetaCognitionPanel 縺ｫ貂｡縺吶う繝ｳ繝・ャ繧ｯ繧ｹ縺ｯ 0-based 縺ｫ螟画鋤縺吶ｋ縲・        const areaNums = (String(value || '').split(',')
          .map((v: any) => parseInt(v))
          .filter((n: any) => !isNaN(n))
          .map((n: number) => n - 1)
          .filter((n: number) => n >= 0)
        );
        const handleClick = () => {
          if (setHighlightedMetaAreas) setHighlightedMetaAreas(areaNums);
          startEditing(globalIndex, field);
        };
        return (
          <div
            className={commonClasses}
            style={commonStyle}
            tabIndex={0}
            onClick={handleClick}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') handleClick(); }}
            role="button"
            aria-label="繝｡繧ｿ隱咲衍鬆伜沺繧堤ｷｨ髮・
          >
            {value && value.trim() !== ''
              ? value.split(',').map((v: any, i: any) => (
                  <span key={i} style={{ display: 'inline-block', marginRight: 2, padding: '1px 6px', borderRadius: 4, background: '#e5e7eb', color: '#222', fontSize: '12px', lineHeight: unifiedLineHeight }}>萓宮v}</span>
                ))
              : '荳堺ｽｿ逕ｨ'}
          </div>
        );
      }
      default:
        return (
          <div className={commonClasses} style={commonStyle} onClick={() => startEditing(globalIndex, field)}>{value}</div>
        );
    }
  }, [editingCell, tempValue, allSemanticData, selectedSemanticRow, semanticData]);

  const getRowBgColor = useCallback((row: any, globalIndex: any, isSelected: any, isHovered: any) => {
    // 蜿ｳ繧ｯ繝ｪ繝・け譎ゅ・蠑ｷ隱ｿ陦ｨ遉ｺ縺梧怙蜆ｪ蜈・    if (highlightedSemanticRows && highlightedSemanticRows.includes(globalIndex)) {
      return 'bg-yellow-100';
    }
    if (isSelected) return styles.semantic.selected;
    if (isHovered) return styles.semantic.hovered;
    const visibility = row.visibility;
    if (visibility === 'implicit') return styles.semantic.implicit;
    if (visibility === 'explicit') return styles.semantic.explicit;
    return '';
  }, [highlightedSemanticRows]);

  const isTableVisible = showTable ?? true;
  const toggleLabel = isTableVisible ? '繧ｻ繝槭Φ繝・ぅ繧ｯ繧ｹ陦ｨ繧帝撼陦ｨ遉ｺ' : '繧ｻ繝槭Φ繝・ぅ繧ｯ繧ｹ陦ｨ繧定｡ｨ遉ｺ';

  const toggleControl = typeof onToggleTable === 'function' ? (
    <button
      type="button"
      onClick={onToggleTable}
      className="text-sm px-3 py-1 border border-gray-300 rounded bg-white hover:bg-gray-100 text-gray-700"
      aria-pressed={isTableVisible}
    >
      {toggleLabel}
    </button>
  ) : null;

  return (
    <div 
      className="h-full flex flex-col"
      onContextMenu={(e) => e.preventDefault()}
    >
      {isTableVisible ? (
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold">繧ｻ繝槭Φ繝・ぅ繧ｯ繧ｹ荳隕ｧ</h3>
          {toggleControl}
        </div>
      ) : (
        toggleControl && (
          <div className="flex justify-end mb-4">
            {toggleControl}
          </div>
        )
      )}

      {isTableVisible && (
        <div className="overflow-auto border border-gray-300 rounded" ref={tableRef} style={{ flex: '0 0 45%', minHeight: 0 }}>
        <table className="w-full text-sm" style={{ tableLayout: 'fixed' }}>
          <thead className="bg-gray-100 sticky top-0">
            <tr>
              <th className="border border-gray-300 p-2 text-center" style={{ width: `${columnWidths.select}px` }}>
                驕ｸ謚・              </th>
              <th className="border border-gray-300 p-2 text-center" style={{ width: `${columnWidths.slide}px` }}>
                繧ｹ繝ｩ繧､繝・              </th>
              {['startLine', 'endLine', 'subject', 'predicate', 'object', 'metacognition'].map(key => (
                <th key={key} className="border border-gray-300 p-2 text-center relative" style={{ width: `${columnWidths[key]}px` }}>
                  {key === 'startLine' ? '髢句ｧ玖｡・ :
                   key === 'endLine' ? '邨ゆｺ・｡・ :
                   key === 'subject' ? '荳ｻ隱・ :
                   key === 'predicate' ? '霑ｰ隱・ :
                   key === 'object' ? '逶ｮ逧・ｪ・ :
                   key === 'metacognition' ? '繝｡繧ｿ隱咲衍遏･隴・ :
                   '鬘募惠諤ｧ'}
                  <ColumnResizer columnKey={key} columnWidths={columnWidths} onResize={handleColumnResize} />
                </th>
              ))}
              <th className="border border-gray-300 p-2 text-center" style={{ width: `${columnWidths.delete}px` }}>
                蜑企勁
              </th>
            </tr>
          </thead>
          <tbody>
            {allSemanticData.map((row) => {
              // isSelected 縺ｯ蜊倅ｸ驕ｸ謚・selectedSemanticRow) 縺九∬､・焚驕ｸ謚・selectedSemanticRows) 縺ｮ縺・★繧後°縺ｫ蜷ｫ縺ｾ繧後ｋ蝣ｴ蜷医↓ true
              const isSelected = selectedSemanticRow === row.globalIndex || selectedSemanticRows.includes(row.globalIndex);
              const isHovered = hoveredRow === row.globalIndex;
              const rowBgColor = getRowBgColor(row, row.globalIndex, isSelected, isHovered);
              return (
                <tr 
                  key={row.globalIndex}
                  className={`${styles.semantic.rowBase} ${rowBgColor}`}
                  onMouseEnter={() => setHoveredRow(row.globalIndex)}
                  onMouseLeave={() => setHoveredRow(null)}
                  onDragOver={handleRowDragOver(row)}
                  onDrop={handleRowDrop(row)}
                  style={{ outline: dragOverRow === row.globalIndex ? '2px dashed #93c5fd' : undefined }}
                >
                  <td className="border border-gray-300 p-2 text-center">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onClick={(e) => { e.stopPropagation(); }}
                      onChange={() => {
                        // compute absolute line indices (zero-based) for this row from lineRanges
                        const indices: number[] = [];
                        if (Array.isArray(row.lineRanges)) {
                          try {
                            console.log('[checkbox] row.lineRanges=', row.lineRanges);
                          } catch {}
                          row.lineRanges.forEach(rg => {
                            if (typeof rg.start === 'number' && typeof rg.end === 'number') {
                              for (let ln = Math.min(rg.start, rg.end); ln <= Math.max(rg.start, rg.end); ln++) {
                                indices.push(ln - 1); // convert 1-based -> 0-based
                              }
                            }
                          });
                        }
                        
                        try {
                          console.log('[checkbox] computed indices (0-based)=', indices);
                        } catch {}

                        if (isSelected) {
                          // currently selected -> unselect
                          setSelectedSemanticRows((prev: number[] = []) => prev.filter(i => i !== row.globalIndex));
                          setSelectedSemanticRow((prev) => (prev === row.globalIndex ? null : prev));
                          setHighlightedMetaAreas([]);
                          if (typeof setSemanticHighlightedLines === 'function' && indices.length > 0) {
                            setSemanticHighlightedLines((prev: number[] = []) => prev.filter(i => !indices.includes(i)));
                          }
                        } else {
                          // currently not selected -> add
                          setSelectedSemanticRows((prev: number[] = []) => Array.from(new Set([...(prev || []), row.globalIndex])));
                          setSelectedSemanticRow(row.globalIndex);
                          if (row?.metacognition && String(row.metacognition).trim() !== '') {
                            const first = String(row.metacognition).split(',')[0];
                            const idx = parseInt(first);
                            if (!isNaN(idx)) {
                              setHighlightedMetaAreas([idx - 1]);
                            } else {
                              setHighlightedMetaAreas([]);
                            }
                          } else {
                            setHighlightedMetaAreas([]);
                          }
                          if (typeof setSemanticHighlightedLines === 'function' && indices.length > 0) {
                            setSemanticHighlightedLines((prev: number[] = []) => Array.from(new Set([...(prev || []), ...indices])));
                          }
                          
                          // 蜿ｳ繧ｯ繝ｪ繝・け繝｡繝九Η繝ｼ縺悟ｭ伜惠縺吶ｋ蝣ｴ蜷医√％縺ｮ陦後→蜿ｳ繧ｯ繝ｪ繝・け菴咲ｽｮ繧貞ｯｾ蠢應ｻ倥￠
                          if (slideContentContextMenu) {
                            const { originalSlideIndex, localIndex } = row;
                            const currentSlideData = semanticData[originalSlideIndex] || [];
                            const targetRow = currentSlideData[localIndex];
                            if (targetRow) {
                              if (!Array.isArray(targetRow.lineRanges)) {
                                targetRow.lineRanges = [];
                              }
                              
                              // 隍・焚陦悟ｯｾ蠢懶ｼ喩lobalLineIndices驟榊・縺後≠繧句ｴ蜷医・縺昴ｌ繧剃ｽｿ逕ｨ
                              if (Array.isArray(slideContentContextMenu.globalLineIndices) && slideContentContextMenu.globalLineIndices.length > 0) {
                                // 隍・焚陦後ｒ縺ｾ縺ｨ繧√※1縺､縺ｮ遽・峇縺ｨ縺励※霑ｽ蜉
                                const minLine = Math.min(...slideContentContextMenu.globalLineIndices);
                                const maxLine = Math.max(...slideContentContextMenu.globalLineIndices);
                                targetRow.lineRanges.push({ start: minLine, end: maxLine });
                              } else if (slideContentContextMenu.globalLineIdx !== undefined) {
                                // 蠕梧婿莠呈鋤・壼腰荳陦後・蝣ｴ蜷・                                targetRow.lineRanges.push({ start: slideContentContextMenu.globalLineIdx, end: slideContentContextMenu.globalLineIdx });
                              }
                              
                              targetRow.visibility = 'explicit';
                              const newSlideData = [...currentSlideData];
                              newSlideData[localIndex] = targetRow;
                              if (typeof onSemanticChange === 'function') {
                                onSemanticChange(originalSlideIndex, newSlideData);
                              }
                            }
                            
                            // 蟇ｾ蠢應ｻ倥￠蠕後∝承繧ｯ繝ｪ繝・け迥ｶ諷九→saved-selection繧偵け繝ｪ繧｢
                            if (typeof setSlideContentContextMenu === 'function') {
                              setSlideContentContextMenu(null);
                            }
                            if (typeof setHighlightedSemanticRows === 'function') {
                              setHighlightedSemanticRows([]);
                            }
                            if (typeof clearSavedSelection === 'function') {
                              clearSavedSelection();
                            }
                          }
                        }
                      }}
                      className="cursor-pointer"
                    />
                  </td>
                  <td className="border border-gray-300 p-0">
                    {renderCell(row.globalIndex, 'slide', row.slideIndex + 1, row)}
                  </td>
                  {['startLine', 'endLine', 'subject', 'predicate', 'object', 'metacognition'].map(field => (
                    <td key={field} className="border border-gray-300 p-0">
                      {renderCell(row.globalIndex, field, row[field], row)}
                    </td>
                  ))}
                  <td className="border border-gray-300 p-2 text-center">
                    <button
                      type="button"
                      onClick={() => deleteRow(row.globalIndex)}
                      className="text-red-500 hover:text-red-700 text-xs"
                      title="蜑企勁"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              );
            })}
            
            <tr className="bg-gray-50 hover:bg-gray-100">
              <td colSpan={8} className="border border-gray-300 p-2 text-center">
                <button
                  type="button"
                  onClick={(e) => {
                    // console.log('[UnifiedSemanticEditor] 陦後ｒ霑ｽ蜉 button clicked', e.target);
                    addRow(currentSlideIndex);
                  }}
                  className="flex items-center justify-center w-full py-1 text-blue-600 hover:text-blue-800 font-medium"
                  title="譁ｰ縺励＞陦後ｒ霑ｽ蜉"
                >
                  <Plus size={16} className="mr-1" />
                  陦後ｒ霑ｽ蜉
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        </div>
      )}

      <div className="overflow-auto" style={{ flex: isTableVisible ? '1 1 0%' : '1 1 100%', minHeight: 0 }}>
        <NetworkVisualization 
          semanticData={semanticData}
          currentSlideIndex={currentSlideIndex}
          selectedSemanticRow={selectedSemanticRow}
          editingCell={editingCell}
          setTempValue={setTempValue}
          onSemanticChange={onSemanticChange}
          slideContentContextMenu={slideContentContextMenu}
          setSlideContentContextMenu={setSlideContentContextMenu}
          setHighlightedSemanticRows={setHighlightedSemanticRows}
          setSemanticHighlightedLines={setSemanticHighlightedLines}
          setSelectedSemanticRows={setSelectedSemanticRows}
          metaCognitionContextMenu={metaCognitionContextMenu}
          setMetaCognitionContextMenu={setMetaCognitionContextMenu}
          setHighlightedMetaAreas={setHighlightedMetaAreas}
          clearSavedSelection={clearSavedSelection}
          onNodeLabelChange={(oldLabel, newLabel) => {
            try {
              if (!oldLabel || oldLabel === newLabel) return;
              // Update all semantic rows that reference this node id (subject/object)
              const slidesToUpdate: Record<string, any[]> = {};
              Object.entries(semanticData).forEach(([sIdx, sArr]) => {
                const arr = Array.isArray(sArr) ? sArr : [];
                let changed = false;
                const newArr = arr.map((row: any) => {
                  let updated = row;
                  if (row && row.subject === oldLabel) { updated = { ...updated, subject: newLabel }; changed = true; }
                  if (row && row.object === oldLabel) { updated = { ...updated, object: newLabel }; changed = true; }
                  // update textContent/derived fields if needed
                  if (changed) {
                    try {
                      return updateTextContentForRow(updated, Number(sIdx));
                    } catch (e) {
                      return updated;
                    }
                  }
                  return row;
                });
                if (changed) slidesToUpdate[sIdx] = newArr;
              });
              Object.entries(slidesToUpdate).forEach(([sIdx, newArr]) => {
                if (typeof onSemanticChange === 'function') {
                  onSemanticChange(Number(sIdx), newArr);
                }
              });
            } catch (e) {
              console.error('[UnifiedSemanticEditor] onNodeLabelChange error:', e);
            }
          }}
          onEdgeLabelChange={(edgeId, newLabel) => {
            try {
              if (edgeId == null) return;
              const slidesToUpdate: Record<string, any[]> = {};
              Object.entries(semanticData).forEach(([sIdx, sArr]) => {
                const arr = Array.isArray(sArr) ? sArr : [];
                let changed = false;
                const newArr = arr.map((row: any) => {
                  if (!row) return row;
                  if (row.id === edgeId) {
                    changed = true;
                    const updated = { ...row, predicate: newLabel };
                    try { return updateTextContentForRow(updated, Number(sIdx)); } catch (e) { return updated; }
                  }
                  return row;
                });
                if (changed) slidesToUpdate[sIdx] = newArr;
              });
              Object.entries(slidesToUpdate).forEach(([sIdx, newArr]) => {
                if (typeof onSemanticChange === 'function') {
                  onSemanticChange(Number(sIdx), newArr);
                }
              });
            } catch (e) {
              console.error('[UnifiedSemanticEditor] onEdgeLabelChange error:', e);
            }
          }}
        />
      </div>
    </div>
  );
};

// ==================== 繝阪ャ繝医Ρ繝ｼ繧ｯ繝薙ず繝･繧｢繝ｩ繧､繧ｼ繝ｼ繧ｷ繝ｧ繝ｳ繧ｳ繝ｳ繝昴・繝阪Φ繝・====================
const NetworkVisualization = ({ semanticData, currentSlideIndex, selectedSemanticRow, editingCell, setTempValue, onNodeLabelChange, onEdgeLabelChange, onSemanticChange, slideContentContextMenu, setSlideContentContextMenu, setHighlightedSemanticRows, setSemanticHighlightedLines, setSelectedSemanticRows, metaCognitionContextMenu, setMetaCognitionContextMenu, setHighlightedMetaAreas, clearSavedSelection }) => {
  const networkRef = useRef(null);
  const networkInstanceRef = useRef<any>(null);
  const nodesDSRef = useRef<any>(null);
  const edgesDSRef = useRef<any>(null);
  const [networkError, setNetworkError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingNodeValue, setEditingNodeValue] = useState<string>('');
  const [editingNodeStyle, setEditingNodeStyle] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [editingEdgeId, setEditingEdgeId] = useState<any>(null);
  const [editingEdgeValue, setEditingEdgeValue] = useState<string>('');
  const [editingEdgeStyle, setEditingEdgeStyle] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [edgeContextMenu, setEdgeContextMenu] = useState<{
    x: number;
    y: number;
    edgeId: any;
    slideIndex: number | null;
    rowIndex: number | null;
    lineRanges?: Array<{ start: number; end: number }>;
    hasAssociation: boolean;
  } | null>(null);
  const [nodeContextMenu, setNodeContextMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null);
  
  // 繧ｨ繝・ず霑ｽ蜉繝｢繝ｼ繝臥畑縺ｮ迥ｶ諷・  const [isAddingEdge, setIsAddingEdge] = useState<boolean>(false);
  const [addEdgeFromNode, setAddEdgeFromNode] = useState<string | null>(null);
  const [addEdgeToNode, setAddEdgeToNode] = useState<string | null>(null);
  const [addEdgeMousePos, setAddEdgeMousePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const addEdgeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  
  // editingCell 縺ｨ setTempValue 縺ｮ譛譁ｰ蛟､繧剃ｿ晄戟縺吶ｋ ref
  const editingCellRef = useRef(editingCell);
  const setTempValueRef = useRef(setTempValue);
  
  // 迥ｶ諷区峩譁ｰ髢｢謨ｰ縺ｸ縺ｮ蜿ら・繧剃ｿ晄戟
  const setEditingNodeIdRef = useRef(setEditingNodeId);
  const setEditingNodeValueRef = useRef(setEditingNodeValue);
  const setEditingNodeStyleRef = useRef(setEditingNodeStyle);
  const setEditingEdgeIdRef = useRef(setEditingEdgeId);
  const setEditingEdgeValueRef = useRef(setEditingEdgeValue);
  const setEditingEdgeStyleRef = useRef(setEditingEdgeStyle);
  
  // 繧ｨ繝・ず霑ｽ蜉繝｢繝ｼ繝臥畑縺ｮref
  const isAddingEdgeRef = useRef(isAddingEdge);
  const addEdgeFromNodeRef = useRef(addEdgeFromNode);
  const completeAddEdgeRef = useRef<any>(null);
  const slideContentContextMenuRef = useRef<any>(null);
  const metaCognitionContextMenuRef = useRef<any>(null);
  const edgeMetaInfoRef = useRef<Record<string, string>>({});
  const orphanNodesRef = useRef<Set<string>>(new Set());
  const semanticDataRef = useRef(semanticData);
  const rebuildNetworkDataRef = useRef<() => void>(() => {});

  const getContextMenuPosition = useCallback((params: any) => {
    const event = params?.event?.srcEvent as MouseEvent | PointerEvent | undefined;
    if (event && typeof event.clientX === 'number' && typeof event.clientY === 'number') {
      return { x: event.clientX, y: event.clientY };
    }

    const container = networkRef.current as HTMLElement | null;
    const rect = container?.getBoundingClientRect();

    if (params?.pointer?.DOM && rect) {
      return {
        x: rect.left + params.pointer.DOM.x,
        y: rect.top + params.pointer.DOM.y
      };
    }

    if (params?.pointer?.canvas && rect) {
      const network = networkInstanceRef.current;
      if (network && typeof network.canvasToDOM === 'function') {
        const domPos = network.canvasToDOM(params.pointer.canvas);
        return {
          x: rect.left + domPos.x,
          y: rect.top + domPos.y
        };
      }
    }

    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  }, []);

  const drawEdgeMetaBadges = useCallback((ctx: CanvasRenderingContext2D) => {
    const network = networkInstanceRef.current;
    const edgesDS = edgesDSRef.current;
    const metaInfo = edgeMetaInfoRef.current;
    if (!network || !edgesDS || !metaInfo || Object.keys(metaInfo).length === 0) {
      return;
    }

    const drawCircle = (edge: any, label: string) => {
      if (!edge || !label) return;
      try {
        const positions = network.getPositions([edge.from, edge.to]);
        const fromPos = positions[edge.from];
        const toPos = positions[edge.to];
        if (!fromPos || !toPos) return;
        const dx = toPos.x - fromPos.x;
        const dy = toPos.y - fromPos.y;
        const ratioAlongEdge = 0.72; // 繝ｩ繝吶Ν縺ｨ驥阪↑繧峨↑縺・ｽ咲ｽｮ
        const baseX = fromPos.x + dx * ratioAlongEdge;
        const baseY = fromPos.y + dy * ratioAlongEdge;
        const radius = 18;

        ctx.save();
        ctx.beginPath();
        ctx.fillStyle = 'rgba(37,99,235,0.9)';
        ctx.strokeStyle = '#1d4ed8';
        ctx.lineWidth = 2;
        ctx.arc(baseX, baseY, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '12px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, baseX, baseY);
        ctx.restore();
      } catch (err) {
        console.warn('[NetworkVisualization] drawEdgeMetaBadges error:', err);
      }
    };

    Object.entries(metaInfo).forEach(([edgeId, label]) => {
      if (!label) return;
      let edge = edgesDS.get(edgeId);
      if (!edge) {
        const numericId = Number(edgeId);
        if (!Number.isNaN(numericId)) {
          edge = edgesDS.get(numericId);
        }
      }
      if (edge) {
        drawCircle(edge, label);
      }
    });
  }, []);

  const updateEdgeMetaInfo = useCallback(() => {
    const edgesDS = edgesDSRef.current;
    if (!edgesDS) return;

    const slideData = Array.isArray(semanticData?.[currentSlideIndex]) ? semanticData[currentSlideIndex] : [];
    const metaMap: Record<string, string> = {};

    slideData.forEach((row: any) => {
      if (!row || !row.metacognition) return;
      const metaNumbers = String(row.metacognition)
        .split(',')
        .map((v: any) => parseInt(String(v).trim(), 10))
        .filter((n: number) => !Number.isNaN(n) && n > 0);
      if (metaNumbers.length === 0) return;
      const label = metaNumbers.map((n: number) => `萓・{n}`).join(',');

      if (row.id != null) {
        metaMap[row.id] = label;
      } else if (row.subject && row.object) {
        const matches = edgesDS.get({
          filter: (edge: any) => edge.from === row.subject && edge.to === row.object
        });
        if (Array.isArray(matches)) {
          matches.forEach((edge: any) => {
            if (edge && edge.id != null) {
              metaMap[edge.id] = label;
            }
          });
        }
      }
    });

    edgeMetaInfoRef.current = metaMap;
    const network = networkInstanceRef.current;
    if (network) {
      try { network.redraw(); } catch (e) {}
    }
  }, [semanticData, currentSlideIndex]);

  const rebuildNetworkData = useCallback(() => {
    const nodesDS = nodesDSRef.current;
    const edgesDS = edgesDSRef.current;
    if (!nodesDS || !edgesDS) {
      return;
    }

    try {
      const nodes: any[] = [];
      const edges: any[] = [];
      const nodeMap = new Map<string, any>();
      let fallbackEdgeCounter = 0;

      const selectedNodeIds = new Set<string>();
      try {
        if (typeof selectedSemanticRow === 'number' && selectedSemanticRow !== null) {
          let global = 0;
          for (const [sIdx, sData] of Object.entries(semanticData as any)) {
            const arr = Array.isArray(sData) ? (sData as any[]) : [];
            for (let r = 0; r < arr.length; r++) {
              if (global === selectedSemanticRow) {
                const row = arr[r];
                if (row && row.subject) selectedNodeIds.add(row.subject);
                if (row && row.object) selectedNodeIds.add(row.object);
                break;
              }
              global++;
            }
            if (selectedNodeIds.size > 0) break;
          }
        }
      } catch (e) {
        // ignore errors when computing selected node ids
      }

      Object.entries((semanticData as any) || {}).forEach(([slideIndex, slideData]: any) => {
        slideData?.forEach((row: any, rowIdx: number) => {
          if (!row?.subject || !row?.object) return;
          const predicateLabel = row.predicate || '';

          if (!nodeMap.has(row.subject)) {
            const node = {
              id: row.subject,
              label: row.subject,
              shape: 'box',
              color: (selectedNodeIds.has(row.subject) ? {
                background: '#fde68a',
                border: '#92400e',
                highlight: { background: '#f59e0b', border: '#92400e' }
              } : {
                background: '#86efac',
                border: '#1f2937',
                highlight: { background: '#22c55e', border: '#111827' }
              }),
              font: {
                color: '#1f2937',
                size: 14,
                face: 'sans-serif'
              },
              widthConstraint: {
                minimum: 60,
                maximum: 200
              }
            };
            nodes.push(node);
            nodeMap.set(row.subject, node);
          }

          if (!nodeMap.has(row.object)) {
            const node = {
              id: row.object,
              label: row.object,
              shape: 'box',
              color: (selectedNodeIds.has(row.object) ? {
                background: '#fde68a',
                border: '#92400e',
                highlight: { background: '#f59e0b', border: '#92400e' }
              } : {
                background: '#86efac',
                border: '#1f2937',
                highlight: { background: '#22c55e', border: '#111827' }
              }),
              font: {
                color: '#1f2937',
                size: 14,
                face: 'sans-serif'
              },
              widthConstraint: {
                minimum: 60,
                maximum: 200
              }
            };
            nodes.push(node);
            nodeMap.set(row.object, node);
          }

          const visibility = row.visibility;
          const edgeColor = {
            color: '#000000',
            highlight: '#000000',
            hover: '#000000'
          };
          if (visibility === 'explicit') {
            edgeColor.color = '#86efac';
            edgeColor.highlight = '#4ade80';
            edgeColor.hover = '#22c55e';
          } else if (visibility === 'implicit') {
            edgeColor.color = '#7dd3fc';
            edgeColor.highlight = '#38bdf8';
            edgeColor.hover = '#0ea5e9';
          }
          const edgeHasEmphasis = visibility === 'explicit' || visibility === 'implicit';
          const isMetaUnused = !row.metacognition || String(row.metacognition).trim() === '';
          const fallbackEdgeId = `edge_${slideIndex}_${rowIdx}_${fallbackEdgeCounter++}`;
          const thisEdgeId = row.id != null ? row.id : fallbackEdgeId;
          const edgeConfig = {
            id: thisEdgeId,
            from: row.subject,
            to: row.object,
            label: predicateLabel,
            arrows: {
              to: {
                enabled: true,
                type: 'arrow',
                scaleFactor: 1
              }
            },
            color: edgeColor,
            shadow: {
              enabled: edgeHasEmphasis,
              color: '#000000',
              size: edgeHasEmphasis ? 2 : 0,
              x: 0,
              y: 0
            },
            dashes: isMetaUnused ? [5, 5] : false,
            font: {
              color: '#374151',
              strokeWidth: 3,
              strokeColor: '#ffffff',
              size: 12,
              background: 'rgba(255, 255, 255, 0.8)'
            },
            smooth: {
              enabled: true,
              type: 'dynamic'
            },
            width: 2,
            hoverWidth: 4,
            selectionWidth: 4
          };

          if (row.subject === row.object) {
            (edgeConfig as any).selfReferenceSize = 50;
            (edgeConfig as any).smooth = {
              enabled: true,
              type: 'curvedCW',
              roundness: 0.6
            };
          }

          edges.push(edgeConfig);
        });
      });

      const nodeIdsFromSemantics = new Set(nodeMap.keys());
      const remainingOrphans = new Set<string>();
      orphanNodesRef.current.forEach((orphanId) => {
        if (!orphanId || nodeIdsFromSemantics.has(orphanId)) {
          return;
        }
        if (!nodeMap.has(orphanId)) {
          const orphanNode = {
            id: orphanId,
            label: orphanId,
            shape: 'box',
            color: {
              background: '#86efac',
              border: '#1f2937',
              highlight: { background: '#22c55e', border: '#111827' }
            },
            font: {
              color: '#1f2937',
              size: 14,
              face: 'sans-serif'
            },
            widthConstraint: {
              minimum: 60,
              maximum: 200
            }
          };
          nodes.push(orphanNode);
          nodeMap.set(orphanId, orphanNode);
        }
        remainingOrphans.add(orphanId);
      });
      orphanNodesRef.current = remainingOrphans;

      console.debug('[NetworkVisualization] rebuilt nodes=', nodes.length, 'edges=', edges.length);

      nodesDS.update(nodes);
      const currentNodes = nodesDS.get();
      const desiredNodeIds = new Set(nodes.map((n: any) => n.id));
      const nodesToRemove = currentNodes
        .filter((node: any) => !desiredNodeIds.has(node.id))
        .map((node: any) => node.id);
      if (nodesToRemove.length > 0) {
        nodesDS.remove(nodesToRemove);
      }

      edgesDS.update(edges);
      const currentEdges = edgesDS.get();
      const desiredEdgeIds = new Set(edges.map((edge: any) => edge.id));
      const edgesToRemove = currentEdges
        .filter((edge: any) => !desiredEdgeIds.has(edge.id))
        .map((edge: any) => edge.id);
      if (edgesToRemove.length > 0) {
        edgesDS.remove(edgesToRemove);
      }

      updateEdgeMetaInfo();
      setIsLoading(false);
    } catch (error) {
      console.error('[NetworkVisualization] rebuildNetworkData error:', error);
    }
  }, [semanticData, selectedSemanticRow, updateEdgeMetaInfo, setIsLoading]);

  useEffect(() => {
    rebuildNetworkDataRef.current = rebuildNetworkData;
  }, [rebuildNetworkData]);

  useEffect(() => {
    rebuildNetworkData();
  }, [rebuildNetworkData]);
  
  // ref 繧貞ｸｸ縺ｫ譛譁ｰ縺ｮ蛟､縺ｧ譖ｴ譁ｰ
  useEffect(() => {
    editingCellRef.current = editingCell;
    setTempValueRef.current = setTempValue;
    setEditingNodeIdRef.current = setEditingNodeId;
    setEditingNodeValueRef.current = setEditingNodeValue;
    setEditingNodeStyleRef.current = setEditingNodeStyle;
    setEditingEdgeIdRef.current = setEditingEdgeId;
    setEditingEdgeValueRef.current = setEditingEdgeValue;
    setEditingEdgeStyleRef.current = setEditingEdgeStyle;
    isAddingEdgeRef.current = isAddingEdge;
    addEdgeFromNodeRef.current = addEdgeFromNode;
    slideContentContextMenuRef.current = (typeof (window as any).__melage_slideContentContextMenu_ref !== 'undefined') ? (window as any).__melage_slideContentContextMenu_ref : slideContentContextMenuRef.current;
  }, [editingCell, setTempValue, isAddingEdge, addEdgeFromNode]);

  // keep latest slideContentContextMenu in a ref for network event handlers
  useEffect(() => {
    try {
      slideContentContextMenuRef.current = slideContentContextMenu;
    } catch (e) {}
  }, [slideContentContextMenu]);
  
  // keep latest metaCognitionContextMenu in a ref for network event handlers
  useEffect(() => {
    try {
      metaCognitionContextMenuRef.current = metaCognitionContextMenu;
    } catch (e) {}
  }, [metaCognitionContextMenu]);

  useEffect(() => {
    semanticDataRef.current = semanticData;
  }, [semanticData]);

  useEffect(() => {
    updateEdgeMetaInfo();
  }, [updateEdgeMetaInfo]);
  
  useEffect(() => {
    if (!networkRef.current) {
      return;
    }
    // vis.js縺ｮ繧ｹ繧ｯ繝ｪ繝励ヨ繧貞虚逧・↓隱ｭ縺ｿ霎ｼ繧
    const loadVisJs = async () => {
      try {
        if ((window as any).vis) {
          return initializeNetwork();
        }

        return await new Promise<any>((resolve, reject) => {
          const candidates = [
            'https://unpkg.com/vis-network@9.1.2/dist/vis-network.min.js',
            '/vis-network.min.js',
            '/src/vis-network.min.js'
          ];

          const tryLoad = (index: number) => {
            if (index >= candidates.length) {
              reject(new Error('Failed to load vis-network script from all candidates'));
              return;
            }
            const src = candidates[index];
            const script = document.createElement('script');
            script.src = src;
            script.async = true;
            script.onload = () => {
              try {
                const cleanup = initializeNetwork();
                resolve(cleanup);
              } catch (err) {
                console.error('[NetworkVisualization] initializeNetwork error:', err);
                reject(err);
              }
            };
            script.onerror = () => {
              script.remove();
              tryLoad(index + 1);
            };
            document.body.appendChild(script);
          };

          tryLoad(0);
        });
      } catch (err) {
        throw err;
      }
    };

    const initializeNetwork = () => {
      try {
        const nodesDataSet = new window.vis.DataSet([]);
        const edgesDataSet = new window.vis.DataSet([]);
        nodesDSRef.current = nodesDataSet;
        edgesDSRef.current = edgesDataSet;

        const data = {
          nodes: nodesDataSet,
          edges: edgesDataSet
        };

        const options = {
          nodes: {
            shape: 'box',
            size: 30,
            borderWidth: 2,
            borderWidthSelected: 3,
            font: {
              size: 14,
              face: 'sans-serif',
              multi: true,
              align: 'center'
            },
            scaling: {
              min: 30,
              max: 60,
              label: {
                enabled: true,
                min: 12,
                max: 16
              }
            }
          },
          edges: {
            font: {
              size: 12,
              align: 'middle',
              face: 'sans-serif'
            },
            smooth: {
              type: 'dynamic',
              roundness: 0.5
            }
          },
          physics: {
            enabled: false,
            barnesHut: {
              gravitationalConstant: -3000,
              centralGravity: 0.1,
              springLength: 150,
              springConstant: 0.04,
              damping: 0.09,
              avoidOverlap: 0.5
            },
            stabilization: {
              enabled: true,
              iterations: 1000,
              updateInterval: 50,
              onlyDynamicEdges: false,
              fit: true
            }
          },
          layout: {
            improvedLayout: true,
            hierarchical: false
          },
          interaction: {
            hover: true,
            tooltipDelay: 200,
            hideEdgesOnDrag: true,
            navigationButtons: false,
            keyboard: false,
            zoomView: true,
            dragView: true,
            selectConnectedEdges: false,
            zoomSpeed: 0.5 // 繧ｺ繝ｼ繝騾溷ｺｦ繧帝≦縺・          }
        };
        
  // 繝阪ャ繝医Ρ繝ｼ繧ｯ繧剃ｽ懈・
  const network = new window.vis.Network(networkRef.current, data, options);
  networkInstanceRef.current = network;
        const afterDrawingHandler = (ctx: CanvasRenderingContext2D) => {
          drawEdgeMetaBadges(ctx);
        };
        network.on('afterDrawing', afterDrawingHandler);
        
        // 繧ｺ繝ｼ繝遽・峇繧貞宛髯撰ｼ医ぜ繝ｼ繝繧｢繧ｦ繝医＠縺吶℃繧帝亟縺撰ｼ・        network.on('zoom', function(params) {
          const scale = network.getScale();
          if (scale < 0.1) {
            // 繧ｺ繝ｼ繝繧｢繧ｦ繝医＠縺吶℃縺溷ｴ蜷医・.1縺ｫ蛻ｶ髯・            network.moveTo({ scale: 0.1 });
          } else if (scale > 3) {
            // 繧ｺ繝ｼ繝繧､繝ｳ縺励☆縺弱◆蝣ｴ蜷医・縺ｫ蛻ｶ髯・            network.moveTo({ scale: 3 });
          }
        });
        
        // 繧､繝吶Φ繝医ワ繝ｳ繝峨Λ
        network.on('stabilizationProgress', function(params) {
          const maxWidth = 496;
          const minWidth = 20;
          const widthFactor = params.iterations / params.total;
          const width = Math.max(minWidth, maxWidth * widthFactor);
          
          // 繝励Ο繧ｰ繝ｬ繧ｹ繝舌・繧定｡ｨ遉ｺ縺吶ｋ蝣ｴ蜷医・縺薙％縺ｫ霑ｽ蜉
        });
        
        network.once('stabilizationIterationsDone', function() {
          network.setOptions({ physics: { enabled: false } });
          setIsLoading(false);
        });
        
        // 繝弱・繝・繧ｨ繝・ず繧ｯ繝ｪ繝・け: 邱ｨ髮・ｸｭ縺ｮ繝輔ぅ繝ｼ繝ｫ繝峨↓繝ｩ繝吶Ν繧偵さ繝斐・縲√∪縺溘・繧ｨ繝・ず霑ｽ蜉繝｢繝ｼ繝牙・逅・        network.on('click', function(params) {
          try {
            // 繧ｨ繝・ず縺後け繝ｪ繝・け縺輔ｌ縺溷ｴ蜷医∵磁邯壹＆繧後※縺・ｋ繝弱・繝峨ｒ繝上う繝ｩ繧､繝医＠縲∝ｯｾ蠢懊☆繧玖｡後ｒ驕ｸ謚・            if (params.edges && params.edges.length > 0 && !isAddingEdgeRef.current) {
              const edgeId = params.edges[0];
              const edgesDS = edgesDSRef.current;
              const nodesDS = nodesDSRef.current;
              
              if (edgesDS && nodesDS) {
                const edge = edgesDS.get(edgeId);
                
                if (edge) {
                  // 縺ｾ縺壼・縺ｦ縺ｮ繝弱・繝峨・濶ｲ繧偵ョ繝輔か繝ｫ繝茨ｼ育ｷ托ｼ峨↓繝ｪ繧ｻ繝・ヨ
                  const allNodes = nodesDS.get();
                  allNodes.forEach((node: any) => {
                    nodesDS.update({
                      id: node.id,
                      color: {
                        background: '#86efac',
                        border: '#1f2937',
                        highlight: { background: '#22c55e', border: '#111827' }
                      }
                    });
                  });
                  
                  // 繧ｯ繝ｪ繝・け縺輔ｌ縺溘お繝・ず縺ｫ謗･邯壹＆繧後※縺・ｋ繝弱・繝峨ｒ鮟・牡縺上ワ繧､繝ｩ繧､繝・                  nodesDS.update({
                    id: edge.from,
                    color: {
                      background: '#fde68a',
                      border: '#92400e',
                      highlight: { background: '#f59e0b', border: '#92400e' }
                    }
                  });
                  
                  nodesDS.update({
                    id: edge.to,
                    color: {
                      background: '#fde68a',
                      border: '#92400e',
                      highlight: { background: '#f59e0b', border: '#92400e' }
                    }
                  });
                  
                  // 蟇ｾ蠢懊☆繧九そ繝槭Φ繝・ぅ繝・け陦後ｒ謗｢縺励※驕ｸ謚・                  let matchingRows: number[] = [];
                  let lineIndicesToHighlight: number[] = [];
                  const metaAreasSet = new Set<number>();
                  let globalRowCounter = 0;
                  
                  const semanticDataLatest = semanticDataRef.current || {};
                  Object.keys(semanticDataLatest).forEach((sKey) => {
                    const slideIdx = parseInt(sKey, 10);
                    const arr = Array.isArray(semanticDataLatest[slideIdx]) ? semanticDataLatest[slideIdx] : [];
                    arr.forEach((row: any, idx: number) => {
                      if (row) {
                        // edgeId縺ｧ荳閾ｴ縲√∪縺溘・荳ｻ隱槭・逶ｮ逧・ｪ槭〒荳閾ｴ
                        if ((row.id != null && row.id === edgeId) || 
                            (row.subject === edge.from && row.object === edge.to)) {
                          matchingRows.push(globalRowCounter);
                          // lineRanges縺九ｉ陦檎分蜿ｷ繧貞叙蠕・                          if (Array.isArray(row.lineRanges)) {
                            row.lineRanges.forEach((range: any) => {
                              if (range && typeof range.start === 'number' && typeof range.end === 'number') {
                                for (let i = range.start; i <= range.end; i++) {
                                  lineIndicesToHighlight.push(i);
                                }
                              }
                            });
                          }
                          // metacognition繝輔ぅ繝ｼ繝ｫ繝峨°繧窺etaCognitionPanel鬆伜沺繧偵ワ繧､繝ｩ繧､繝・                          if (row?.metacognition) {
                            String(row.metacognition)
                              .split(',')
                              .map((v: any) => parseInt(v, 10))
                              .filter((n: number) => !isNaN(n) && n > 0)
                              .forEach((n: number) => metaAreasSet.add(n - 1));
                          }
                        }
                      }
                      globalRowCounter++;
                    });
                  });
                  
                  if (matchingRows.length > 0 && typeof setHighlightedSemanticRows === 'function') {
                    setHighlightedSemanticRows(matchingRows);
                  }
                  
                  // 縲碁∈謚槭阪メ繧ｧ繝・け繝懊ャ繧ｯ繧ｹ繧偵が繝ｳ縺ｫ縺吶ｋ
                  if (matchingRows.length > 0 && typeof setSelectedSemanticRows === 'function') {
                    setSelectedSemanticRows(matchingRows);
                  }
                  
                  // slide-content蜀・・陦後ｒ鮟・牡縺上ワ繧､繝ｩ繧､繝・                  if (lineIndicesToHighlight.length > 0 && typeof setSemanticHighlightedLines === 'function') {
                    setSemanticHighlightedLines(lineIndicesToHighlight);
                  }

                  if (typeof setHighlightedMetaAreas === 'function') {
                    setHighlightedMetaAreas(Array.from(metaAreasSet));
                  }
                  
                  // 邱ｨ髮・Δ繝ｼ繝我ｸｭ縺ｧ縺ｪ縺代ｌ縺ｰ縺薙％縺ｧ繝ｪ繧ｿ繝ｼ繝ｳ
                  if (!editingCellRef.current) {
                    return;
                  }
                }
              }
            }
            
            // 繝弱・繝峨′繧ｯ繝ｪ繝・け縺輔ｌ縺溷ｴ蜷医√お繝・ず繝上う繝ｩ繧､繝医ｒ繧ｯ繝ｪ繧｢
            if (params.nodes && params.nodes.length > 0 && !isAddingEdgeRef.current) {
              const nodesDS = nodesDSRef.current;
              if (nodesDS) {
                // 蜈ｨ縺ｦ縺ｮ繝弱・繝峨・濶ｲ繧偵ョ繝輔か繝ｫ繝茨ｼ育ｷ托ｼ峨↓繝ｪ繧ｻ繝・ヨ
                const allNodes = nodesDS.get();
                allNodes.forEach((node: any) => {
                  nodesDS.update({
                    id: node.id,
                    color: {
                      background: '#86efac',
                      border: '#1f2937',
                      highlight: { background: '#22c55e', border: '#111827' }
                    }
                  });
                });
              }
              
              if (typeof setHighlightedSemanticRows === 'function') {
                setHighlightedSemanticRows([]);
              }
              if (typeof setSemanticHighlightedLines === 'function') {
                setSemanticHighlightedLines([]);
              }
              if (typeof setSelectedSemanticRows === 'function') {
                setSelectedSemanticRows([]);
              }
              if (typeof setHighlightedMetaAreas === 'function') {
                setHighlightedMetaAreas([]);
              }
            }
            
            // 遨ｺ逋ｽ驛ｨ蛻・ｼ医お繝・ず縺ｧ繧ゅヮ繝ｼ繝峨〒繧ゅ↑縺・ｴ謇・峨′繧ｯ繝ｪ繝・け縺輔ｌ縺溷ｴ蜷医∝・縺ｦ繧ｯ繝ｪ繧｢
            if (!params.edges?.length && !params.nodes?.length && !isAddingEdgeRef.current) {
              const nodesDS = nodesDSRef.current;
              if (nodesDS) {
                // 蜈ｨ縺ｦ縺ｮ繝弱・繝峨・濶ｲ繧偵ョ繝輔か繝ｫ繝茨ｼ育ｷ托ｼ峨↓繝ｪ繧ｻ繝・ヨ
                const allNodes = nodesDS.get();
                allNodes.forEach((node: any) => {
                  nodesDS.update({
                    id: node.id,
                    color: {
                      background: '#86efac',
                      border: '#1f2937',
                      highlight: { background: '#22c55e', border: '#111827' }
                    }
                  });
                });
              }
              
              if (typeof setHighlightedSemanticRows === 'function') {
                setHighlightedSemanticRows([]);
              }
              if (typeof setSemanticHighlightedLines === 'function') {
                setSemanticHighlightedLines([]);
              }
              if (typeof setSelectedSemanticRows === 'function') {
                setSelectedSemanticRows([]);
              }
            }
            
            // 繧ｨ繝・ず霑ｽ蜉繝｢繝ｼ繝我ｸｭ縺ｮ蜃ｦ逅・            if (isAddingEdgeRef.current) {
              if (params.nodes && params.nodes.length > 0) {
                const nodeId = params.nodes[0];
                const currentFromNode = addEdgeFromNodeRef.current;
                if (!currentFromNode) {
                  // 蟋狗せ繝弱・繝峨ｒ險ｭ螳・                  setAddEdgeFromNode(nodeId);
                  // 繧ｯ繝ｪ繝・け菴咲ｽｮ繧偵・繧ｦ繧ｹ菴咲ｽｮ縺ｨ縺励※蛻晄悄蛹・                  if (params.pointer && params.pointer.DOM) {
                    setAddEdgeMousePos({ x: params.pointer.DOM.x, y: params.pointer.DOM.y });
                  }
                } else if (currentFromNode !== nodeId) {
                  // 邨らせ繝弱・繝峨ｒ險ｭ螳壹＠縺ｦ繧ｨ繝・ず繧剃ｽ懈・
                  if (completeAddEdgeRef.current) {
                    completeAddEdgeRef.current(currentFromNode, nodeId);
                  }
                }
              }
              return;
            }
            
            const currentEditingCell = editingCellRef.current;
            const currentSetTempValue = setTempValueRef.current;
            
            if (!currentEditingCell || !currentSetTempValue) {
              return;
            }
            
            const field = currentEditingCell.field;
            
            // 霑ｰ隱槭ヵ繧｣繝ｼ繝ｫ繝臥ｷｨ髮・ｸｭ縺ｮ蝣ｴ蜷・            if (field === 'predicate') {
              // 縺ｾ縺壹お繝・ず縺後け繝ｪ繝・け縺輔ｌ縺溘°繝√ぉ繝・け
              if (params.edges && params.edges.length > 0) {
                const edgeId = params.edges[0];
                const edgesDS = edgesDSRef.current;
                if (edgesDS) {
                  const edge = edgesDS.get(edgeId);
                  if (edge && edge.label) {
                    currentSetTempValue(edge.label);
                    return;
                  }
                }
              }
              // 繧ｨ繝・ず縺後け繝ｪ繝・け縺輔ｌ縺ｦ縺・↑縺・ｴ蜷医√ヮ繝ｼ繝峨↓謗･邯壹＆繧後※縺・ｋ繧ｨ繝・ず繧貞叙蠕・              if (params.nodes && params.nodes.length > 0) {
                const edgesDS = edgesDSRef.current;
                if (edgesDS) {
                  const allEdges = edgesDS.get();
                  // 繧ｯ繝ｪ繝・け縺輔ｌ縺溘ヮ繝ｼ繝峨↓謗･邯壹＆繧後※縺・ｋ繧ｨ繝・ず繧呈爾縺・                  const connectedEdge = allEdges.find((edge: any) => 
                    edge.from === params.nodes[0] || edge.to === params.nodes[0]
                  );
                  if (connectedEdge && connectedEdge.label) {
                    currentSetTempValue(connectedEdge.label);
                    return;
                  }
                }
              }
            }
            // 荳ｻ隱・逶ｮ逧・ｪ槭ヵ繧｣繝ｼ繝ｫ繝臥ｷｨ髮・ｸｭ縺ｮ蝣ｴ蜷・            else if (field === 'subject' || field === 'object') {
              if (params.nodes && params.nodes.length > 0) {
                const nodeId = params.nodes[0];
                const nodesDS = nodesDSRef.current;
                if (!nodesDS) {
                  return;
                }
                const node = nodesDS.get(nodeId);
                if (node && node.label) {
                  currentSetTempValue(node.label);
                }
              }
            }
          } catch (e) {
            // 繧ｨ繝ｩ繝ｼ繧堤┌隕・          }
        });

        // 繝繝悶Ν繧ｯ繝ｪ繝・け: 繝弱・繝峨∪縺溘・繧ｨ繝・ず縺ｮ繝ｩ繝吶Ν邱ｨ髮・ｒ髢句ｧ・        network.on('doubleClick', function(params) {
          // 繧ｨ繝・ず霑ｽ蜉繝｢繝ｼ繝我ｸｭ縺ｯ繝繝悶Ν繧ｯ繝ｪ繝・け邱ｨ髮・ｒ辟｡蜉ｹ蛹・          if (isAddingEdgeRef.current) return;
          
          try {
            // 繝弱・繝峨′蜆ｪ蜈茨ｼ壹ヮ繝ｼ繝峨′繧ｯ繝ｪ繝・け縺輔ｌ縺溷ｴ蜷医・縲√ヮ繝ｼ繝峨Λ繝吶Ν繧堤ｷｨ髮・            if (params.nodes && params.nodes.length > 0) {
              const nodeId = params.nodes[0];
              const nodesDS = nodesDSRef.current;
              if (!nodesDS) return;
              const node = nodesDS.get(nodeId);
              const label = (node && node.label) ? node.label : String(nodeId);

              // get node position and convert to DOM coordinates
              let left = 0, top = 0;
              try {
                const positions = network.getPositions([nodeId]);
                const pos = positions[nodeId];
                const dom = network.canvasToDOM(pos);
                left = dom.x;
                top = dom.y;
              } catch (e) {
                // fallback to pointer
                left = params.pointer && params.pointer.DOM ? (params.pointer.DOM.x || 0) : 0;
                top = params.pointer && params.pointer.DOM ? (params.pointer.DOM.y || 0) : 0;
              }

              setEditingNodeIdRef.current(nodeId);
              setEditingNodeValueRef.current(label);
              // adjust so input is centered-ish
              setEditingNodeStyleRef.current({ left: left - 60, top: top - 12 });
              return;
            }

            // 繧ｨ繝・ず縺ｮ縺ｿ縺後け繝ｪ繝・け縺輔ｌ縺溷ｴ蜷医・縲√お繝・ず繝ｩ繝吶Ν繧堤ｷｨ髮・            if (params.edges && params.edges.length > 0) {
              const edgeId = params.edges[0];
              const edgesDS = edgesDSRef.current;
              if (edgesDS) {
                const edge = edgesDS.get(edgeId);
                const label = (edge && edge.label) ? edge.label : '';
                const left = params.pointer && params.pointer.DOM ? (params.pointer.DOM.x || 0) : 0;
                const top = params.pointer && params.pointer.DOM ? (params.pointer.DOM.y || 0) : 0;
                setEditingEdgeIdRef.current(edgeId);
                setEditingEdgeValueRef.current(label);
                setEditingEdgeStyleRef.current({ left: left - 60, top: top - 12 });
                return;
              }
            }
          } catch (e) {
            console.error('[NetworkVisualization] doubleClick error:', e);
          }
        });
        
        // 蜿ｳ繧ｯ繝ｪ繝・け・医さ繝ｳ繝・く繧ｹ繝医Γ繝九Η繝ｼ・牙・逅・ｼ嘖lide-content縺ｮ繝上う繝ｩ繧､繝育ｯ・峇縺ｨ繧ｨ繝・ず繧貞ｯｾ蠢應ｻ倥￠
        // 繝倥Ν繝代・髢｢謨ｰ・夂せ縺ｨ邱壼・縺ｮ霍晞屬繧定ｨ育ｮ・        const distanceToLineSegment = (px: number, py: number, x1: number, y1: number, x2: number, y2: number): number => {
          const dx = x2 - x1;
          const dy = y2 - y1;
          const lengthSquared = dx * dx + dy * dy;
          
          if (lengthSquared === 0) {
            // 邱壼・縺檎せ縺ｮ蝣ｴ蜷・            return Math.sqrt((px - x1) * (px - x1) + (py - y1) * (py - y1));
          }
          
          // 邱壼・荳翫・譛霑醍せ縺ｮ繝代Λ繝｡繝ｼ繧ｿ t 繧定ｨ育ｮ暦ｼ・ <= t <= 1・・          let t = ((px - x1) * dx + (py - y1) * dy) / lengthSquared;
          t = Math.max(0, Math.min(1, t));
          
          // 譛霑醍せ縺ｮ蠎ｧ讓・          const nearestX = x1 + t * dx;
          const nearestY = y1 + t * dy;
          
          // 轤ｹ縺ｨ譛霑醍せ縺ｮ霍晞屬
          return Math.sqrt((px - nearestX) * (px - nearestX) + (py - nearestY) * (py - nearestY));
        };
        
        const locateEdgeContext = (params: any) => {
          const edgesDS = edgesDSRef.current;
          if (!edgesDS) return null;
          const network = networkInstanceRef.current;
          let edgeId: any = null;

          if (params?.edges && params.edges.length > 0) {
            edgeId = params.edges[0];
          } else if (params?.edge || params?.edgeId) {
            edgeId = params.edge || params.edgeId;
          } else if (params?.nodes && params.nodes.length > 0) {
            const nodeId = params.nodes[0];
            const allEdges = edgesDS.get();
            const connectedEdges = allEdges.filter((e: any) => e.from === nodeId || e.to === nodeId);

            if (connectedEdges.length === 1) {
              edgeId = connectedEdges[0].id;
            } else if (connectedEdges.length > 1) {
              alert(`縺薙・繝弱・繝峨↓縺ｯ${connectedEdges.length}縺､縺ｮ繧ｨ繝・ず縺梧磁邯壹＆繧後※縺・∪縺吶ゅお繝・ず縺ｮ邱壹ｒ逶ｴ謗･蜿ｳ繧ｯ繝ｪ繝・け縺励※縺上□縺輔＞縲・n\n謗･邯壹お繝・ず:\n${connectedEdges.map((e: any) => `繝ｻ${e.label || '(繝ｩ繝吶Ν縺ｪ縺・'} (${e.from} 竊・${e.to})`).join('\n')}`);
              return null;
            }
          } else if (params?.pointer && params.pointer.canvas && network) {
            const clickPos = params.pointer.canvas;
            const allEdges = edgesDS.get();
            if (allEdges.length === 0) {
              return null;
            }

            let nearestEdge: any = null;
            let minDistance = Infinity;
            const MAX_DISTANCE = 50;

            allEdges.forEach((edge: any) => {
              try {
                const fromPos = network.getPosition(edge.from);
                const toPos = network.getPosition(edge.to);

                if (!fromPos || !toPos) return;

                const distance = distanceToLineSegment(
                  clickPos.x, clickPos.y,
                  fromPos.x, fromPos.y,
                  toPos.x, toPos.y
                );

                if (distance < minDistance && distance <= MAX_DISTANCE) {
                  minDistance = distance;
                  nearestEdge = edge;
                }
              } catch (e) {
                console.warn('[NetworkVisualization] Error calculating edge distance:', e);
              }
            });

            if (nearestEdge) {
              edgeId = nearestEdge.id;
            }
          }

          if (!edgeId) {
            return null;
          }

          let edge = edgesDS.get(edgeId);
          if (!edge) {
            const numericId = Number(edgeId);
            if (!Number.isNaN(numericId)) {
              edge = edgesDS.get(numericId);
            }
          }
          if (!edge) return null;

          let foundSlideIdx: number | null = null;
          let foundLocalIdx: number | null = null;
          const semanticDataLatest = semanticDataRef.current || {};
          Object.keys(semanticDataLatest).forEach((sKey) => {
            if (foundSlideIdx !== null) return;
            const slideIdx = parseInt(sKey, 10);
            const arr = Array.isArray(semanticDataLatest[slideIdx]) ? semanticDataLatest[slideIdx] : [];
            arr.forEach((row: any, idx: number) => {
              if (foundSlideIdx !== null) return;
              if (!row) return;
              if (row.id != null && row.id === edgeId) {
                foundSlideIdx = slideIdx;
                foundLocalIdx = idx;
              } else if (row.subject === edge.from && row.object === edge.to) {
                foundSlideIdx = slideIdx;
                foundLocalIdx = idx;
              }
            });
          });

          return {
            edgeId,
            edge,
            slideIndex: foundSlideIdx,
            rowIndex: foundLocalIdx,
            row: (foundSlideIdx != null && foundLocalIdx != null && Array.isArray(semanticDataLatest?.[foundSlideIdx]))
              ? semanticDataLatest[foundSlideIdx][foundLocalIdx]
              : null
          };
        };
        
        const handleNetworkContext = function(params: any) {
          // 繝悶Λ繧ｦ繧ｶ縺ｮ繧ｳ繝ｳ繝・く繧ｹ繝医Γ繝九Η繝ｼ繧呈椛蛻ｶ
          if (params && params.event) {
            params.event.preventDefault();
            params.event.stopPropagation();
          }
          
          const scc = slideContentContextMenuRef.current;
          const mcc = metaCognitionContextMenuRef.current;
          const menuPos = getContextMenuPosition(params);
          const network = networkInstanceRef.current;

          const resolveNodeId = () => {
            if (params?.nodes && params.nodes.length > 0) {
              return params.nodes[0];
            }
            try {
              if (network) {
                if (params?.pointer?.DOM) {
                  const domPos = params.pointer.DOM;
                  const nodeFromDom = network.getNodeAt(domPos);
                  if (nodeFromDom) return nodeFromDom;
                } else if (params?.pointer?.canvas) {
                  const domPos = network.canvasToDOM(params.pointer.canvas);
                  if (domPos) {
                    const nodeFromCanvas = network.getNodeAt(domPos);
                    if (nodeFromCanvas) return nodeFromCanvas;
                  }
                }
              }
            } catch (e) {
              console.warn('[NetworkVisualization] resolveNodeId error:', e);
            }
            return null;
          };
          const clickedNodeId = resolveNodeId();
          const edgeContextInfo = locateEdgeContext(params);
          
          // 縺ｩ縺｡繧峨・繧ｳ繝ｳ繝・く繧ｹ繝医Γ繝九Η繝ｼ繧りｨｭ螳壹＆繧後※縺・↑縺・ｴ蜷医・縺ｿ繧｢繝ｩ繝ｼ繝郁｡ｨ遉ｺ
          if (!scc && !mcc) {
            if (edgeContextInfo) {
              setNodeContextMenu(null);
              setEdgeContextMenu({
                x: menuPos.x,
                y: menuPos.y,
                edgeId: edgeContextInfo.edgeId,
                slideIndex: edgeContextInfo.slideIndex ?? null,
                rowIndex: edgeContextInfo.rowIndex ?? null,
                hasAssociation: Array.isArray(edgeContextInfo.row?.lineRanges) && edgeContextInfo.row.lineRanges.length > 0
              });
            } else if (clickedNodeId) {
              setEdgeContextMenu(null);
              setNodeContextMenu({ x: menuPos.x, y: menuPos.y, nodeId: clickedNodeId });
            } else {
              alert('繧ｨ繝・ず縺ｮ蟇ｾ蠢應ｻ倥￠謇矩・\n\n縲尽lide-content縺ｨ縺ｮ蟇ｾ蠢應ｻ倥￠縲曾n1. slide-content鬆伜沺・亥ｷｦ蛛ｴ縺ｮ繧ｹ繝ｩ繧､繝芽｡ｨ遉ｺ驛ｨ蛻・ｼ峨〒蟇ｾ蠢應ｻ倥￠縺溘＞陦後ｒ蜿ｳ繧ｯ繝ｪ繝・け縺励※鮟・牡縺上ワ繧､繝ｩ繧､繝医＆縺帙∪縺兔n2. 鮟・牡繝上う繝ｩ繧､繝医′陦ｨ遉ｺ縺輔ｌ縺溘∪縺ｾ縲√ロ繝・ヨ繝ｯ繝ｼ繧ｯ繧ｰ繝ｩ繝包ｼ井ｸ句・・峨・繧ｨ繝・ず縺ｾ縺溘・繝弱・繝峨ｒ蜿ｳ繧ｯ繝ｪ繝・け縺励∪縺兔n\n縲信etaCognitionPanel縺ｨ縺ｮ蟇ｾ蠢應ｻ倥￠縲曾n1. MetaCognitionPanel・亥承蛛ｴ・峨〒蟇ｾ蠢應ｻ倥￠縺溘＞鬆伜沺繧貞承繧ｯ繝ｪ繝・け縺励※髱偵￥繝上う繝ｩ繧､繝医＆縺帙∪縺兔n2. 髱偵ワ繧､繝ｩ繧､繝医′陦ｨ遉ｺ縺輔ｌ縺溘∪縺ｾ縲√ロ繝・ヨ繝ｯ繝ｼ繧ｯ繧ｰ繝ｩ繝包ｼ井ｸ句・・峨・繧ｨ繝・ず縺ｾ縺溘・繝弱・繝峨ｒ蜿ｳ繧ｯ繝ｪ繝・け縺励∪縺兔n\n迴ｾ蝨ｨ縲√←縺｡繧峨・鬆伜沺繧る∈謚槭＆繧後※縺・∪縺帙ｓ縲・n\n蜈医↓slide-content縺ｾ縺溘・MetaCognitionPanel縺ｧ蟇ｾ蠢應ｻ倥￠縺溘＞邂・園繧貞承繧ｯ繝ｪ繝・け縺励※縺九ｉ縲√ロ繝・ヨ繝ｯ繝ｼ繧ｯ繧ｰ繝ｩ繝輔ｒ蜿ｳ繧ｯ繝ｪ繝・け縺励※縺上□縺輔＞縲・);
            }
            return;
          }
          
          // slide-content縺ｮ蟇ｾ蠢應ｻ倥￠蜃ｦ逅・          if (scc) {
            try {
              if (!edgeContextInfo || edgeContextInfo.slideIndex == null || edgeContextInfo.rowIndex == null) {
                return;
              }

              const lineRangesToAdd: Array<{ start: number; end: number }> = [];
              if (Array.isArray(scc.globalLineIndices) && scc.globalLineIndices.length > 0) {
                const minLine = Math.min(...scc.globalLineIndices);
                const maxLine = Math.max(...scc.globalLineIndices);
                lineRangesToAdd.push({ start: minLine, end: maxLine });
              } else if (scc.globalLineIdx !== undefined) {
                lineRangesToAdd.push({ start: scc.globalLineIdx, end: scc.globalLineIdx });
              }

              setNodeContextMenu(null);
              setEdgeContextMenu({
                x: menuPos.x,
                y: menuPos.y,
                slideIndex: edgeContextInfo.slideIndex,
                rowIndex: edgeContextInfo.rowIndex,
                lineRanges: lineRangesToAdd,
                edgeId: edgeContextInfo.edgeId,
                hasAssociation: Array.isArray(edgeContextInfo.row?.lineRanges) && edgeContextInfo.row.lineRanges.length > 0
              });
              return; // wait for explicit/implicit selection via context menu

            } catch (err) {
              console.error('[NetworkVisualization] handleNetworkContext slide-content error:', err);
            }
          }
          
          // MetaCognitionPanel area to edge metacognition assignment
          if (mcc && mcc.areaIndex !== undefined) {
            try {
              const edgesDS = edgesDSRef.current;
              const nodesDS = nodesDSRef.current;
              if (!edgesDS || !nodesDS) {
                return;
              }

              let edgeId: any = null;
              
              if (params && params.edges && params.edges.length > 0) {
                edgeId = params.edges[0];
              } else if (params && (params.edge || params.edgeId)) {
                edgeId = params.edge || params.edgeId;
              } else if (params && params.nodes && params.nodes.length > 0) {
                const nodeId = params.nodes[0];
                const allEdges = edgesDS.get();
                const connectedEdges = allEdges.filter((e: any) => e.from === nodeId || e.to === nodeId);
                
                if (connectedEdges.length === 1) {
                  edgeId = connectedEdges[0].id;
                } else if (connectedEdges.length > 1) {
                  alert(`縺薙・繝弱・繝峨↓縺ｯ${connectedEdges.length}縺､縺ｮ繧ｨ繝・ず縺梧磁邯壹＆繧後※縺・∪縺吶ゅお繝・ず縺ｮ邱壹ｒ逶ｴ謗･蜿ｳ繧ｯ繝ｪ繝・け縺励※縺上□縺輔＞縲・n\n謗･邯壹お繝・ず:\n${connectedEdges.map((e: any) => `繝ｻ${e.label || '(繝ｩ繝吶Ν縺ｪ縺・'} (${e.from} 竊・${e.to})`).join('\n')}`);
                  return;
                }
              } else if (params && params.pointer && params.pointer.canvas) {
                const clickPos = params.pointer.canvas;
                const network = networkInstanceRef.current;
                if (!network) return;
                
                const allEdges = edgesDS.get();
                if (allEdges.length === 0) {
                  return;
                }
                
                // 蜷・お繝・ず縺ｫ縺､縺・※縲√け繝ｪ繝・け菴咲ｽｮ縺ｨ縺ｮ霍晞屬繧定ｨ育ｮ・                let nearestEdge: any = null;
                let minDistance = Infinity;
                const MAX_DISTANCE = 50; // 譛螟ｧ50繝斐け繧ｻ繝ｫ莉･蜀・・繧ｨ繝・ず縺ｮ縺ｿ驕ｸ謚・                
                allEdges.forEach((edge: any) => {
                  try {
                    const fromPos = network.getPosition(edge.from);
                    const toPos = network.getPosition(edge.to);
                    
                    if (!fromPos || !toPos) return;
                    
                    // 邱壼・縺ｨ繧ｯ繝ｪ繝・け菴咲ｽｮ縺ｮ霍晞屬繧定ｨ育ｮ・                    const distance = distanceToLineSegment(
                      clickPos.x, clickPos.y,
                      fromPos.x, fromPos.y,
                      toPos.x, toPos.y
                    );
                    
                    if (distance < minDistance && distance <= MAX_DISTANCE) {
                      minDistance = distance;
                      nearestEdge = edge;
                    }
                  } catch (e) {
                    console.warn('[NetworkVisualization] Error calculating edge distance:', e);
                  }
                });
                
                if (nearestEdge) {
                  edgeId = nearestEdge.id;
                }
              }
              
              if (!edgeId) {
                return;
              }

              const edge = edgesDS.get(edgeId);
              if (!edge) {
                return;
              }

              // Find matching semantic row: prefer row.id === edgeId, otherwise match by from/to
              let foundSlideIdx: number | null = null;
              let foundLocalIdx: number | null = null;
              const semanticDataLatest = semanticDataRef.current || {};
              Object.keys(semanticDataLatest || {}).forEach((sKey) => {
                const slideIdx = parseInt(sKey, 10);
                const arr = Array.isArray(semanticDataLatest[slideIdx]) ? semanticDataLatest[slideIdx] : [];
                arr.forEach((row: any, idx: number) => {
                  if (foundSlideIdx !== null) return;
                  if (!row) return;
                  if (row.id != null && row.id === edgeId) {
                    foundSlideIdx = slideIdx;
                    foundLocalIdx = idx;
                  } else if (row.subject === edge.from && row.object === edge.to) {
                    foundSlideIdx = slideIdx;
                    foundLocalIdx = idx;
                  }
                });
              });

              if (foundSlideIdx == null || foundLocalIdx == null) {
                return;
              }

              const currentSlideData = Array.isArray(semanticDataLatest[foundSlideIdx]) ? [...semanticDataLatest[foundSlideIdx]] : [];
              const targetRow = { ...(currentSlideData[foundLocalIdx] || {}) };

              // Set metacognition field to area index + 1 (1-indexed)
              targetRow.metacognition = String(mcc.areaIndex + 1);
              targetRow.visibility = 'explicit';
              currentSlideData[foundLocalIdx] = targetRow;
              
              if (typeof onSemanticChange === 'function') {
                onSemanticChange(foundSlideIdx, currentSlideData);
              }

              // cleanup MetaCognitionPanel context UI
              try { if (typeof setMetaCognitionContextMenu === 'function') setMetaCognitionContextMenu(null); } catch (e) {}
              try { if (typeof setHighlightedMetaAreas === 'function') setHighlightedMetaAreas([]); } catch (e) {}

            } catch (err) {
              console.error('[NetworkVisualization] handleNetworkContext metacognition error:', err);
            }
          }
        };

        // Register context handlers
        network.on('oncontext', handleNetworkContext);
        
        // 繧ｦ繧｣繝ｳ繝峨え繝ｪ繧ｵ繧､繧ｺ譎ゅ・蜀肴緒逕ｻ
        const handleResize = () => {
          network.fit();
        };
        window.addEventListener('resize', handleResize);
        
        // 繧ｯ繝ｪ繝ｼ繝ｳ繧｢繝・・
        rebuildNetworkDataRef.current();

        return () => {
          window.removeEventListener('resize', handleResize);
          if (network) {
            try { network.off('afterDrawing', afterDrawingHandler); } catch (e) {}
            try { network.destroy(); } catch (e) {}
            networkInstanceRef.current = null;
            nodesDSRef.current = null;
            edgesDSRef.current = null;
          }
        };
        
      } catch (error) {
        console.error('繝阪ャ繝医Ρ繝ｼ繧ｯ蛻晄悄蛹悶お繝ｩ繝ｼ:', error);
        setNetworkError(true);
        setIsLoading(false);
      }
    };
    
    // loadVisJs 縺ｯ蛻晄悄蛹門・逅・ｒ陦後＞縲√け繝ｪ繝ｼ繝ｳ繧｢繝・・髢｢謨ｰ繧定ｿ斐☆
    let cleanupFn: any = null;
    loadVisJs().then((cleanup) => {
      cleanupFn = cleanup;
    }).catch((err) => {
      console.error('[NetworkVisualization] vis.js load/init error:', err);
      setNetworkError(true);
      setIsLoading(false);
    });

    // effect 縺ｮ繧ｯ繝ｪ繝ｼ繝ｳ繧｢繝・・縺ｧ Network 縺ｮ繧ｯ繝ｪ繝ｼ繝ｳ繧｢繝・・繧り｡後≧
    return () => {
      if (typeof cleanupFn === 'function') {
        try { cleanupFn(); } catch (e) {}
      }
    };
    
  }, [drawEdgeMetaBadges, getContextMenuPosition]);

  // When selectedSemanticRow changes, update node colors in-place instead of recreating the network
  useEffect(() => {
    try {
      const nodesDS = nodesDSRef.current;
      if (!nodesDS) return;

      // compute selected node ids from selectedSemanticRow
      const selectedNodeIds = new Set<string>();
      if (typeof selectedSemanticRow === 'number' && selectedSemanticRow !== null) {
        let global = 0;
        for (const [sIdx, sData] of Object.entries(semanticData as any)) {
          const arr = Array.isArray(sData) ? (sData as any[]) : [];
          for (let r = 0; r < arr.length; r++) {
            if (global === selectedSemanticRow) {
              const row = arr[r];
              if (row && row.subject) selectedNodeIds.add(row.subject);
              if (row && row.object) selectedNodeIds.add(row.object);
              break;
            }
            global++;
          }
          if (selectedNodeIds.size > 0) break;
        }
      }

      // prepare updates for all nodes
      const allNodes = nodesDS.get();
      const updates = allNodes.map((n: any) => {
        const id = n.id;
        if (selectedNodeIds.has(id)) {
          return { id, color: { background: '#fde68a', border: '#92400e', highlight: { background: '#f59e0b', border: '#92400e' } } };
        }
        return { id, color: { background: '#86efac', border: '#1f2937', highlight: { background: '#22c55e', border: '#111827' } } };
      });
      nodesDS.update(updates);
    } catch (e) {
      // ignore
    }
  }, [selectedSemanticRow, semanticData]);

  const commitNodeEdit = useCallback(() => {
    if (!editingNodeId) return;
    const newLabel = (editingNodeValue || '').trim();
    const oldId = editingNodeId;
    try {
      // update node label in-place for immediate feedback
      const nodesDS = nodesDSRef.current;
      if (nodesDS) {
        try {
          nodesDS.update({ id: oldId, label: newLabel });
        } catch (e) {
          // ignore
        }
      }
      // notify parent to update semantic data (this will cause a full rebuild)
      if (typeof onNodeLabelChange === 'function') {
        onNodeLabelChange(oldId, newLabel);
      }
    } catch (e) {
      console.error('[NetworkVisualization] commitNodeEdit error:', e);
    }
    setEditingNodeId(null);
    setEditingNodeValue('');
  }, [editingNodeId, editingNodeValue, onNodeLabelChange]);

  const commitEdgeEdit = useCallback(() => {
    if (editingEdgeId == null) return;
    const newLabel = (editingEdgeValue || '').trim();
    const thisEdgeId = editingEdgeId;
    try {
      const edgesDS = edgesDSRef.current;
      if (edgesDS) {
        try { edgesDS.update({ id: thisEdgeId, label: newLabel }); } catch (e) {}
      }
      if (typeof onNodeLabelChange === 'function') {
        // backwards-compatible: if parent passed only onNodeLabelChange, it might update rows by id too
      }
      if (typeof onEdgeLabelChange === 'function') {
        onEdgeLabelChange(thisEdgeId, newLabel);
      }
    } catch (e) {
      console.error('[NetworkVisualization] commitEdgeEdit error:', e);
    }
    setEditingEdgeId(null);
    setEditingEdgeValue('');
  }, [editingEdgeId, editingEdgeValue, onEdgeLabelChange, onNodeLabelChange]);

  const cancelEdgeEdit = useCallback(() => {
    setEditingEdgeId(null);
    setEditingEdgeValue('');
  }, []);

  const addNewNode = useCallback(() => {
    const nodeLabel = prompt('譁ｰ縺励＞繝弱・繝峨・繝ｩ繝吶Ν繧貞・蜉帙＠縺ｦ縺上□縺輔＞:');
    if (!nodeLabel || nodeLabel.trim() === '') return;
    
    try {
      const nodesDS = nodesDSRef.current;
      const network = networkInstanceRef.current;
      if (!nodesDS || !network) return;
      if (isLoading) {
        setIsLoading(false);
      }

      const sanitizedLabel = nodeLabel.trim();
      const existingNodes = nodesDS.get();
      const isDuplicate = existingNodes.some((n: any) => n.id === sanitizedLabel || n.label === sanitizedLabel);
      if (isDuplicate) {
        alert('蜷後§繝ｩ繝吶Ν縺ｮ繝弱・繝峨′譌｢縺ｫ蟄伜惠縺励∪縺・);
        return;
      }

      const nodeIds = existingNodes.map((n: any) => n.id);
      let nodePositions: Record<string, { x: number; y: number }> = {};
      if (nodeIds.length > 0) {
        try {
          nodePositions = network.getPositions(nodeIds) || {};
        } catch (e) {
          console.warn('[NetworkVisualization] Could not get node positions:', e);
        }
      }

      let centerX = 0;
      let centerY = 0;
      let hasViewCenter = false;
      try {
        if (typeof network.getViewPosition === 'function') {
          const viewCenter = network.getViewPosition();
          if (viewCenter && typeof viewCenter.x === 'number' && typeof viewCenter.y === 'number') {
            centerX = viewCenter.x;
            centerY = viewCenter.y;
            hasViewCenter = true;
          }
        }
      } catch (e) {
        console.warn('[NetworkVisualization] Could not read view center:', e);
      }

      if (!hasViewCenter && existingNodes.length > 0) {
        try {
          let sumX = 0;
          let sumY = 0;
          let count = 0;
          Object.values(nodePositions).forEach((pos: any) => {
            if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
              sumX += pos.x;
              sumY += pos.y;
              count++;
            }
          });
          if (count > 0) {
            centerX = sumX / count;
            centerY = sumY / count;
          }
        } catch (e) {
          // already logged when sampling positions
        }
      }

      const scale = typeof network.getScale === 'function' ? network.getScale() : 1;
      const offsetRange = Math.max(20, 60 / Math.max(scale, 0.25));
      const randomOffset = () => (Math.random() - 0.5) * offsetRange;

      let targetX = centerX + randomOffset();
      let targetY = centerY + randomOffset();
      const overlapThreshold = 70;
      const maxShiftAttempts = 10;
      const isOverlapping = (x: number, y: number) => existingNodes.some((node: any) => {
        const pos = nodePositions[node.id];
        if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') {
          return false;
        }
        const dx = pos.x - x;
        const dy = pos.y - y;
        return Math.hypot(dx, dy) < overlapThreshold;
      });
      let attempts = 0;
      // Shift upward in steps until the new node no longer collides with existing ones.
      while (isOverlapping(targetX, targetY) && attempts < maxShiftAttempts) {
        targetY -= overlapThreshold;
        attempts++;
      }

      const newNode = {
        id: sanitizedLabel,
        label: sanitizedLabel,
        shape: 'box',
        color: {
          background: '#86efac',
          border: '#1f2937',
          highlight: { background: '#22c55e', border: '#111827' }
        },
        font: {
          color: '#1f2937',
          size: 14,
          face: 'sans-serif'
        },
        widthConstraint: {
          minimum: 60,
          maximum: 200
        },
        x: targetX,
        y: targetY
      };

      nodesDS.add(newNode);
      orphanNodesRef.current = new Set([...(orphanNodesRef.current || new Set()), sanitizedLabel]);
      try { network.redraw(); } catch (e) {}
    } catch (e) {
      console.error('[NetworkVisualization] addNewNode error:', e);
      alert('繝弱・繝峨・霑ｽ蜉縺ｫ螟ｱ謨励＠縺ｾ縺励◆');
    }
  }, [isLoading]);

  const toggleAddEdgeMode = useCallback(() => {
    const nodesDS = nodesDSRef.current;
    if (!nodesDS) {
      alert('繝阪ャ繝医Ρ繝ｼ繧ｯ縺悟・譛溷喧縺輔ｌ縺ｦ縺・∪縺帙ｓ');
      return;
    }

    const allNodes = nodesDS.get();
    if (allNodes.length < 2) {
      alert('霑ｰ隱橸ｼ医お繝・ず・峨ｒ霑ｽ蜉縺吶ｋ縺ｫ縺ｯ縲∵怙菴・縺､縺ｮ繝弱・繝峨′蠢・ｦ√〒縺・);
      return;
    }

    // 繝｢繝ｼ繝峨ｒ蛻・ｊ譖ｿ縺・    setIsAddingEdge(prev => !prev);
    setAddEdgeFromNode(null);
    setAddEdgeToNode(null);
  }, []);

  const beginAddEdgeFromNode = useCallback((nodeId: string) => {
    const nodesDS = nodesDSRef.current;
    if (!nodesDS) {
      alert('繝阪ャ繝医Ρ繝ｼ繧ｯ縺悟・譛溷喧縺輔ｌ縺ｦ縺・∪縺帙ｓ');
      return;
    }

    const allNodes = nodesDS.get();
    if (allNodes.length < 2) {
      alert('霑ｰ隱橸ｼ医お繝・ず・峨ｒ霑ｽ蜉縺吶ｋ縺ｫ縺ｯ縲∵怙菴・縺､縺ｮ繝弱・繝峨′蠢・ｦ√〒縺・);
      return;
    }

    setIsAddingEdge(true);
    setAddEdgeFromNode(nodeId);
    setAddEdgeToNode(null);

    try {
      const network = networkInstanceRef.current;
      if (network) {
        const positions = network.getPositions([nodeId]);
        const pos = positions?.[nodeId];
        if (pos) {
          const dom = network.canvasToDOM(pos);
          if (dom && typeof dom.x === 'number' && typeof dom.y === 'number') {
            setAddEdgeMousePos({ x: dom.x, y: dom.y });
          }
        }
      }
    } catch (e) {
      console.warn('[NetworkVisualization] beginAddEdgeFromNode position error:', e);
    }

    setNodeContextMenu(null);
  }, []);

  const completeAddEdge = useCallback((fromNodeId: string, toNodeId: string) => {
    const predicate = prompt('霑ｰ隱槭ｒ蜈･蜉帙＠縺ｦ縺上□縺輔＞:');
    if (!predicate || predicate.trim() === '') {
      setIsAddingEdge(false);
      setAddEdgeFromNode(null);
      setAddEdgeToNode(null);
      return;
    }

    try {
      const nodesDS = nodesDSRef.current;
      if (!nodesDS) return;
      
      const fromNode = nodesDS.get(fromNodeId);
      const toNode = nodesDS.get(toNodeId);
      
      if (!fromNode || !toNode) {
        alert('繝弱・繝峨′隕九▽縺九ｊ縺ｾ縺帙ｓ');
        return;
      }

      // 譁ｰ縺励＞繧ｻ繝槭Φ繝・ぅ繝・け陦後ｒ菴懈・
      const newRow = {
        id: Date.now() + Math.random(),
        subject: fromNode.label,
        predicate: predicate.trim(),
        object: toNode.label,
        metacognition: '',
        visibility: '',
        lineRanges: [],
        textContent: '',
        lastKnownPosition: 0
      };

      // 繧ｻ繝槭Φ繝・ぅ繝・け繝・・繧ｿ縺ｫ霑ｽ蜉
      if (typeof onSemanticChange === 'function') {
        const currentSlideData = semanticData[currentSlideIndex] || [];
        onSemanticChange(currentSlideIndex, [...currentSlideData, newRow]);
      }
      
      // 繝｢繝ｼ繝峨ｒ繝ｪ繧ｻ繝・ヨ
      setIsAddingEdge(false);
      setAddEdgeFromNode(null);
      setAddEdgeToNode(null);
    } catch (e) {
      console.error('[NetworkVisualization] completeAddEdge error:', e);
      alert('霑ｰ隱槭・霑ｽ蜉縺ｫ螟ｱ謨励＠縺ｾ縺励◆');
    }
  }, [semanticData, currentSlideIndex, onSemanticChange]);
  
  // completeAddEdge繧池ef縺ｫ菫晏ｭ・  useEffect(() => {
    completeAddEdgeRef.current = completeAddEdge;
  }, [completeAddEdge]);

  const cancelNodeEdit = useCallback(() => {
    setEditingNodeId(null);
    setEditingNodeValue('');
  }, []);

  const handleDeleteNode = useCallback(() => {
    if (!nodeContextMenu) return;
    const nodeId = nodeContextMenu.nodeId;
    const nodesDS = nodesDSRef.current;
    const edgesDS = edgesDSRef.current;

    try {
      const neighborIds = new Set<string>();

      if (edgesDS) {
        try {
          const connectedEdges = edgesDS.get({
            filter: (edge: any) => edge.from === nodeId || edge.to === nodeId
          });
          const edgeIdsToRemove = Array.isArray(connectedEdges) ? connectedEdges.map((edge: any) => {
            const otherNode = edge.from === nodeId ? edge.to : edge.from;
            if (otherNode && otherNode !== nodeId) {
              neighborIds.add(otherNode);
            }
            return edge.id;
          }) : [];
          if (edgeIdsToRemove.length > 0) {
            edgesDS.remove(edgeIdsToRemove);
          }
        } catch (e) {}
      }

      if (nodesDS) {
        try { nodesDS.remove(nodeId); } catch (e) {}
      }

      if (typeof onSemanticChange === 'function') {
        Object.keys(semanticData || {}).forEach((key) => {
          const slideIdx = parseInt(key, 10);
          if (Number.isNaN(slideIdx)) return;
          const slideRows = Array.isArray(semanticData?.[slideIdx]) ? semanticData[slideIdx] : [];
          const filteredRows = slideRows.filter((row: any) => row?.subject !== nodeId && row?.object !== nodeId);
          if (filteredRows.length !== slideRows.length) {
            onSemanticChange(slideIdx, filteredRows);
          }
        });
      }

      // update orphan nodes so opposite endpoints remain visible
      const currentOrphans = new Set(orphanNodesRef.current);
      currentOrphans.delete(nodeId);
      neighborIds.forEach((neighborId) => {
        if (neighborId && neighborId !== nodeId) {
          currentOrphans.add(neighborId);
        }
      });
      orphanNodesRef.current = currentOrphans;

      if (typeof setHighlightedSemanticRows === 'function') setHighlightedSemanticRows([]);
      if (typeof setSemanticHighlightedLines === 'function') setSemanticHighlightedLines([]);
      if (typeof setSelectedSemanticRows === 'function') setSelectedSemanticRows([]);
      if (typeof setHighlightedMetaAreas === 'function') setHighlightedMetaAreas([]);
    } catch (err) {
      console.error('[NetworkVisualization] handleDeleteNode error:', err);
      alert('繝弱・繝峨・蜑企勁縺ｫ螟ｱ謨励＠縺ｾ縺励◆');
    } finally {
      setNodeContextMenu(null);
    }
  }, [nodeContextMenu, semanticData, onSemanticChange, setHighlightedSemanticRows, setSemanticHighlightedLines, setSelectedSemanticRows, setHighlightedMetaAreas]);

  const clearSlideContentSelectionState = useCallback(() => {
    try { if (typeof setSlideContentContextMenu === 'function') setSlideContentContextMenu(null); } catch (e) {}
    try { if (typeof setHighlightedSemanticRows === 'function') setHighlightedSemanticRows([]); } catch (e) {}
    try { if (typeof clearSavedSelection === 'function') clearSavedSelection(); } catch (e) {}
  }, [setSlideContentContextMenu, setHighlightedSemanticRows, clearSavedSelection]);

  const handleEdgeVisibilitySelection = useCallback((mode: 'explicit' | 'implicit') => {
    if (!edgeContextMenu) {
      setEdgeContextMenu(null);
      return;
    }

    const { slideIndex, rowIndex, lineRanges = [] } = edgeContextMenu;
    if (slideIndex == null || rowIndex == null) {
      setEdgeContextMenu(null);
      return;
    }

    const slideRows = Array.isArray(semanticData?.[slideIndex]) ? [...semanticData[slideIndex]] : [];
    if (!slideRows[rowIndex]) {
      setEdgeContextMenu(null);
      return;
    }

    const updatedRow = { ...slideRows[rowIndex] };
    if (!Array.isArray(updatedRow.lineRanges)) {
      updatedRow.lineRanges = [];
    }

    if (lineRanges.length > 0) {
      const existingKeys = new Set(
        updatedRow.lineRanges.map((range: any) => `${range.start}-${range.end}`)
      );
      lineRanges.forEach((range: any) => {
        if (!range || typeof range.start !== 'number' || typeof range.end !== 'number') return;
        const key = `${range.start}-${range.end}`;
        if (!existingKeys.has(key)) {
          updatedRow.lineRanges.push({ start: range.start, end: range.end });
          existingKeys.add(key);
        }
      });
    }

    updatedRow.visibility = mode;
    slideRows[rowIndex] = updatedRow;

    if (typeof onSemanticChange === 'function') {
      onSemanticChange(slideIndex, slideRows);
    }

    if (lineRanges.length > 0) {
      clearSlideContentSelectionState();
    }

    setEdgeContextMenu(null);
  }, [edgeContextMenu, semanticData, onSemanticChange, clearSlideContentSelectionState]);

  const handleDeleteEdge = useCallback(() => {
    if (!edgeContextMenu) return;
    const { edgeId } = edgeContextMenu;
    if (edgeId == null) {
      setEdgeContextMenu(null);
      return;
    }

    const triggeredFromSlideSelection = Array.isArray(edgeContextMenu.lineRanges) && edgeContextMenu.lineRanges.length > 0;

    const edgesDS = edgesDSRef.current;
    let edgeData: any = null;

    try {
      if (edgesDS) {
        try {
          edgeData = edgesDS.get(edgeId);
          edgesDS.remove(edgeId);
        } catch (e) {}
      }

      const neighborIds = new Set<string>();
      if (edgeData) {
        if (edgeData.from) neighborIds.add(edgeData.from);
        if (edgeData.to) neighborIds.add(edgeData.to);
      }

      const removeRowByIndex = (slideIdx: number, rowIdx: number) => {
        const slideRows = Array.isArray(semanticData?.[slideIdx]) ? [...semanticData[slideIdx]] : [];
        if (!slideRows[rowIdx]) return false;
        slideRows.splice(rowIdx, 1);
        if (typeof onSemanticChange === 'function') {
          onSemanticChange(slideIdx, slideRows);
        }
        return true;
      };

      let removed = false;
      if (edgeContextMenu.slideIndex != null && edgeContextMenu.rowIndex != null) {
        removed = removeRowByIndex(edgeContextMenu.slideIndex, edgeContextMenu.rowIndex);
      }

      if (!removed) {
        Object.keys(semanticData || {}).forEach((key) => {
          if (removed) return;
          const slideIdx = parseInt(key, 10);
          if (Number.isNaN(slideIdx)) return;
          const slideRows = Array.isArray(semanticData?.[slideIdx]) ? semanticData[slideIdx] : [];
          const idx = slideRows.findIndex((row: any) => {
            if (!row) return false;
            if (row.id != null && row.id === edgeId) return true;
            if (edgeData && row.subject === edgeData.from && row.object === edgeData.to) return true;
            return false;
          });
          if (idx >= 0) {
            removed = removeRowByIndex(slideIdx, idx);
          }
        });
      }

      const currentOrphans = new Set(orphanNodesRef.current);
      neighborIds.forEach((neighborId) => {
        if (neighborId) currentOrphans.add(neighborId);
      });
      orphanNodesRef.current = currentOrphans;
    } catch (err) {
      console.error('[NetworkVisualization] handleDeleteEdge error:', err);
      alert('繧ｨ繝・ず縺ｮ蜑企勁縺ｫ螟ｱ謨励＠縺ｾ縺励◆');
    } finally {
      if (triggeredFromSlideSelection) {
        clearSlideContentSelectionState();
      }
      setEdgeContextMenu(null);
    }
  }, [edgeContextMenu, semanticData, onSemanticChange, clearSlideContentSelectionState]);

  const handleEdgeContextMenuClose = useCallback(() => {
    if (edgeContextMenu && Array.isArray(edgeContextMenu.lineRanges) && edgeContextMenu.lineRanges.length > 0) {
      clearSlideContentSelectionState();
    }
    setEdgeContextMenu(null);
  }, [edgeContextMenu, clearSlideContentSelectionState]);

  const reorganizeLayout = useCallback(() => {
    const network = networkInstanceRef.current;
    if (!network) {
      alert('繝阪ャ繝医Ρ繝ｼ繧ｯ縺悟・譛溷喧縺輔ｌ縺ｦ縺・∪縺帙ｓ');
      return;
    }

    try {
      // 縺ｾ縺壼叉蠎ｧ縺ｫ繝阪ャ繝医Ρ繝ｼ繧ｯ蜈ｨ菴薙ｒ繝輔ぅ繝・ヨ・医ぜ繝ｼ繝繧｢繧ｦ繝医＠縺吶℃縺溽憾諷九°繧牙ｾｩ蟶ｰ・・      network.fit({
        animation: {
          duration: 300,
          easingFunction: 'easeInOutQuad'
        }
      });
      
      // 蟆代＠蠕・▲縺ｦ縺九ｉ迚ｩ逅・ｼ皮ｮ励ｒ譛牙柑蛹悶＠縺ｦ繝ｬ繧､繧｢繧ｦ繝医ｒ蜀崎ｨ育ｮ・      setTimeout(() => {
        network.setOptions({ 
          physics: { 
            enabled: true,
            stabilization: {
              enabled: true,
              iterations: 200,
              updateInterval: 50
            }
          } 
        });

        // 螳牙ｮ壼喧縺悟ｮ御ｺ・＠縺溘ｉ迚ｩ逅・ｼ皮ｮ励ｒ辟｡蜉ｹ蛹悶＠縲∝・蠎ｦ繝輔ぅ繝・ヨ
        network.once('stabilizationIterationsDone', () => {
          network.setOptions({ physics: { enabled: false } });
          // 繝阪ャ繝医Ρ繝ｼ繧ｯ蜈ｨ菴薙′隕九∴繧九ｈ縺・↓繝輔ぅ繝・ヨ
          network.fit({
            animation: {
              duration: 500,
              easingFunction: 'easeInOutQuad'
            }
          });
        });

        // 繧ｿ繧､繝繧｢繧ｦ繝亥ｾ後↓蠑ｷ蛻ｶ逧・↓迚ｩ逅・ｼ皮ｮ励ｒ蛛懈ｭ｢縺励√ヵ繧｣繝・ヨ
        setTimeout(() => {
          network.setOptions({ physics: { enabled: false } });
          // 繝阪ャ繝医Ρ繝ｼ繧ｯ蜈ｨ菴薙′隕九∴繧九ｈ縺・↓繝輔ぅ繝・ヨ
          network.fit({
            animation: {
              duration: 500,
              easingFunction: 'easeInOutQuad'
            }
          });
        }, 3000);
      }, 350); // 繝輔ぅ繝・ヨ繧｢繝九Γ繝ｼ繧ｷ繝ｧ繝ｳ縺悟ｮ御ｺ・＠縺ｦ縺九ｉ迚ｩ逅・ｼ皮ｮ励ｒ髢句ｧ・    } catch (e) {
      console.error('[NetworkVisualization] reorganizeLayout error:', e);
      alert('繝ｬ繧､繧｢繧ｦ繝域紛逅・↓螟ｱ謨励＠縺ｾ縺励◆');
    }
  }, []);

  // 繧ｨ繝・ず霑ｽ蜉繝｢繝ｼ繝画凾縺ｮ遏｢蜊ｰ謠冗判
  useEffect(() => {
    if (!isAddingEdge || !addEdgeFromNode || !addEdgeCanvasRef.current || !networkInstanceRef.current) {
      return;
    }

    const canvas = addEdgeCanvasRef.current;
    const network = networkInstanceRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 繧ｭ繝｣繝ｳ繝舌せ繧ｵ繧､繧ｺ繧定ｦｪ隕∫ｴ縺ｫ蜷医ｏ縺帙ｋ
    const parent = canvas.parentElement;
    if (parent) {
      canvas.width = parent.clientWidth;
      canvas.height = parent.clientHeight;
    }

    // 謠冗判繧偵け繝ｪ繧｢
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    try {
      // 蟋狗せ繝弱・繝峨・菴咲ｽｮ繧貞叙蠕・      const positions = network.getPositions([addEdgeFromNode]);
      const fromPos = positions[addEdgeFromNode];
      if (!fromPos) return;

      // 繧ｭ繝｣繝ｳ繝舌せ蠎ｧ讓吶↓螟画鋤
      const fromDOM = network.canvasToDOM(fromPos);

      // 遏｢蜊ｰ繧呈緒逕ｻ
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(fromDOM.x, fromDOM.y);
      ctx.lineTo(addEdgeMousePos.x, addEdgeMousePos.y);
      ctx.stroke();

      // 遏｢蜊ｰ縺ｮ蜈育ｫｯ繧呈緒逕ｻ
      const angle = Math.atan2(addEdgeMousePos.y - fromDOM.y, addEdgeMousePos.x - fromDOM.x);
      const arrowLength = 15;
      ctx.setLineDash([]);
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.moveTo(addEdgeMousePos.x, addEdgeMousePos.y);
      ctx.lineTo(
        addEdgeMousePos.x - arrowLength * Math.cos(angle - Math.PI / 6),
        addEdgeMousePos.y - arrowLength * Math.sin(angle - Math.PI / 6)
      );
      ctx.lineTo(
        addEdgeMousePos.x - arrowLength * Math.cos(angle + Math.PI / 6),
        addEdgeMousePos.y - arrowLength * Math.sin(angle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fill();
    } catch (e) {
      console.error('[NetworkVisualization] arrow draw error:', e);
    }
  }, [isAddingEdge, addEdgeFromNode, addEdgeMousePos]);
  
  if (networkError) {
    return (
      <div className="h-full p-3 bg-gray-50 rounded">
        <div className="w-full h-full bg-white border border-gray-300 rounded flex items-center justify-center text-gray-500">
          繝阪ャ繝医Ρ繝ｼ繧ｯ縺ｮ隱ｭ縺ｿ霎ｼ縺ｿ縺ｫ螟ｱ謨励＠縺ｾ縺励◆
        </div>
      </div>
    );
  }
  
  return (
    <div 
      className="h-full p-3 bg-gray-50 rounded network-visualization" 
      onPointerDown={(e) => { e.stopPropagation(); }} 
      onMouseDown={(e) => { e.stopPropagation(); }} 
      onClick={(e) => { e.stopPropagation(); }}
      onContextMenu={(e) => { e.preventDefault(); }}
    >
      <div 
        className="w-full h-full bg-white border border-gray-300 rounded relative"
        onMouseMove={(e) => {
          if (isAddingEdge && addEdgeFromNode) {
            const rect = e.currentTarget.getBoundingClientRect();
            setAddEdgeMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
          }
        }}
        onContextMenu={(e) => { e.preventDefault(); }}
      >
        <div ref={networkRef} className="w-full h-full" onContextMenu={(e) => { e.preventDefault(); }} />
        {isAddingEdge && addEdgeFromNode && (
          <canvas
            ref={addEdgeCanvasRef}
            className="absolute inset-0 pointer-events-none"
            style={{ zIndex: 5 }}
          />
        )}
        {editingNodeId && (
          <div
            className="absolute"
            style={{ left: editingNodeStyle.left, top: editingNodeStyle.top, zIndex: 9999 }}
            onMouseDown={(e) => { e.stopPropagation(); }}
          >
            <input
              value={editingNodeValue}
              onChange={(e) => setEditingNodeValue(e.target.value)}
              onBlur={() => { commitNodeEdit(); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); commitNodeEdit(); }
                if (e.key === 'Escape') { e.preventDefault(); cancelNodeEdit(); }
              }}
              className="border border-gray-300 rounded px-2 py-1 text-sm bg-white"
              style={{ minWidth: 120 }}
              autoFocus
            />
          </div>
        )}
        {editingEdgeId != null && (
          <div
            className="absolute"
            style={{ left: editingEdgeStyle.left, top: editingEdgeStyle.top, zIndex: 9999 }}
            onMouseDown={(e) => { e.stopPropagation(); }}
          >
            <input
              value={editingEdgeValue}
              onChange={(e) => setEditingEdgeValue(e.target.value)}
              onBlur={() => { commitEdgeEdit(); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); commitEdgeEdit(); }
                if (e.key === 'Escape') { e.preventDefault(); cancelEdgeEdit(); }
              }}
              className="border border-gray-300 rounded px-2 py-1 text-sm bg-white"
              style={{ minWidth: 120 }}
              autoFocus
            />
          </div>
        )}
        {isLoading && (
          <div className="absolute inset-0 bg-white bg-opacity-75 flex items-center justify-center pointer-events-none">
            <div className="text-gray-600">繝阪ャ繝医Ρ繝ｼ繧ｯ繧定ｪｭ縺ｿ霎ｼ縺ｿ荳ｭ...</div>
          </div>
        )}
        <div className="absolute top-2 left-2 z-10 flex gap-2">
          <button
            onClick={addNewNode}
            className="bg-blue-500 hover:bg-blue-600 text-white text-xs px-3 py-1.5 rounded shadow flex items-center gap-1"
            title="譁ｰ縺励＞荳ｻ隱・逶ｮ逧・ｪ槭ヮ繝ｼ繝峨ｒ霑ｽ蜉"
          >
            <Plus size={14} />
            荳ｻ隱・逶ｮ逧・ｪ櫁ｿｽ蜉
          </button>
          <button
            onClick={toggleAddEdgeMode}
            className={`text-white text-xs px-3 py-1.5 rounded shadow flex items-center gap-1 ${
              isAddingEdge ? 'bg-red-500 hover:bg-red-600' : 'bg-green-500 hover:bg-green-600'
            }`}
            title="譁ｰ縺励＞霑ｰ隱橸ｼ医お繝・ず・峨ｒ霑ｽ蜉"
          >
            <Plus size={14} />
            {isAddingEdge ? '霑ｽ蜉繝｢繝ｼ繝芽ｧ｣髯､' : '霑ｰ隱櫁ｿｽ蜉'}
          </button>
        </div>
        <div className="absolute top-2 right-2 z-10 flex flex-col gap-2 items-end">
          <button
            onClick={reorganizeLayout}
            className="bg-purple-500 hover:bg-purple-600 text-white text-xs px-3 py-1.5 rounded shadow flex items-center gap-1"
            title="繝弱・繝峨・菴咲ｽｮ繧呈紛逅・
          >
            <Settings size={14} />
            菴咲ｽｮ繧呈紛逅・          </button>
          <div className="text-xs text-gray-500 bg-white px-2 py-1 rounded shadow">
            繝槭え繧ｹ繝帙う繝ｼ繝ｫ: 繧ｺ繝ｼ繝 | 繝峨Λ繝・げ: 繝弱・繝臥ｧｻ蜍・          </div>
        </div>
        {edgeContextMenu && (
          <EdgeContextMenu
            x={edgeContextMenu.x}
            y={edgeContextMenu.y}
            showVisibilityOptions={Boolean(edgeContextMenu.hasAssociation || (edgeContextMenu.lineRanges && edgeContextMenu.lineRanges.length > 0))}
            onSelectVisibility={handleEdgeVisibilitySelection}
            onDelete={handleDeleteEdge}
            onClose={handleEdgeContextMenuClose}
          />
        )}
        {nodeContextMenu && (
          <NodeContextMenu
            x={nodeContextMenu.x}
            y={nodeContextMenu.y}
            onClose={() => setNodeContextMenu(null)}
            onDelete={handleDeleteNode}
            onStartEdge={() => beginAddEdgeFromNode(nodeContextMenu.nodeId)}
          />
        )}
      </div>
    </div>
  );
};

// ==================== 繧ｹ繝ｩ繧､繝峨し繝繝阪う繝ｫ荳隕ｧ繧ｳ繝ｳ繝昴・繝阪Φ繝・====================
const SlideThumbnails = ({ slides, currentSlideIndex, onSlideSelect, onDragStart, onDragOver, onDrop, onContextMenu, height }) => (
  <div
    className="border-t border-gray-300 bg-gray-50 p-4 overflow-x-auto"
    style={{ height: `${height}px` }}
  >
    <div className="flex space-x-4">
      {slides.map((slide, index) => (
        <DraggableSlide
          key={index}
          slide={slide}
          index={index}
          isSelected={currentSlideIndex === index}
          onSelect={onSlideSelect}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onContextMenu={onContextMenu}
        />
      ))}
    </div>
  </div>
);

// ==================== 繧ｪ繝ｳ繝医Ο繧ｸ繝ｼXML繝ｭ繝ｼ繝繝ｼ繧ｳ繝ｳ繝昴・繝阪Φ繝・====================
const OntologyXMLLoader = ({ onDataLoaded, onError }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [fileName, setFileName] = useState('');
  const fileInputRef = useRef(null);

  const parseXML = (xmlText, fileName) => {
    try {
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, 'text/xml');
      
      // 繝代・繧ｹ繧ｨ繝ｩ繝ｼ繝√ぉ繝・け
      const parseError = xmlDoc.querySelector('parsererror');
      if (parseError) {
        throw new Error('XML繝代・繧ｹ繧ｨ繝ｩ繝ｼ: ' + parseError.textContent);
      }
      
      // 蝓ｺ譛ｬ讎ょｿｵ縺ｮ隗｣譫・      const conceptNodes = xmlDoc.querySelectorAll('W_CONCEPTS > CONCEPT');
      const parsedConcepts = Array.from(conceptNodes).map(node => ({
        id: node.getAttribute('id'),
        label: node.querySelector('LABEL')?.textContent || '',
        x: parseInt(node.querySelector('POS')?.getAttribute('x') || '0'),
        y: parseInt(node.querySelector('POS')?.getAttribute('y') || '0'),
        def: node.querySelector('DEF')?.textContent || '',
        slots: Array.from(node.querySelectorAll('SLOT')).map(slot => ({
          id: slot.getAttribute('id'),
          role: slot.getAttribute('role'),
          classConstraint: slot.getAttribute('class_constraint')
        }))
      }));

      // ISA髢｢菫ゅ・隗｣譫・      const isaNodes = xmlDoc.querySelectorAll('ISA');
      const parsedRelations = Array.from(isaNodes).map(node => ({
        id: node.getAttribute('id'),
        parent: node.getAttribute('parent'),
        child: node.getAttribute('child'),
        type: 'isa'
      }));

      // 繝・・繧ｿ讀懆ｨｼ
      if (parsedConcepts.length === 0) {
        throw new Error('讎ょｿｵ縺瑚ｦ九▽縺九ｊ縺ｾ縺帙ｓ縺ｧ縺励◆');
      }

      return {
        concepts: parsedConcepts,
        relations: parsedRelations,
        metadata: {
          fileName,
          conceptCount: parsedConcepts.length,
          relationCount: parsedRelations.length,
          loadedAt: new Date().toISOString()
        }
      };
    } catch (error) {
      throw new Error(`XML繝代・繧ｹ荳ｭ縺ｫ繧ｨ繝ｩ繝ｼ縺檎匱逕溘＠縺ｾ縺励◆: ${error.message}`);
    }
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setIsLoading(true);
    setFileName(file.name);

    try {
      const text = await file.text();
      const parsedData = parseXML(text, file.name);
      
      if (onDataLoaded) {
        onDataLoaded(parsedData);
      }
    } catch (error) {
      console.error('繝輔ぃ繧､繝ｫ隱ｭ縺ｿ霎ｼ縺ｿ繧ｨ繝ｩ繝ｼ:', error);
      if (onError) {
        onError(error);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();

    const files = e.dataTransfer.files;
    if (files.length > 0 && files[0].name.endsWith('.xml')) {
      // 繝輔ぃ繧､繝ｫ蜈･蜉幄ｦ∫ｴ縺ｫ逶ｴ謗･繝輔ぃ繧､繝ｫ繧定ｨｭ螳壹〒縺阪↑縺・◆繧√・      // 謇句虚縺ｧ繝輔ぃ繧､繝ｫ繧定ｪｭ縺ｿ霎ｼ繧
      const file = files[0];
      setIsLoading(true);
      setFileName(file.name);

      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const parsedData = parseXML(e.target.result, file.name);
          if (onDataLoaded) {
            onDataLoaded(parsedData);
          }
        } catch (error) {
          console.error('繝輔ぃ繧､繝ｫ隱ｭ縺ｿ霎ｼ縺ｿ繧ｨ繝ｩ繝ｼ:', error);
          if (onError) {
            onError(error);
          }
        } finally {
          setIsLoading(false);
        }
      };
      reader.readAsText(file);
    }
  };

  return (
    <div className="w-full h-full flex items-center justify-center">
      <div className="w-full max-w-2xl">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileUpload}
          accept=".xml"
          className="hidden"
        />
        
        <div
          className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center hover:border-blue-400 transition-colors cursor-pointer"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          {isLoading ? (
            <div className="flex flex-col items-center gap-4">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
              <p className="text-gray-600">繝輔ぃ繧､繝ｫ繧定ｪｭ縺ｿ霎ｼ縺ｿ荳ｭ...</p>
            </div>
          ) : fileName ? (
            <div className="flex flex-col items-center gap-4">
              <Type className="w-12 h-12 text-green-500" />
              <p className="text-gray-700 font-medium">{fileName}</p>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition"
              >
                蛻･縺ｮ繝輔ぃ繧､繝ｫ繧帝∈謚・              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4">
              <Upload className="w-12 h-12 text-gray-400" />
              <div>
                <p className="text-gray-600 mb-2">XML繝輔ぃ繧､繝ｫ繧偵ラ繝ｭ繝・・縺ｾ縺溘・繧ｯ繝ｪ繝・け縺励※驕ｸ謚・/p>
                <p className="text-sm text-gray-400">蟇ｾ蠢懷ｽ｢蠑・ .xml</p>
              </div>
              <button className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition">
                繝輔ぃ繧､繝ｫ繧帝∈謚・              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ==================== 繧ｪ繝ｳ繝医Ο繧ｸ繝ｼ繧ｰ繝ｩ繝輔ン繝･繝ｼ繧｢繧ｳ繝ｳ繝昴・繝阪Φ繝・====================
const OntologyGraphViewer = ({ data, filterConfig = { includeResearchCognitive: true } }) => {
  const [filteredConcepts, setFilteredConcepts] = useState([]);
  const [filteredRelations, setFilteredRelations] = useState([]);
  const [selectedConcept, setSelectedConcept] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isSimulating, setIsSimulating] = useState(true);
  const [nodePositions, setNodePositions] = useState({});
  const [nodeVelocities, setNodeVelocities] = useState({});
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  
  const canvasRef = useRef(null);
  const animationFrameRef = useRef(null);

  // 迚ｩ逅・す繝溘Η繝ｬ繝ｼ繧ｷ繝ｧ繝ｳ縺ｮ繝代Λ繝｡繝ｼ繧ｿ
  const REPULSION_FORCE = 10000;
  const ATTRACTION_FORCE = 0.01;
  const DAMPING = 0.9;
  const MIN_DISTANCE = 200;
  const MAX_VELOCITY = 10;

  // 繝・・繧ｿ縺ｮ繝輔ぅ繝ｫ繧ｿ繝ｪ繝ｳ繧ｰ
  useEffect(() => {
    if (!data) return;

    const { concepts, relations } = data;

    if (filterConfig.includeResearchCognitive) {
      // 縲檎皮ｩｶ豢ｻ蜍輔↓縺翫￠繧九阪ｒ蜷ｫ繧隱咲衍豢ｻ蜍輔・讎ょｿｵ繧定ｦ九▽縺代ｋ
      const researchCognitiveConcepts = concepts.filter(c => 
        c.label.includes('遐皮ｩｶ豢ｻ蜍輔↓縺翫￠繧・) && c.label.includes('隱咲衍豢ｻ蜍・)
      );

      // 蟄仙ｭｫ繧貞・蟶ｰ逧・↓蜿朱寔縺吶ｋ髢｢謨ｰ
      const collectDescendants = (conceptLabels, visited = new Set()) => {
        const descendants = new Set(conceptLabels);
        
        conceptLabels.forEach(label => {
          if (visited.has(label)) return;
          visited.add(label);
          
          const children = relations
            .filter(r => r.parent === label)
            .map(r => r.child);
          
          const childDescendants = collectDescendants(children, visited);
          childDescendants.forEach(d => descendants.add(d));
        });
        
        return descendants;
      };

      const targetLabels = collectDescendants(researchCognitiveConcepts.map(c => c.label));
      
      const filtered = concepts.filter(c => targetLabels.has(c.label));
      const filteredRels = relations.filter(r => 
        targetLabels.has(r.parent) && targetLabels.has(r.child)
      );

      setFilteredConcepts(filtered);
      setFilteredRelations(filteredRels);

      // 蛻晄悄菴咲ｽｮ險ｭ螳・      const childLabels = new Set(filteredRels.map(r => r.child));
      const rootConcepts = filtered.filter(c => !childLabels.has(c.label));

      const initialPositions = {};
      const initialVelocities = {};
      filtered.forEach((concept, index) => {
        if (rootConcepts.some(r => r.id === concept.id)) {
          initialPositions[concept.id] = {
            x: -400 + (rootConcepts.findIndex(r => r.id === concept.id) * 200),
            y: -250
          };
        } else {
          initialPositions[concept.id] = {
            x: concept.x / 20,
            y: concept.y / 20
          };
        }
        initialVelocities[concept.id] = { x: 0, y: 0 };
      });
      setNodePositions(initialPositions);
      setNodeVelocities(initialVelocities);
    } else {
      setFilteredConcepts(concepts);
      setFilteredRelations(relations);

      const initialPositions = {};
      const initialVelocities = {};
      concepts.forEach((concept) => {
        initialPositions[concept.id] = {
          x: concept.x / 20,
          y: concept.y / 20
        };
        initialVelocities[concept.id] = { x: 0, y: 0 };
      });
      setNodePositions(initialPositions);
      setNodeVelocities(initialVelocities);
    }
  }, [data, filterConfig]);

  // Force-Directed Layout 縺ｮ險育ｮ・  const calculateForces = () => {
    const forces = {};
    const positions = { ...nodePositions };
    const velocities = { ...nodeVelocities };

    const childLabels = new Set(filteredRelations.map(r => r.child));
    const rootConcepts = filteredConcepts.filter(c => !childLabels.has(c.label));
    const rootIds = new Set(rootConcepts.map(c => c.id));

    filteredConcepts.forEach(concept => {
      forces[concept.id] = { x: 0, y: 0 };
    });

    // 蜿咲匱蜉帙・險育ｮ・    for (let i = 0; i < filteredConcepts.length; i++) {
      for (let j = i + 1; j < filteredConcepts.length; j++) {
        const node1 = filteredConcepts[i];
        const node2 = filteredConcepts[j];
        const pos1 = positions[node1.id];
        const pos2 = positions[node2.id];

        if (!pos1 || !pos2) continue;

        const dx = pos2.x - pos1.x;
        const dy = pos2.y - pos1.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance > 0 && distance < MIN_DISTANCE * 3) {
          const force = REPULSION_FORCE / (distance * distance);
          const fx = (dx / distance) * force;
          const fy = (dy / distance) * force;

          forces[node1.id].x -= fx;
          forces[node1.id].y -= fy;
          forces[node2.id].x += fx;
          forces[node2.id].y += fy;
        }
      }
    }

    // 蠑募鴨縺ｮ險育ｮ・    filteredRelations.forEach(relation => {
      const parentConcept = filteredConcepts.find(c => c.label === relation.parent);
      const childConcept = filteredConcepts.find(c => c.label === relation.child);

      if (parentConcept && childConcept) {
        const pos1 = positions[parentConcept.id];
        const pos2 = positions[childConcept.id];

        if (!pos1 || !pos2) return;

        const dx = pos2.x - pos1.x;
        const dy = pos2.y - pos1.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance > MIN_DISTANCE) {
          const force = ATTRACTION_FORCE * (distance - MIN_DISTANCE);
          const fx = (dx / distance) * force;
          const fy = (dy / distance) * force;

          forces[parentConcept.id].x += fx;
          forces[parentConcept.id].y += fy;
          forces[childConcept.id].x -= fx;
          forces[childConcept.id].y -= fy;
        }
      }
    });

    // 騾溷ｺｦ縺ｨ菴咲ｽｮ縺ｮ譖ｴ譁ｰ
    filteredConcepts.forEach(concept => {
      if (rootIds.has(concept.id) || selectedConcept?.id === concept.id) {
        return;
      }

      velocities[concept.id].x += forces[concept.id].x;
      velocities[concept.id].y += forces[concept.id].y;

      velocities[concept.id].x *= DAMPING;
      velocities[concept.id].y *= DAMPING;

      const speed = Math.sqrt(
        velocities[concept.id].x * velocities[concept.id].x +
        velocities[concept.id].y * velocities[concept.id].y
      );
      if (speed > MAX_VELOCITY) {
        velocities[concept.id].x = (velocities[concept.id].x / speed) * MAX_VELOCITY;
        velocities[concept.id].y = (velocities[concept.id].y / speed) * MAX_VELOCITY;
      }

      positions[concept.id].x += velocities[concept.id].x;
      positions[concept.id].y += velocities[concept.id].y;
    });

    setNodePositions(positions);
    setNodeVelocities(velocities);
  };

  // 繧ｷ繝溘Η繝ｬ繝ｼ繧ｷ繝ｧ繝ｳ繝ｫ繝ｼ繝・  useEffect(() => {
    if (isSimulating && filteredConcepts.length > 0) {
      const animate = () => {
        calculateForces();
        animationFrameRef.current = requestAnimationFrame(animate);
      };
      animationFrameRef.current = requestAnimationFrame(animate);
    } else if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isSimulating, filteredConcepts.length]);

  // Canvas謠冗判蜃ｦ逅・  useEffect(() => {
    if (!canvasRef.current || filteredConcepts.length === 0) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;

    ctx.fillStyle = '#f8f9fa';
    ctx.fillRect(0, 0, 1920, 1080);

    ctx.save();
    ctx.translate(pan.x + canvas.width / 2, pan.y + canvas.height / 2);
    ctx.scale(zoom, zoom);

    // 繧ｰ繝ｪ繝・ラ謠冗判
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 0.5;
    const gridSize = 50;
    const gridRange = 2000;
    for (let x = -gridRange; x < gridRange; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, -gridRange);
      ctx.lineTo(x, gridRange);
      ctx.stroke();
    }
    for (let y = -gridRange; y < gridRange; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(-gridRange, y);
      ctx.lineTo(gridRange, y);
      ctx.stroke();
    }

    // 髢｢菫らｷ壹・謠冗判
    filteredRelations.forEach(relation => {
      const parentConcept = filteredConcepts.find(c => c.label === relation.parent);
      const childConcept = filteredConcepts.find(c => c.label === relation.child);
      
      if (parentConcept && childConcept) {
        const parentPos = nodePositions[parentConcept.id] || { x: 0, y: 0 };
        const childPos = nodePositions[childConcept.id] || { x: 0, y: 0 };

        ctx.beginPath();
        ctx.strokeStyle = '#666';
        ctx.lineWidth = 2;
        ctx.moveTo(parentPos.x, parentPos.y);
        ctx.lineTo(childPos.x, childPos.y);
        ctx.stroke();

        const angle = Math.atan2(
          childPos.y - parentPos.y,
          childPos.x - parentPos.x
        );
        const arrowLength = 10;
        ctx.beginPath();
        ctx.moveTo(childPos.x, childPos.y);
        ctx.lineTo(
          childPos.x - arrowLength * Math.cos(angle - Math.PI / 6),
          childPos.y - arrowLength * Math.sin(angle - Math.PI / 6)
        );
        ctx.moveTo(childPos.x, childPos.y);
        ctx.lineTo(
          childPos.x - arrowLength * Math.cos(angle + Math.PI / 6),
          childPos.y - arrowLength * Math.sin(angle + Math.PI / 6)
        );
        ctx.stroke();
      }
    });

    // 讎ょｿｵ繝弱・繝峨・謠冗判
    const childLabels = new Set(filteredRelations.map(r => r.child));
    
    filteredConcepts.forEach(concept => {
      const pos = nodePositions[concept.id] || { x: 0, y: 0 };
      
      ctx.font = '14px monospace';
      const textMetrics = ctx.measureText(concept.label);
      const padding = 20;
      const width = textMetrics.width + padding * 2;
      const height = 40;

      const isRoot = !childLabels.has(concept.label);
      const isHighlighted = searchTerm && concept.label.toLowerCase().includes(searchTerm.toLowerCase());
      
      ctx.fillStyle = isRoot 
        ? 'rgba(200, 100, 100, 0.8)'
        : selectedConcept?.id === concept.id 
        ? 'rgba(255, 127, 80, 0.8)' 
        : isHighlighted 
        ? 'rgba(100, 200, 100, 0.8)'
        : 'rgba(240, 230, 140, 1.0)';
      ctx.strokeStyle = isRoot ? '#800' : '#333';
      ctx.lineWidth = isRoot ? 3 : 2;
      
      ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetX = 2;
      ctx.shadowOffsetY = 2;
      
      ctx.fillRect(pos.x - width/2, pos.y - height/2, width, height);
      ctx.strokeRect(pos.x - width/2, pos.y - height/2, width, height);
      
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;

      ctx.fillStyle = '#000';
      ctx.font = '14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(concept.label, pos.x, pos.y);
    });

    ctx.restore();
  }, [filteredConcepts, filteredRelations, selectedConcept, searchTerm, zoom, pan, nodePositions]);

  // 繝槭え繧ｹ繧､繝吶Φ繝医ワ繝ｳ繝峨Λ
  const handleCanvasClick = (event) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left - pan.x - canvas.width / 2) / zoom;
    const y = (event.clientY - rect.top - pan.y - canvas.height / 2) / zoom;

    const clickedConcept = filteredConcepts.find(concept => {
      const pos = nodePositions[concept.id] || { x: 0, y: 0 };
      
      const ctx = canvas.getContext('2d');
      ctx.font = '14px monospace';
      const textMetrics = ctx.measureText(concept.label);
      const padding = 20;
      const width = textMetrics.width + padding * 2;
      const height = 40;
      
      return x >= pos.x - width/2 && x <= pos.x + width/2 &&
             y >= pos.y - height/2 && y <= pos.y + height/2;
    });

    setSelectedConcept(clickedConcept || null);
  };

  const handleMouseDown = (e) => {
    if (e.shiftKey) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    }
  };

  const handleMouseMove = (e) => {
    if (isDragging) {
      setPan({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom(prev => Math.max(0.3, Math.min(3, prev * delta)));
  };

  const handleZoomIn = () => setZoom(prev => Math.min(prev * 1.2, 3));
  const handleZoomOut = () => setZoom(prev => Math.max(prev / 1.2, 0.3));
  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  if (!data) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-gray-500">繝・・繧ｿ縺後Ο繝ｼ繝峨＆繧後※縺・∪縺帙ｓ</p>
      </div>
    );
  }

  return (
    <div className="flex h-full">
      {/* 繧ｵ繧､繝峨ヱ繝阪Ν */}
      <div className={`bg-white border-r overflow-y-auto transition-all duration-300 ${
        isSidebarVisible ? 'w-80' : 'w-0'
      }`}>
        <div className={`${isSidebarVisible ? 'p-4' : 'overflow-hidden'}`}>
          {/* 讀懃ｴ｢繝懊ャ繧ｯ繧ｹ */}
          <div className="mb-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
              <input
                type="text"
                placeholder="讎ょｿｵ繧呈､懃ｴ｢..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* 繝｡繧ｿ繝・・繧ｿ陦ｨ遉ｺ */}
          {data.metadata && (
            <div className="mb-4 p-3 bg-gray-50 rounded-lg text-sm">
              <p className="text-gray-600">繝輔ぃ繧､繝ｫ: {data.metadata.fileName}</p>
              <p className="text-gray-600">讎ょｿｵ謨ｰ: {filteredConcepts.length} / {data.metadata.conceptCount}</p>
              <p className="text-gray-600">髢｢菫よ焚: {filteredRelations.length} / {data.metadata.relationCount}</p>
            </div>
          )}

          {/* 繧ｷ繝溘Η繝ｬ繝ｼ繧ｷ繝ｧ繝ｳ蛻ｶ蠕｡ */}
          <div className="mb-4">
            <button
              onClick={() => setIsSimulating(!isSimulating)}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded transition"
            >
              {isSimulating ? <Pause size={16} /> : <Play size={16} />}
              {isSimulating ? '繧ｷ繝溘Η繝ｬ繝ｼ繧ｷ繝ｧ繝ｳ蛛懈ｭ｢' : '繧ｷ繝溘Η繝ｬ繝ｼ繧ｷ繝ｧ繝ｳ髢句ｧ・}
            </button>
          </div>

          {/* 驕ｸ謚槭＆繧後◆讎ょｿｵ縺ｮ隧ｳ邏ｰ */}
          {selectedConcept && (
            <div className="p-4 bg-blue-50 rounded-lg">
              <h3 className="font-bold text-lg mb-2">{selectedConcept.label}</h3>
              {selectedConcept.def && (
                <p className="text-sm text-gray-600 mb-2">{selectedConcept.def}</p>
              )}
              {selectedConcept.slots.length > 0 && (
                <div className="mt-2">
                  <p className="text-sm font-semibold">繧ｹ繝ｭ繝・ヨ:</p>
                  <ul className="text-sm text-gray-600">
                    {selectedConcept.slots.map(slot => (
                      <li key={slot.id}>窶｢ {slot.role} ({slot.classConstraint})</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 繧ｰ繝ｩ繝戊｡ｨ遉ｺ繧ｨ繝ｪ繧｢ */}
      <div className="flex-1 relative">
        {/* 繧ｵ繧､繝峨ヰ繝ｼ繝医げ繝ｫ繝懊ち繝ｳ */}
        <button
          onClick={() => setIsSidebarVisible(!isSidebarVisible)}
          className="absolute top-4 left-4 z-10 p-2 bg-white rounded-lg shadow-md hover:bg-gray-100"
          title={isSidebarVisible ? '繧ｵ繧､繝峨ヰ繝ｼ繧帝國縺・ : '繧ｵ繧､繝峨ヰ繝ｼ繧定｡ｨ遉ｺ'}
        >
          {isSidebarVisible ? (
            <ChevronLeft size={20} />
          ) : (
            <ChevronRight size={20} />
          )}
        </button>

        {/* 繧ｺ繝ｼ繝繧ｳ繝ｳ繝医Ο繝ｼ繝ｫ */}
        <div className="absolute top-4 right-4 flex flex-col gap-2 bg-white rounded-lg shadow-md p-2">
          <button
            onClick={handleZoomIn}
            className="p-2 hover:bg-gray-100 rounded"
            title="繧ｺ繝ｼ繝繧､繝ｳ"
          >
            <ZoomIn size={20} />
          </button>
          <button
            onClick={handleZoomOut}
            className="p-2 hover:bg-gray-100 rounded"
            title="繧ｺ繝ｼ繝繧｢繧ｦ繝・
          >
            <ZoomOut size={20} />
          </button>
          <button
            onClick={handleResetView}
            className="p-2 hover:bg-gray-100 rounded"
            title="繝ｪ繧ｻ繝・ヨ"
          >
            <Move size={20} />
          </button>
        </div>

        {/* 謫堺ｽ懆ｪｬ譏・*/}
        <div className="absolute bottom-4 left-4 bg-white rounded-lg shadow-md p-3 text-sm text-gray-600">
          <p>Shift + 繝峨Λ繝・げ: 逕ｻ髱｢遘ｻ蜍・/p>
          <p>繝槭え繧ｹ繝帙う繝ｼ繝ｫ: 繧ｺ繝ｼ繝</p>
          <p>繧ｯ繝ｪ繝・け: 讎ょｿｵ驕ｸ謚・/p>
          <p className="text-xs mt-1">繝ｫ繝ｼ繝医ヮ繝ｼ繝会ｼ郁ｵ､・峨→驕ｸ謚樔ｸｭ縺ｮ繝弱・繝峨・蝗ｺ螳・/p>
        </div>

        {/* 繧ｺ繝ｼ繝繝ｬ繝吶Ν陦ｨ遉ｺ */}
        <div className={`absolute top-4 ${isSidebarVisible ? 'left-16' : 'left-16'} bg-white rounded-lg shadow-md px-3 py-2 text-sm text-gray-700`}>
          繧ｺ繝ｼ繝: {Math.round(zoom * 100)}%
        </div>

        {/* Canvas */}
        <canvas
          ref={canvasRef}
          className="w-full h-full cursor-crosshair"
          onClick={handleCanvasClick}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
        />
      </div>
    </div>
  );
};

{/* <div className="flex-1 p-4 bg-white overflow-hidden flex flex-col" style={{ minWidth: 0 }}></div>縺ｮ荳ｭ縺ｫMetaCognitionPanel繧ФnfiedSemanticEditor縺碁・鄂ｮ縺輔ｌ縺ｦ縺・ｋ */}

// ==================== 繝｡繧ｿ隱咲衍遏･隴倥ヱ繝阪Ν ====================
const MetaCognitionPanel = ({ highlightedIndices, onAreaClick, onAreaContextMenu, onShowGeneralStructure }: { highlightedIndices: number[], onAreaClick?: (index: number) => void, onAreaContextMenu?: (index: number) => void, onShowGeneralStructure?: () => void }) => {
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const areas = [
    {
      title: '萓・',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭</span>
            <span className="ml-1">縲悟撫鬘後・隗｣豎ｺ譁ｹ豕輔阪ｒ隱ｭ縺ｿ蜿悶ｋ縺ｹ縺・/span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭｡</span>
            <div className="ml-1">
              <div>莉･荳九・繧ｹ繝・ャ繝励ｒ螳溯｡後☆繧九・縺瑚ｪｭ縺ｿ蜿悶ｊ縺ｫ雋｢迪ｮ縺吶ｋ</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">謨呎攝縺ｫ蜃ｺ縺ｦ縺阪◆繧ゅ・縺ｨ縺ｯ逡ｰ縺ｪ繧九御ｻ｣譯医→縺ｪ繧玖ｧ｣豎ｺ遲悶阪ｒ閾ｪ蛻・〒諠ｳ螳・/span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">莉｣譯医ｒ蜷ｫ繧√◆縲後Γ繝ｪ繝・ヨ繝ｻ繝・Γ繝ｪ繝・ヨ縲阪ｒ豈碑ｼ・/span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">3.</span>
                  <span className="ml-1">1・・縺ｧ閠・∴縺溘％縺ｨ繧ょ盾閠・↓縺励▽縺､縲梧治逕ｨ蝓ｺ貅悶阪ｒ閾ｪ蛻・〒閠・∴繧・/span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">竭｢</span>
            <span className="ml-1">縲梧橿陦馴幕逋ｺ閠・・隕也せ縺ｧ縺ｩ縺ｮ譁ｹ豕輔ｒ謗｡逕ｨ縺吶ｋ縺区ｱｺ繧√ｋ縺薙→縲阪ｒ霑ｽ菴馴ｨ薙＠縺ｦ逅・ｧ｣繧呈ｷｱ繧√ｋ縺薙→縺ｫ郢九′繧九◆繧・/span>
          </div>
        </div>
      )
    },
    {
      title: '萓・',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭</span>
            <span className="ml-1">縲悟撫鬘後・隗｣豎ｺ譁ｹ豕輔阪ｒ隱ｭ縺ｿ蜿悶ｋ縺ｹ縺・/span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭｡</span>
            <div className="ml-1">
              <div>莉･荳九・繧ｹ繝・ャ繝励ｒ螳溯｡後☆繧九・縺瑚ｪｭ縺ｿ蜿悶ｊ縺ｫ雋｢迪ｮ縺吶ｋ</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">縲碁未騾｣縺吶ｋ繧ｹ繝・・繧ｯ繝帙Ν繝繝ｼ縲阪・隕ｳ轤ｹ縺九ｉ・後◎縺ｮ縲悟撫鬘後・隗｣豎ｺ譁ｹ豕輔阪′縲梧ｺ縺溘☆縺ｹ縺榊宛邏・阪ｒ閾ｪ蛻・〒諠ｳ螳・/span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">縲瑚・∴繧峨ｌ繧玖ｧ｣豎ｺ譁ｹ豕輔阪ｒ閾ｪ蛻・〒縺・￥縺､縺区Φ螳・/span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">3.</span>
                  <span className="ml-1">1・・縺ｧ閠・∴縺溘％縺ｨ繧貞盾閠・↓縺励▽縺､縲瑚ｧ｣豎ｺ縺吶∋縺榊撫鬘後・髮｣縺励＆縲阪ｒ閾ｪ蛻・〒閠・∴繧・/span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">竭｢</span>
            <span className="ml-1">縲後←縺ｮ譁ｹ豕輔ｒ謗｡逕ｨ縺吶ｋ縺九ｒ諢乗晄ｱｺ螳壹☆繧九阪％縺ｨ繧定ｿｽ菴馴ｨ薙＠縺ｦ逅・ｧ｣繧呈ｷｱ繧√ｋ縺薙→縺ｫ縺､縺ｪ縺後ｋ縺溘ａ</span>
          </div>
        </div>
      )
    },
    {
      title: '萓・',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭</span>
            <span className="ml-1">縲悟撫鬘後・隗｣豎ｺ譁ｹ豕輔阪ｒ隱ｭ縺ｿ蜿悶ｋ縺ｹ縺・/span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭｡</span>
            <div className="ml-1">
              <div>莉･荳九・繧ｹ繝・ャ繝励ｒ螳溯｡後☆繧九・縺瑚ｪｭ縺ｿ蜿悶ｊ縺ｫ雋｢迪ｮ縺吶ｋ</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">縲瑚・蛻・↑繧翫・隗｣豎ｺ遲悶阪ｒ諠ｳ螳・/span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">1縺ｧ閠・∴縺溘％縺ｨ繧貞盾閠・↓縺励▽縺､縲梧治逕ｨ逅・罰縲阪ｒ閾ｪ蛻・〒閠・∴繧・/span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">竭｢</span>
            <span className="ml-1">縲後←縺ｮ譁ｹ豕輔ｒ謗｡逕ｨ縺吶ｋ縺九ｒ諢乗晄ｱｺ螳壹☆繧九阪％縺ｨ繧定ｿｽ菴馴ｨ薙＠縺ｦ逅・ｧ｣繧呈ｷｱ繧√ｋ縺薙→縺ｫ縺､縺ｪ縺後ｋ縺溘ａ</span>
          </div>
        </div>
      )
    },
    {
      title: '萓・',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭</span>
            <span className="ml-1">縲悟撫鬘後・隗｣豎ｺ譁ｹ豕輔阪ｒ隱ｭ縺ｿ蜿悶ｋ縺ｹ縺・/span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭｡</span>
            <div className="ml-1">
              <div>莉･荳九・繧ｹ繝・ャ繝励ｒ螳溯｡後☆繧九・縺瑚ｪｭ縺ｿ蜿悶ｊ縺ｫ雋｢迪ｮ縺吶ｋ</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">縲碁未騾｣縺吶ｋ繧ｹ繝・・繧ｯ繝帙Ν繝繝ｼ縲阪・隕ｳ轤ｹ縺九ｉ・後◎縺ｮ縲悟撫鬘後・隗｣豎ｺ譁ｹ豕輔阪′縲梧ｺ縺溘☆縺ｹ縺榊宛邏・阪ｒ閾ｪ蛻・〒諠ｳ螳・/span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">縲瑚・∴縺・ｋ隗｣豎ｺ譁ｹ豕輔阪ｒ閾ｪ蛻・〒縺・￥縺､縺区Φ螳・/span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">3.</span>
                  <span className="ml-1">1・・縺ｧ閠・∴縺溘％縺ｨ繧貞盾閠・↓縺励▽縺､縲瑚ｧ｣豎ｺ譁ｹ驥昴阪ｒ閾ｪ蛻・〒閠・∴繧・/span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">竭｢</span>
            <span className="ml-1">縲後←縺ｮ譁ｹ豕輔ｒ謗｡逕ｨ縺吶ｋ縺九ｒ諢乗晄ｱｺ螳壹☆繧九阪％縺ｨ繧定ｿｽ菴馴ｨ薙＠縺ｦ逅・ｧ｣繧呈ｷｱ繧√ｋ縺薙→縺ｫ縺､縺ｪ縺後ｋ縺溘ａ</span>
          </div>
        </div>
      )
    },
    {
      title: '萓・',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭</span>
            <span className="ml-1">縲梧眠縺励＞謚陦鍋噪莉慕ｵ・∩縲阪ｒ隱ｭ縺ｿ蜿悶ｋ縺ｹ縺・/span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭｡</span>
            <div className="ml-1">
              <div>莉･荳九・繧ｹ繝・ャ繝励ｒ螳溯｡後☆繧九・縺瑚ｪｭ縺ｿ蜿悶ｊ縺ｫ雋｢迪ｮ縺吶ｋ</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">縺昴ｌ縺後悟ｿ・ｦ√↓縺ｪ繧句・菴鍋噪蝣ｴ髱｢縲阪ｒ諠ｳ蜒・/span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">1縺ｧ閠・∴縺溘％縺ｨ繧貞盾閠・↓縺励▽縺､縲悟ｿ・ｦ∵ｧ縲阪ｒ閾ｪ蛻・〒諠ｳ螳・/span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">竭｢</span>
            <span className="ml-1">縲悟ｮ溽樟縺吶∋縺肴眠縺励＞謚陦鍋噪莉慕ｵ・∩縺ｮ隕∵ｱゆｻ墓ｧ倥ｒ閠・∴繧九阪％縺ｨ繧定ｿｽ菴馴ｨ薙＠縺ｦ逅・ｧ｣繧呈ｷｱ繧√ｋ縺薙→縺ｫ縺､縺ｪ縺後ｋ縺溘ａ</span>
          </div>
        </div>
      )
    },
    {
      title: '萓・',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭</span>
            <span className="ml-1">縲梧橿陦謎ｻ墓ｧ倥・隧ｳ邏ｰ縲阪ｒ隱ｭ縺ｿ蜿悶ｋ縺ｹ縺・/span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭｡</span>
            <div className="ml-1">
              <div>莉･荳九・繧ｹ繝・ャ繝励ｒ螳溯｡後☆繧九・縺瑚ｪｭ縺ｿ蜿悶ｊ縺ｫ雋｢迪ｮ縺吶ｋ</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">縲梧怙邨ら岼讓吶ｒ驕疲・縺吶ｋ縺溘ａ縺ｮ蜑ｯ逶ｮ讓吶阪ｒ諠ｳ蜒・/span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">1縺ｧ閠・∴縺溘％縺ｨ繧貞盾閠・↓縺励▽縺､縲悟ｽｹ蜑ｲ縺ｨ蠢・ｦ∵ｧ縲阪ｒ閾ｪ蛻・〒諠ｳ螳・/span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">竭｢</span>
            <span className="ml-1">縲後←繧薙↑隕∫ｴ謚陦薙ｒ螳溽樟縺吶∋縺阪°繧呈紛逅・☆繧九阪％縺ｨ繧定ｿｽ菴馴ｨ薙＠縺ｦ逅・ｧ｣繧呈ｷｱ繧√ｋ縺薙→縺ｫ縺､縺ｪ縺後ｋ縺溘ａ</span>
          </div>
        </div>
      )
    },
    {
      title: '萓・',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭</span>
            <span className="ml-1">縲瑚ｧ｣豎ｺ縺碁屮縺励＞蝠城｡後阪ｒ隱ｭ縺ｿ蜿悶ｋ縺ｹ縺・/span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">竭｡</span>
            <div className="ml-1">
              <div>莉･荳九・繧ｹ繝・ャ繝励ｒ螳溯｡後☆繧九・縺瑚ｪｭ縺ｿ蜿悶ｊ縺ｫ雋｢迪ｮ縺吶ｋ</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">縲碁屮縺励＆縺ｫ逶ｴ髱｢縺吶ｋ蜈ｷ菴鍋噪蝣ｴ髱｢縲阪ｒ閾ｪ蛻・〒諠ｳ螳・/span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">1縺ｧ閠・∴縺溘％縺ｨ繧貞盾閠・↓縺励▽縺､縲瑚ｧ｣縺上∋縺榊撫鬘後◎縺ｮ繧ゅ・縺ｮ逅・ｧ｣縺ｨ縺昴・蝠城｡瑚ｧ｣豎ｺ縺ｮ髮｣縺励＆縲阪ｒ閾ｪ蛻・〒諠ｳ螳・/span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">竭｢</span>
            <span className="ml-1">縲悟撫鬘後′逕溘§繧狗憾豕√↓縺翫￠繧区橿陦薙・驕狗畑譁ｹ驥昴ｒ閠・∴繧九阪％縺ｨ繧定ｿｽ菴馴ｨ薙＠縺ｦ逅・ｧ｣繧呈ｷｱ繧√ｋ縺薙→縺ｫ縺､縺ｪ縺後ｋ縺溘ａ</span>
          </div>
        </div>
      )
    }
  ];
  useEffect(() => {
    setSelectedIndices(highlightedIndices.filter(idx => idx >= 0 && idx < areas.length));
  }, [highlightedIndices]);

  const clearSelection = () => {
    setSelectedIndices([]);
    if (onAreaClick) onAreaClick(-1);
    if (onAreaContextMenu) onAreaContextMenu(-1);
  };
  
  const handleClick = (idx: number) => {
    // 譌｢縺ｫ驕ｸ謚槭＆繧後※縺・ｋ鬆伜沺繧貞・蠎ｦ繧ｯ繝ｪ繝・け縺励◆蝣ｴ蜷医・繝上う繝ｩ繧､繝医ｒ隗｣髯､
    if (selectedIndices.length === 1 && selectedIndices[0] === idx) {
      clearSelection();
    } else {
      setSelectedIndices([idx]);
      if (onAreaClick) onAreaClick(idx);
    }
  };
  
  const handleContextMenu = (idx: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation(); // 隕ｪ隕∫ｴ縺ｸ縺ｮ莨晄眺繧帝亟縺・    
    // 譌｢縺ｫ驕ｸ謚槭＆繧後※縺・ｋ鬆伜沺繧貞・蠎ｦ蜿ｳ繧ｯ繝ｪ繝・け縺励◆蝣ｴ蜷医・繝上う繝ｩ繧､繝医→險俶・繧定ｧ｣髯､
    if (selectedIndices.length === 1 && selectedIndices[0] === idx) {
      clearSelection();
    } else {
      setSelectedIndices([idx]); // 蜿ｳ繧ｯ繝ｪ繝・け縺ｧ繧ゅワ繧､繝ｩ繧､繝・      if (onAreaContextMenu) onAreaContextMenu(idx);
    }
  };
  
  const handlePanelClick = (e: React.MouseEvent) => {
    // 繝代ロ繝ｫ縺ｮ閭梧勹驛ｨ蛻・ｼ磯伜沺繝懊ャ繧ｯ繧ｹ莉･螟厄ｼ峨ｒ繧ｯ繝ｪ繝・け縺励◆蝣ｴ蜷医√ワ繧､繝ｩ繧､繝医ｒ隗｣髯､
    if (e.target === e.currentTarget) {
      clearSelection();
    }
  };
  
  const handlePanelContextMenu = (e: React.MouseEvent) => {
    // 繝代ロ繝ｫ縺ｮ閭梧勹驛ｨ蛻・ｒ蜿ｳ繧ｯ繝ｪ繝・け縺励◆蝣ｴ蜷医√ワ繧､繝ｩ繧､繝医→險俶・繧定ｧ｣髯､
    if (e.target === e.currentTarget) {
      e.preventDefault();
      clearSelection();
    }
  };
  
  return (
    <div 
      className="meta-cognition-panel w-full h-full bg-white border border-gray-200 rounded-lg shadow p-4 flex flex-col"
      onClick={handlePanelClick}
      onContextMenu={handlePanelContextMenu}
    >
      <div
        className="flex items-center justify-between mb-4"
        onClick={(e) => {
          e.stopPropagation();
          clearSelection();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          clearSelection();
        }}
      >
        <h2 className="text-lg font-semibold text-blue-800">繝｡繧ｿ隱咲衍遏･隴・(Meta-cognitive Knowledge)</h2>
        {onShowGeneralStructure && (
          <button
            className="px-3 py-1 text-sm font-medium bg-blue-500 text-white hover:bg-blue-600 transition-colors rounded"
            onClick={onShowGeneralStructure}
          >
            荳闊ｬ讒矩繧定｡ｨ遉ｺ
          </button>
        )}
      </div>
      <div className="flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto">
        {areas.map((area, idx) => (
          <div
            key={idx}
            className={`border rounded p-3 cursor-pointer transition-colors ${selectedIndices.includes(idx) ? 'bg-blue-200 border-blue-500' : 'bg-gray-50'}`}
            onClick={(e) => { e.stopPropagation(); handleClick(idx); }}
            onContextMenu={(e) => handleContextMenu(idx, e)}
          >
            <div className="font-semibold mb-2">{area.title}</div>
            {area.content && <div className="mt-2">{area.content}</div>}
          </div>
        ))}
      </div>
      
    </div>
  );
};

// ==================== 繝｡繧､繝ｳ繧ｳ繝ｳ繝昴・繝阪Φ繝・====================
function MelageEditor() {
  // 繝｡繧ｿ隱咲衍遏･隴倥ヱ繝阪Ν螟悶け繝ｪ繝・け縺ｧ繝上う繝ｩ繧､繝郁ｧ｣髯､
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const panel = document.querySelector('.meta-cognition-panel');
      const network = document.querySelector('.network-visualization');
      // If MetaCognitionPanel exists and the click is outside it,
      // clear highlights/selection 窶・BUT do not clear when the click is inside the network visualization.
      if (panel && !panel.contains(e.target as Node) && !(network && network.contains(e.target as Node))) {
        setHighlightedMetaAreas([]);
        setSelectedSemanticRows([]);
        setSelectedSemanticRow(null);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);
  
  // 繝｡繧ｿ隱咲衍遏･隴倥ヱ繝阪Ν螟悶ｒ蜿ｳ繧ｯ繝ｪ繝・け縺ｧ繝上う繝ｩ繧､繝医→險俶・繧定ｧ｣髯､
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      const panel = document.querySelector('.meta-cognition-panel');
      const network = document.querySelector('.network-visualization');
      // MetaCognitionPanel螟悶°縺､NetworkVisualization螟悶ｒ蜿ｳ繧ｯ繝ｪ繝・け縺励◆蝣ｴ蜷医∬ｨ俶・繧貞炎髯､
      if (panel && !panel.contains(e.target as Node) && !(network && network.contains(e.target as Node))) {
        e.preventDefault(); // 繝・ヵ繧ｩ繝ｫ繝医・繧ｳ繝ｳ繝・く繧ｹ繝医Γ繝九Η繝ｼ繧呈椛蛻ｶ
        setMetaCognitionContextMenu(null);
        setHighlightedMetaAreas([]);
      }
    };
    document.addEventListener('contextmenu', handleContextMenu);
    return () => document.removeEventListener('contextmenu', handleContextMenu);
  }, []);
  // 繝｡繧ｿ隱咲衍遏･隴倥・隍・焚繝上う繝ｩ繧､繝育畑
  const [highlightedMetaAreas, setHighlightedMetaAreas] = useState<number[]>([]);
  const [highlightedMetaArea, setHighlightedMetaArea] = useState<number | null>(null);
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const [slides, setSlides] = useState([]);
  // 邱ｨ髮・ｸｭ縺ｮ繧ｹ繝ｩ繧､繝羽TML繧剃ｿ晄戟
  const [editingSlideHTML, setEditingSlideHTML] = useState('');
  const editingDebounceRef = useRef<number | null>(null);
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [contextMenu, setContextMenu] = useState(null);
  const [draggedSlide, setDraggedSlide] = useState(null);
  const [semanticData, setSemanticData] = useState({});
  const [selectedSemanticRow, setSelectedSemanticRow] = useState<number | null>(null);
  // 隍・焚驕ｸ謚槫ｯｾ蠢・ MetaCognitionPanel 縺ｮ鬆伜沺繧ｯ繝ｪ繝・け譎ゅ↓隍・焚陦後ｒ驕ｸ謚槭☆繧九◆繧√・驟榊・
  const [selectedSemanticRows, setSelectedSemanticRows] = useState<number[]>([]);
  // refs and layout / UI state required by various handlers
  const slideEditableRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const selectedImageRef = useRef<HTMLElement | null>(null);
  const isResizingRef = useRef<boolean>(false);
  const prevHighlightedNodesRef = useRef<HTMLElement[]>([]);
  const lastHoveredEl = useRef<HTMLElement | null>(null);
  const orderedCounterRef = useRef<number>(1);

  // UI state
  const [highlightedLines, setHighlightedLines] = useState<number[]>([]);
  const [semanticHighlightedLines, setSemanticHighlightedLines] = useState<number[]>([]);
  // left panel width percentage (controls slide preview + markdown area)
  // Increased default from 30 -> 42 to make slide-content and markdown editor wider
  const [leftPanelWidth, setLeftPanelWidth] = useState<number>(36);
  const [previewHeight, setPreviewHeight] = useState<number>(40);
  const [thumbnailHeight, setThumbnailHeight] = useState<number>(120);
  const [isMetaPanelVisible, setIsMetaPanelVisible] = useState<boolean>(false);
  // make meta panel a bit taller by default
  const [metaPanelHeight, setMetaPanelHeight] = useState<number>(160);
  const [semanticEditorHeight, setSemanticEditorHeight] = useState<number>(360);
  const [activeTab, setActiveTab] = useState<'markdown'|'ontology'|'metacognition'>('markdown');
  const [isSemanticTableVisible, setIsSemanticTableVisible] = useState<boolean>(true);
  // 荳闊ｬ讒矩陦ｨ遉ｺ逕ｨ
  const [showGeneralStructure, setShowGeneralStructure] = useState<boolean>(false);
  const [generalStructurePos, setGeneralStructurePos] = useState<{x: number, y: number}>({x: 0, y: 0});
  const [isDraggingGeneral, setIsDraggingGeneral] = useState<boolean>(false);
  const [dragOffset, setDragOffset] = useState<{x: number, y: number}>({x: 0, y: 0});
  // Slide scale state to track container size for responsive scaling
  const [slideScale, setSlideScale] = useState<number>(1);
  // 繝・く繧ｹ繝磯幕蟋倶ｽ咲ｽｮ(px)縺ｨ繝ｫ繝ｼ繝ｩ繝ｼ縺ｮ繝峨Λ繝・げ迥ｶ諷・  const [textStartPx, setTextStartPx] = useState<number>(0);
  const [isDraggingRuler, setIsDraggingRuler] = useState<boolean>(false);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const indentTargetRef = useRef<HTMLElement | null>(null);
  const [rulerLeftOffset, setRulerLeftOffset] = useState<number>(0);
  const slideContainerRef = useRef<HTMLDivElement | null>(null);
  
  // slide-content荳翫・驕ｸ謚樒ｯ・峇繧剃ｿ晏ｭ假ｼ・emantic row縺ｮ繝峨Λ繝・げ譎ゅ↓菴ｿ逕ｨ・・  const savedSelectionRangeRef = useRef<{ startBlockIdx: number; endBlockIdx: number } | null>(null);

  // Initialize / keep slides in sync with markdown. Avoid clobbering while user edits the slide
  // directly because the editable div effect below checks document.activeElement.
  useEffect(() => {
    try {
      const parsed = parseMarkdown(markdown);
      setSlides(parsed);
    } catch (e) {
      // ignore parse errors
    }
  }, [markdown]);

  // Clean up any stale highlight attributes on mount and slide changes
  useEffect(() => {
    const wrapper = slideEditableRef.current as HTMLElement | null;
    if (!wrapper) return;
    
    const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
    const searchRoot = slideContent || wrapper;
    const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
    
    console.log(`[cleanup] Found ${blocks.length} blocks on slide ${currentSlideIndex}`);
    
    // Clear any stale attributes/styles that shouldn't persist
    blocks.forEach((block, idx) => {
      // Don't clear if this block has active semantic or saved-selection highlights
      const hasSemantic = block.hasAttribute('data-semantic-highlight');
      const hasSaved = block.hasAttribute('data-saved-selection');
      const currentBg = block.style.backgroundColor;
      const computedBg = window.getComputedStyle(block).backgroundColor;
      
      if (idx === 0) {
        console.log(`[cleanup] Block[0] DETAILED: semantic=${hasSemantic}, saved=${hasSaved}, inline-bg="${currentBg}", computed-bg="${computedBg}", classes="${block.className}"`);
        console.log(`[cleanup] Block[0] element:`, block);
        console.log(`[cleanup] Block[0] all inline styles:`, block.getAttribute('style'));
        
        // Check all CSS properties
        const computed = window.getComputedStyle(block);
        console.log(`[cleanup] Block[0] computed background:`, computed.background);
        console.log(`[cleanup] Block[0] computed backgroundColor:`, computed.backgroundColor);
      }
      
      if (!hasSemantic && !hasSaved) {
        block.removeAttribute('data-semantic-highlight');
        block.removeAttribute('data-saved-selection');
        if (currentBg && currentBg !== '') {
          console.log(`[cleanup] Clearing background from block[${idx}]`);
          block.style.removeProperty('background-color');
          block.style.backgroundColor = '';
        }
      }
    });
  }, [currentSlideIndex]);

  // Update slide scale based on container size
  useEffect(() => {
    const updateScale = () => {
      if (slideContainerRef.current) {
        const containerWidth = slideContainerRef.current.offsetWidth;
        // Base width is assumed to be around 800px at 100% left panel width
        // Scale proportionally to maintain visual consistency
        const baseWidth = 600; // Reference width for scale = 1
        const scale = containerWidth / baseWidth;
        setSlideScale(Math.max(0.3, Math.min(scale, 2))); // Clamp between 0.3 and 2
      }
    };
    
    updateScale();
    window.addEventListener('resize', updateScale);
    
    // Also update on leftPanelWidth change
    const timer = setTimeout(updateScale, 100);
    
    return () => {
      window.removeEventListener('resize', updateScale);
      clearTimeout(timer);
    };
  }, [leftPanelWidth]);

  // 繝ｫ繝ｼ繝ｩ繝ｼ繝峨Λ繝・げ蜃ｦ逅・ 繝槭え繧ｹ遘ｻ蜍輔〒textStartPx繧呈峩譁ｰ
  useEffect(() => {
    if (!isDraggingRuler) return;
    const onMove = (e: MouseEvent) => {
      const ref = rulerRef.current;
      const editable = slideEditableRef.current as HTMLElement | null;
      if (!ref || !editable) return;
      const editRect = editable.getBoundingClientRect();
      // 繝・く繧ｹ繝磯伜沺蟾ｦ遶ｯ蝓ｺ貅悶・繝槭え繧ｹ菴咲ｽｮ
      const rawX = e.clientX - editRect.left;
      const maxWidth = editRect.width;
      // 繧ｹ繧ｱ繝ｼ繝ｫ繧帝・､画鋤
      const contentX = Math.max(0, Math.min(rawX, maxWidth)) / (slideScale || 1);
      setTextStartPx(contentX);
      // 蟇ｾ雎｡繝悶Ο繝・け縺ｫ繧､繝ｳ繝ｩ繧､繝ｳ驕ｩ逕ｨ
      if (indentTargetRef.current) {
        indentTargetRef.current.style.paddingInlineStart = `${Math.round(contentX)}px`;
      }
    };
    const onUp = () => setIsDraggingRuler(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDraggingRuler, slideScale]);

  // 繝ｫ繝ｼ繝ｩ繝ｼ縺ｨ繝・く繧ｹ繝磯伜沺縺ｮ蟾ｦ繧ｪ繝輔そ繝・ヨ繧定ｨ域ｸｬ縺励※縲√ワ繝ｳ繝峨Ν縺ｮ謠冗判菴咲ｽｮ繧定｣懈ｭ｣
  useEffect(() => {
    const updateOffset = () => {
      const ref = rulerRef.current;
      const editable = slideEditableRef.current as HTMLElement | null;
      if (!ref || !editable) return;
      const r = ref.getBoundingClientRect();
      const e = editable.getBoundingClientRect();
      setRulerLeftOffset(e.left - r.left);
    };
    updateOffset();
    window.addEventListener('resize', updateOffset);
    const t = setTimeout(updateOffset, 0);
    return () => {
      window.removeEventListener('resize', updateOffset);
      clearTimeout(t);
    };
  }, [slideScale]);

  // ontology / markdown context menu state
  const [ontologyData, setOntologyData] = useState<any>(null);
  const [ontologyError, setOntologyError] = useState<string | null>(null);
  const [markdownContextMenu, setMarkdownContextMenu] = useState<any>(null);
  // slide-content蜿ｳ繧ｯ繝ｪ繝・け繝｡繝九Η繝ｼ・亥ｯｾ蠢應ｻ倥￠逕ｨ・・  const [slideContentContextMenu, setSlideContentContextMenu] = useState<any>(null);
  const [metaCognitionContextMenu, setMetaCognitionContextMenu] = useState<{ areaIndex: number } | null>(null);
  // 蜿ｳ繧ｯ繝ｪ繝・け譎ゅ↓蠑ｷ隱ｿ陦ｨ遉ｺ縺吶ｋ蟇ｾ蠢懆｡鯉ｼ・nifiedSemanticEditor縺ｧ菴ｿ逕ｨ・・  const [highlightedSemanticRows, setHighlightedSemanticRows] = useState<number[]>([]);
  const [selectedRange, setSelectedRange] = useState<any>(null);
  const DIVIDER_HEIGHT = 8;
  const handleVerticalResize = useCallback((delta: number) => {
    // delta is px change; adjust metaPanelHeight and semanticEditorHeight accordingly
    setMetaPanelHeight(prev => Math.max(0, prev + delta));
    setSemanticEditorHeight(prev => Math.max(0, prev - delta));
  }, []);

  const handleToggleSemanticTable = useCallback(() => {
    setIsSemanticTableVisible(prev => !prev);
  }, []);
 

  // Sync editable slide content into the editable div when slide changes,
  // but do not overwrite while the user is actively editing (focused).
  useEffect(() => {
    const el = slideEditableRef.current;
    if (!el) return;
    if (document.activeElement === el) return; // don't clobber while editing
    
    // CRITICAL: if a selection marker exists in the DOM, do NOT overwrite innerHTML
    // because toolbar interactions (save-selection -> menu -> restore-selection -> insert)
    // rely on the marker being present in the DOM. Overwriting innerHTML would destroy
    // the marker and cause insertions to fall back to append-at-end behavior.
    try {
      const markerExists = el.querySelector('[data-melage-selection-marker]');
      if (markerExists) {
        try { console.log('[slide sync] skipping innerHTML update because selection marker exists'); } catch (e) {}
        return;
      }
    } catch (e) {}

    let desiredHtml = slides[currentSlideIndex]?.html || slides[currentSlideIndex]?.content || '';
    // If the slide HTML contains only an empty slide-content wrapper with a single <br>,
    // treat it as empty to avoid an accidental visual gap in the editable area.
    try {
      const onlyEmptySlideDiv = /^\s*<div[^>]*class=["'][^"']*slide-content[^"']*["'][^>]*>\s*(?:<br\s*\/?>)?\s*<\/div>\s*$/i;
      if (onlyEmptySlideDiv.test(desiredHtml)) {
        desiredHtml = '';
      }
    } catch (err) {}

    if (el.innerHTML !== desiredHtml) el.innerHTML = desiredHtml;
    setEditingSlideHTML(desiredHtml);
  }, [currentSlideIndex, slides]);

  // cleanup debounce on unmount
  useEffect(() => {
    return () => {
      try {
        if (editingDebounceRef.current) {
          clearTimeout(editingDebounceRef.current);
          editingDebounceRef.current = null;
        }
      } catch (err) {}
    };
  }, []);

  // Apply semantic highlighting to slide-content blocks
  useEffect(() => {
    const wrapper = slideEditableRef.current as HTMLElement | null;
    if (!wrapper) return;
    
    const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
    const searchRoot = slideContent || wrapper;
    const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
    
    // CRITICAL: Always clear ALL semantic highlights first, then reapply based on semanticHighlightedLines
    // This ensures removed selections properly clear their highlights
    let clearedCount = 0;
    blocks.forEach((block, idx) => {
      const hadHighlight = block.hasAttribute('data-semantic-highlight');
      const hasSavedSelection = block.hasAttribute('data-saved-selection');
      
      // Remove semantic highlight attributes and classes
      block.classList.remove('bg-yellow-200', 'semantic-highlight');
      block.removeAttribute('data-semantic-highlight');
      
      // Only clear background if it's not a saved selection
      if (!hasSavedSelection) {
        block.style.removeProperty('background-color');
        if (block.style.backgroundColor) {
          block.style.backgroundColor = '';
        }
      }
      
      if (hadHighlight) {
        clearedCount++;
        try {
          console.log(`[slide-content highlight] Cleared block[${idx}]: ${block.tagName} "${block.textContent?.substring(0, 20)}"`);
        } catch {}
      }
    });
    
    try {
      console.log(`[slide-content highlight] Cleared ${clearedCount} blocks, total blocks=${blocks.length}`);
    } catch {}
    
    if (!semanticHighlightedLines || semanticHighlightedLines.length === 0) return;
    
    // Calculate which blocks to highlight based on global line numbers
    const slideStartGlobal = calculateSlideStartLine(currentSlideIndex, markdown);
    
    try {
      console.log('[slide-content highlight] slideStartGlobal=', slideStartGlobal, 'semanticHighlightedLines=', semanticHighlightedLines, 'blocks.length=', blocks.length);
      console.log('[slide-content highlight] All blocks:', blocks.map((b, i) => `[${i}]="${b.textContent?.substring(0, 15)}"`).join(', '));
      
      // 繝槭・繧ｯ繝繧ｦ繝ｳ縺ｮ蟇ｾ蠢懊☆繧玖｡後ｒ陦ｨ遉ｺ
      const slideMarkdowns = markdown.split('---');
      const currentSlideMarkdown = slideMarkdowns[currentSlideIndex] || '';
      const markdownLines = currentSlideMarkdown.split('\n');
      console.log('[slide-content highlight] Markdown lines:', markdownLines.map((line, i) => `[${i}]="${line.substring(0, 15)}"`).join(', '));
    } catch {}
    
    semanticHighlightedLines.forEach(globalLineIdx => {
      // globalLineIdx is 0-based global line number
      const globalLine = globalLineIdx + 1; // Convert to 1-based
      
      // Calculate block index within current slide
      const blockIdx = globalLine - slideStartGlobal - 1;
      
      try {
        console.log(`[slide-content highlight] globalLineIdx=${globalLineIdx} -> globalLine=${globalLine} -> blockIdx=${blockIdx} (block exists: ${blockIdx >= 0 && blockIdx < blocks.length})`);
      } catch {}
      
      if (blockIdx >= 0 && blockIdx < blocks.length) {
        blocks[blockIdx].classList.add('semantic-highlight');
        // 繧医ｊ蠑ｷ蜉帙↓繧ｹ繧ｿ繧､繝ｫ繧帝←逕ｨ・・important縺ｧ繧ゆｸ頑嶌縺阪＆繧後ｋ蝣ｴ蜷医・蟇ｾ遲厄ｼ・        blocks[blockIdx].style.setProperty('background-color', '#fef08a', 'important');
        blocks[blockIdx].setAttribute('data-semantic-highlight', 'true');
        try {
          console.log(`  -> Highlighted block[${blockIdx}]: ${blocks[blockIdx].tagName} "${blocks[blockIdx].textContent?.substring(0, 30)}"`);
        } catch {}
      } else {
        try {
          console.warn(`  -> Block index out of range: blockIdx=${blockIdx}, blocks.length=${blocks.length}`);
        } catch {}
      }
    });
  }, [semanticHighlightedLines, currentSlideIndex, markdown, slideEditableRef]);

  // Re-apply saved-selection visuals when slide changes (so they persist across rerenders)
  useEffect(() => {
    try {
      const sel = savedSelectionRangeRef.current;
      const wrapper = slideEditableRef.current as HTMLElement | null;
      if (!wrapper) return;
      
      const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
      const searchRoot = slideContent || wrapper;
      const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
      
      if (!sel) {
        // Clear all saved-selection attributes if there's no saved selection
        blocks.forEach((b, idx) => {
          if (b.hasAttribute('data-saved-selection')) {
            console.log(`[saved-selection cleanup] Removing from block[${idx}]`);
            b.removeAttribute('data-saved-selection');
            // Restore semantic highlight if present, otherwise clear
            if (b.getAttribute('data-semantic-highlight') === 'true') {
              b.style.setProperty('background-color', '#fef08a', 'important');
            } else {
              b.style.removeProperty('background-color');
            }
          }
        });

        // 繝阪ャ繝医Ρ繝ｼ繧ｯ荳翫〒縺ｮ蜿ｳ繧ｯ繝ｪ繝・け・医さ繝ｳ繝・く繧ｹ繝茨ｼ牙・逅・ｼ・        // (Moved to NetworkVisualization; remove from this slide-content saved-selection effect)
        /* const handleNetworkContext = function(params: any) {
          try {
            const scc = (slideContentContextMenuRef && slideContentContextMenuRef.current) ? slideContentContextMenuRef.current : null;
            if (!scc) return; // slide-content 蛛ｴ縺ｧ蟇ｾ蠢應ｻ倥￠謫堺ｽ懊′繧｢繧ｯ繝・ぅ繝悶〒縺ｪ縺・
            // params may include edges similar to click/doubleClick events
            const edgesDS = edgesDSRef.current;
            if (!edgesDS) return;

            let edgeId: any = null;
            if (params && params.edges && params.edges.length > 0) edgeId = params.edges[0];
            if (!edgeId && params && (params.edge || params.edgeId)) edgeId = params.edge || params.edgeId;
            if (!edgeId) return;

            const edge = edgesDS.get(edgeId);
            if (!edge) return;

            // Find matching semantic row: prefer row.id === edgeId, otherwise match by from/to
            let foundSlideIdx: number | null = null;
            let foundLocalIdx: number | null = null;
            Object.keys(semanticData || {}).forEach((sKey) => {
              const slideIdx = parseInt(sKey, 10);
              const arr = Array.isArray(semanticData[slideIdx]) ? semanticData[slideIdx] : [];
              arr.forEach((row: any, idx: number) => {
                if (foundSlideIdx !== null) return;
                if (!row) return;
                if (row.id != null && row.id === edgeId) {
                  foundSlideIdx = slideIdx;
                  foundLocalIdx = idx;
                } else if (row.subject === edge.from && row.object === edge.to) {
                  foundSlideIdx = slideIdx;
                  foundLocalIdx = idx;
                }
              });
            });

            if (foundSlideIdx == null || foundLocalIdx == null) {
              // No matching semantic row found; nothing to attach to
              return;
            }

            const currentSlideData = Array.isArray(semanticData[foundSlideIdx]) ? [...semanticData[foundSlideIdx]] : [];
            const targetRow = { ...(currentSlideData[foundLocalIdx] || {}) };
            if (!Array.isArray(targetRow.lineRanges)) targetRow.lineRanges = [];

            // Add the highlighted global line range(s)
            if (Array.isArray(scc.globalLineIndices) && scc.globalLineIndices.length > 0) {
              const minLine = Math.min(...scc.globalLineIndices);
              const maxLine = Math.max(...scc.globalLineIndices);
              targetRow.lineRanges.push({ start: minLine, end: maxLine });
            } else if (scc.globalLineIdx !== undefined) {
              targetRow.lineRanges.push({ start: scc.globalLineIdx, end: scc.globalLineIdx });
            }

            targetRow.visibility = 'explicit';
            currentSlideData[foundLocalIdx] = targetRow;
            if (typeof onSemanticChange === 'function') {
              onSemanticChange(foundSlideIdx, currentSlideData);
            }

            // cleanup slide-content context UI and saved selection
            try { if (typeof setSlideContentContextMenu === 'function') setSlideContentContextMenu(null); } catch (e) {}
            try { if (typeof setHighlightedSemanticRows === 'function') setHighlightedSemanticRows([]); } catch (e) {}
            try { if (typeof clearSavedSelection === 'function') clearSavedSelection(); } catch (e) {}

          } catch (err) {
            console.error('[NetworkVisualization] handleNetworkContext error:', err);
          }
        };

        // Register context handlers (cover possible event names)
        try { network.on('oncontext', handleNetworkContext); } catch (e) {}
        try { network.on('contextmenu', handleNetworkContext); } catch (e) {} */
        return;
      }
      
      console.log(`[saved-selection] Applying to blocks ${sel.startBlockIdx}-${sel.endBlockIdx}`);
      blocks.forEach((b, i) => {
        if (i >= sel.startBlockIdx && i <= sel.endBlockIdx) {
          b.setAttribute('data-saved-selection', 'true');
          b.style.setProperty('background-color', 'rgba(59,130,246,0.18)', 'important');
        } else {
          if (b.hasAttribute('data-saved-selection')) {
            b.removeAttribute('data-saved-selection');
            if (b.getAttribute('data-semantic-highlight') === 'true') {
              b.style.setProperty('background-color', '#fef08a', 'important');
            } else {
              b.style.removeProperty('background-color');
            }
          }
        }
      });
    } catch (e) {}
  }, [currentSlideIndex, slides]);

  // Apply selected color to current selection inside slideEditable
  const applyColorToSelection = useCallback((color: string) => {
    const el = slideEditableRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) return; // only apply when selection inside editable

    try {
      // Wrap selection into a span with color style
      const span = document.createElement('span');
      span.style.color = color;
      // preserve existing inline styles by moving nodes
      const frag = range.extractContents();
      span.appendChild(frag);
      range.insertNode(span);
      // move caret after inserted span
      sel.removeAllRanges();
      const newRange = document.createRange();
      newRange.setStartAfter(span);
      newRange.collapse(true);
      sel.addRange(newRange);
      // update editing state and debounce sync
      setEditingSlideHTML(el.innerHTML);
      try { if (editingDebounceRef.current) clearTimeout(editingDebounceRef.current); } catch(e){}
      editingDebounceRef.current = window.setTimeout(() => {
        try {
          const html = el.innerHTML;
          const converted = htmlToMarkdown(html);
          const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
          const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('color apply sync failed', err);
        }
        editingDebounceRef.current = null;
      }, 200);
    } catch (err) {
      // fallback to execCommand for broader compatibility
      try {
        document.execCommand('styleWithCSS', false, 'true');
        document.execCommand('foreColor', false, color);
      } catch (e) {
        console.error('apply color failed', e);
      }
    }
  }, [slideEditableRef, slides, currentSlideIndex, htmlToMarkdown, setMarkdown, setSlides]);

  // listen to ColorPicker selection event
  useEffect(() => {
    const handler = (ev: any) => {
      const color = ev?.detail?.color;
      if (color) applyColorToSelection(color);
    };
    document.addEventListener('melage-color-selected', handler as EventListener);
    return () => document.removeEventListener('melage-color-selected', handler as EventListener);
  }, [applyColorToSelection]);

  // --- Image resize overlay / handlers ---
  const removeOverlay = () => {
    try {
      const ov = overlayRef.current;
      if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    } catch (e) {}
    // detach drag handler from image if present
    try {
      const img = selectedImageRef.current as any;
      if (img && img.__dragHandler) {
        try { img.removeEventListener('pointerdown', img.__dragHandler); } catch (e) {}
        try { delete img.__dragHandler; } catch (e) {}
      }
    } catch (e) {}
    overlayRef.current = null;
    selectedImageRef.current = null;
  };

  const updateOverlayPosition = (el: HTMLElement) => {
    if (!el) return;
    let ov = overlayRef.current;
    const rect = el.getBoundingClientRect();
    const scrollX = window.scrollX || window.pageXOffset || 0;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    if (!ov) return;
    ov.style.left = `${rect.left + scrollX - 4}px`;
    ov.style.top = `${rect.top + scrollY - 4}px`;
    ov.style.width = `${rect.width + 8}px`;
    ov.style.height = `${rect.height + 8}px`;
  };

  const createOverlayForImage = (imgEl: HTMLElement) => {
    if (!imgEl) return;
    // reuse if exists
    let ov = overlayRef.current;
    if (!ov) {
      ov = document.createElement('div');
      ov.style.position = 'absolute';
      ov.style.border = '1px dashed rgba(0,0,0,0.4)';
      ov.style.pointerEvents = 'none';
      ov.style.zIndex = '9999';
      // create handles
      const handles = ['tl','tr','bl','br'];
      handles.forEach(h => {
        const hd = document.createElement('div');
        hd.dataset.handle = h;
        hd.style.width = '10px';
        hd.style.height = '10px';
        hd.style.background = 'white';
        hd.style.border = '1px solid rgba(0,0,0,0.6)';
        hd.style.position = 'absolute';
        hd.style.pointerEvents = 'auto';
        hd.style.boxSizing = 'border-box';
        hd.style.borderRadius = '2px';
        // position
        if (h === 'tl') { hd.style.left='-5px'; hd.style.top='-5px'; }
        if (h === 'tr') { hd.style.right='-5px'; hd.style.top='-5px'; }
        if (h === 'bl') { hd.style.left='-5px'; hd.style.bottom='-5px'; }
        if (h === 'br') { hd.style.right='-5px'; hd.style.bottom='-5px'; }
        // pointerdown handler
        hd.addEventListener('pointerdown', (ev: PointerEvent) => {
          ev.preventDefault();
          ev.stopPropagation();
          const handleName = (ev.target as HTMLElement).dataset.handle || 'br';
          const el = selectedImageRef.current as HTMLElement | null;
          if (!el) return;
          isResizingRef.current = true;
          const startRect = el.getBoundingClientRect();
          const startW = startRect.width;
          const startH = startRect.height;
          const startX = ev.clientX;
          const startY = ev.clientY;

          const onMove = (mev: PointerEvent) => {
            try {
              let dx = mev.clientX - startX;
              let dy = mev.clientY - startY;
              let newW = startW;
              let newH = startH;
              const isCorner = handleName === 'tl' || handleName === 'tr' || handleName === 'bl' || handleName === 'br';
              if (!isCorner) {
                // side handles (not used here) - default to width change
              }
              // determine horizontal change
              if (handleName.indexOf('r') !== -1) newW = Math.max(20, startW + dx);
              if (handleName.indexOf('l') !== -1) newW = Math.max(20, startW - dx);
              if (handleName.indexOf('b') !== -1) newH = Math.max(20, startH + dy);
              if (handleName.indexOf('t') !== -1) newH = Math.max(20, startH - dy);

              // if corner, preserve aspect ratio based on dominant movement
              if (isCorner) {
                const scale = Math.max(newW / startW, newH / startH);
                newW = Math.max(20, Math.round(startW * scale));
                newH = Math.max(20, Math.round(startH * scale));
              }

              // apply sizing for images or generic elements (shapes)
              try {
                if ((el as any).tagName === 'IMG') {
                  (el as HTMLElement).style.width = `${newW}px`;
                  (el as HTMLElement).style.height = `${newH}px`;
                } else {
                  // if element contains an svg, update svg attributes
                  const svg = (el.tagName.toLowerCase() === 'svg')
                    ? (el as unknown as SVGElement)
                    : ((el as HTMLElement).querySelector('svg') as SVGElement | null);
                  if (svg && typeof (svg as SVGElement).setAttribute === 'function') {
                    try {
                      (svg as SVGElement).setAttribute('width', String(Math.round(newW)));
                      (svg as SVGElement).setAttribute('height', String(Math.round(newH)));
                    } catch (e) {}
                  }
                  // also set wrapper size
                  try { (el as HTMLElement).style.width = `${newW}px`; (el as HTMLElement).style.height = `${newH}px`; } catch (e) {}
                }
              } catch (e) {}
              updateOverlayPosition(el as HTMLElement);

              // live debounce sync
              try {
                if (editingDebounceRef.current) clearTimeout(editingDebounceRef.current);
              } catch (e) {}
              editingDebounceRef.current = window.setTimeout(() => {
                try {
                  const html = slideEditableRef.current?.innerHTML || '';
                  const converted = htmlToMarkdown(html);
                  const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
                  const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
                  setMarkdown(newMarkdown);
                  const parsed = parseMarkdown(newMarkdown);
                  setSlides(parsed);
                } catch (err) {
                  console.error('resize sync failed', err);
                }
                editingDebounceRef.current = null;
              }, 200);
            } catch (e) {}
          };

          const onUp = () => {
            isResizingRef.current = false;
            window.removeEventListener('pointermove', onMove as any);
            window.removeEventListener('pointerup', onUp as any);
            // final sync
            try {
              const html = slideEditableRef.current?.innerHTML || '';
              const converted = htmlToMarkdown(html);
              const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
              const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
              setMarkdown(newMarkdown);
              const parsed = parseMarkdown(newMarkdown);
              setSlides(parsed);
            } catch (err) { console.error('final resize sync failed', err); }
          };

          window.addEventListener('pointermove', onMove as any);
          window.addEventListener('pointerup', onUp as any);
        });

        ov!.appendChild(hd);
      });
      document.body.appendChild(ov);
      overlayRef.current = ov;
    }

    selectedImageRef.current = imgEl;
    updateOverlayPosition(imgEl);
    // make overlay visible (pointer events handled by handles)
    overlayRef.current!.style.display = 'block';
  };

  // attach click handler to contentEditable area to show overlay when an image is clicked
  useEffect(() => {
    const el = slideEditableRef.current;
    if (!el) return;
    const onClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;

      // prefer exact image targets
      if (target.tagName === 'IMG') {
        createOverlayForImage(target as HTMLElement);
        return;
      }

      // support shape wrappers (.shape) or direct svg elements
      const shapeWrapper = (target.closest && (target.closest('.shape') as HTMLElement)) || null;
      if (shapeWrapper) {
        createOverlayForImage(shapeWrapper as HTMLElement);
        return;
      }

      if (target.tagName === 'svg') {
        createOverlayForImage(target as HTMLElement);
        return;
      }

      // hide overlay when clicking outside an image/shape
      if (overlayRef.current) overlayRef.current.style.display = 'none';
      selectedImageRef.current = null;
    };
    el.addEventListener('click', onClick);
    const onScrollOrResize = () => {
      if (selectedImageRef.current) updateOverlayPosition(selectedImageRef.current);
    };
    const onDocumentClick = (ev: MouseEvent) => {
      const t = ev.target as Node | null;
      if (!t) return;
      // if click is inside editable area or overlay, ignore
      if (slideEditableRef.current && slideEditableRef.current.contains(t)) return;
      if (overlayRef.current && overlayRef.current.contains(t)) return;
      // otherwise hide overlay
      if (overlayRef.current) overlayRef.current.style.display = 'none';
      try { removeOverlay(); } catch (e) {}
    };

    window.addEventListener('scroll', onScrollOrResize);
    window.addEventListener('resize', onScrollOrResize);
    document.addEventListener('click', onDocumentClick);
    return () => {
      el.removeEventListener('click', onClick);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      document.removeEventListener('click', onDocumentClick);
      removeOverlay();
    };
  }, [slideEditableRef.current, slides, currentSlideIndex]);

  // 繝｡繧ｿ隱咲衍繝代ロ繝ｫ縺ｧ鬆伜沺繧偵け繝ｪ繝・け縺励◆縺ｨ縺阪↓縲∬ｩｲ蠖薙☆繧九そ繝槭Φ繝・ぅ繧ｯ繧ｹ陦後ｒ驕ｸ謚槭☆繧・  const handleMetaAreaClick = useCallback((areaIndex0: number) => {
    // -1 縺梧ｸ｡縺輔ｌ縺溷ｴ蜷医・繝上う繝ｩ繧､繝医→髢｢騾｣驕ｸ謚槭ｒ縺吶∋縺ｦ隗｣髯､
    if (areaIndex0 === -1) {
      setHighlightedMetaAreas([]);
      setSelectedSemanticRows([]);
      setSelectedSemanticRow(null);
      setSemanticHighlightedLines([]);
      setMetaCognitionContextMenu(null);
      return;
    }
    
    // areaIndex0 縺ｯ 0-based縲ゅョ繝ｼ繧ｿ荳ｭ縺ｮ metacognition 縺ｯ 1-based 縺ｮ謨ｰ蟄励〒菫晏ｭ倥＆繧後※縺・ｋ縺ｯ縺壹・    // 蜈ｨ繧ｹ繝ｩ繧､繝峨ｒ襍ｰ譟ｻ縺励※縲∬ｩｲ蠖馴伜沺繧呈戟縺､陦後・繧ｰ繝ｭ繝ｼ繝舌Ν繧､繝ｳ繝・ャ繧ｯ繧ｹ繧貞・縺ｦ髮・ａ繧・    const matches: number[] = [];
    let global = 0;
    for (let s = 0; s < slides.length; s++) {
      const slideData = semanticData[s] || [];
      for (let r = 0; r < slideData.length; r++) {
        const row = slideData[r];
        const areas = String(row.metacognition || '').split(',').map((v: any) => parseInt(v)).filter((n: any) => !isNaN(n));
        if (areas.includes(areaIndex0 + 1)) {
          matches.push(global);
        }
        global++;
      }
    }

    if (matches.length > 0) {
      // 隕九▽縺九▲縺溯｡後ｒ蜈ｨ縺ｦ驕ｸ謚樒憾諷九↓縺吶ｋ
      setSelectedSemanticRows(matches);
      setSelectedSemanticRow(matches[0]);
      setHighlightedMetaAreas([areaIndex0]);
    } else {
      // 隕九▽縺九ｉ縺ｪ縺代ｌ縺ｰ驕ｸ謚櫁ｧ｣髯､縺励※鬆伜沺縺縺代ワ繧､繝ｩ繧､繝・      setSelectedSemanticRows([]);
      setSelectedSemanticRow(null);
      setHighlightedMetaAreas([areaIndex0]);
    }
  }, [slides, semanticData, setSelectedSemanticRows, setSelectedSemanticRow, setSemanticHighlightedLines, setMetaCognitionContextMenu]);

  // 繝槭・繧ｯ繝繧ｦ繝ｳ縺ｮ繝上う繝ｩ繧､繝郁｡後↓蜷医ｏ縺帙※繧ｹ繝ｩ繧､繝峨・繝ｬ繝薙Η繝ｼ蜀・・蟇ｾ蠢懆ｦ∫ｴ繧偵ワ繧､繝ｩ繧､繝医☆繧・  useEffect(() => {
    try {
      // combined highlighted lines for current slide: highlightedLines (relative) + semanticHighlightedLines filtered to current slide
      const el = slideEditableRef.current;
      if (!el) return;

      // clear previous highlights
      (prevHighlightedNodesRef.current || []).forEach(n => {
        try { n.style.backgroundColor = ''; } catch (e) {}
      });
      prevHighlightedNodesRef.current = [];

      const slide = slides[currentSlideIndex];
      const slideContent = slide?.content || '';
      const lines = slideContent.split('\n');
      if (lines.length === 0) return;

      const slideStart = calculateSlideStartLine(currentSlideIndex, markdown); // 0-based global start line

      // start with relative highlightedLines (already relative to current slide)
      const relativeSet = new Set<number>((highlightedLines || []).map((n: number) => Number(n)).filter((n: any) => !isNaN(n)));

      // DON'T add semanticHighlightedLines here - they are handled by a separate useEffect
      // that applies stronger highlighting with data-semantic-highlight attribute
      // (semanticHighlightedLines || []).forEach((absIdx: number) => {
      //   const idx = Number(absIdx);
      //   if (isNaN(idx)) return;
      //   // convert to relative index within current slide
      //   if (idx >= slideStart && idx < slideStart + lines.length) {
      //     relativeSet.add(idx - slideStart);
      //   }
      // });

      if (relativeSet.size === 0) return;

      // helper: normalize markdown line -> plain snippet (remove leading markers like '# ', '- ', list numbers, bold/italic)
      const normalize = (s: string) => {
        if (!s) return '';
        let t = String(s).trim();
        // remove heading markers and block markers
        t = t.replace(/^\s*#{1,6}\s*/, '');
        t = t.replace(/^\s*>\s*/, '');
        t = t.replace(/^\s*[-*+]\s*/, '');
        t = t.replace(/^\s*\d+\.\s*/, '');
        // remove emphasis markers
        t = t.replace(/\*\*(.+?)\*\*/g, '$1');
        t = t.replace(/\*(.+?)\*/g, '$1');
        t = t.replace(/`(.+?)`/g, '$1');
        // collapse whitespace
        t = t.replace(/\s+/g, ' ').trim();
        return t;
      };

      // For each relative index, find a node in editable that contains that line text and highlight its block ancestor
      relativeSet.forEach((relIdx) => {
        const rawLine = (lines[relIdx] || '');
        const text = normalize(rawLine);
        if (!text) return;

        // search for a text node containing a snippet of the normalized line (first 20 chars)
        const snippet = text.substring(0, 20);
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null as any);
        let node: Node | null = walker.nextNode();
        while (node) {
          const nvRaw = node.nodeValue || '';
          const nv = normalize(nvRaw);
          if (nv && (nv.includes(snippet) || snippet.includes(nv))) {
            const parentEl = (node.parentElement || node.parentNode) as HTMLElement | null;
            if (parentEl) {
              // find a block-level ancestor to highlight
                  // prefer specific block elements only; avoid highlighting a generic div (slide root)
                  const block = (parentEl.closest && parentEl.closest('li,h1,h2,h3,p')) as HTMLElement || null;
                  if (block && slideEditableRef.current && slideEditableRef.current.contains(block)) {
                    try {
                      block.style.backgroundColor = 'rgba(255,241,118,0.35)'; // soft yellow
                      prevHighlightedNodesRef.current.push(block);
                    } catch (e) {}
                  }
              break;
            }
          }
          node = walker.nextNode();
        }
      });
    } catch (err) {
      // ignore
    }
    // cleanup on unmount: clear highlights
    return () => {
      try {
        (prevHighlightedNodesRef.current || []).forEach(n => { try { n.style.backgroundColor = ''; } catch (e) {} });
        prevHighlightedNodesRef.current = [];
      } catch (e) {}
    };
  }, [highlightedLines, currentSlideIndex, slides, markdown]);
  // Note: semanticHighlightedLines removed from dependencies - handled by separate useEffect

  const updateSemanticDataOnMarkdownChange = useCallback((newMarkdown) => {
    const newSlides = parseMarkdown(newMarkdown);
    
    const updatedSemanticData = Object.entries(semanticData as any).reduce((acc: any, [slideIndex, slideData]: any) => {
      if (!slideData || (slideData as any[]).length === 0) return { ...acc, [slideIndex]: slideData };
      
      const slideContent = newSlides[slideIndex]?.content || '';
      const lines = slideContent.split('\n');
      const slideStartLine = calculateSlideStartLine(parseInt(slideIndex), newMarkdown);
      
      const updatedData = (slideData as any[]).map((row: any) => {
        if (row.textContent) {
          const newPosition = findTextPosition(lines, row.textContent);
          if (newPosition !== -1) {
            const lineSpan = row.endLine - row.startLine;
            return {
              ...row,
              startLine: slideStartLine + newPosition + 1,
              endLine: slideStartLine + newPosition + 1 + lineSpan,
              lastKnownPosition: slideStartLine + newPosition + 1
            };
          }
        }
        
        return {
          ...row,
          startLine: Math.max(slideStartLine + 1, row.lastKnownPosition),
          endLine: Math.max(slideStartLine + 1, row.lastKnownPosition + (row.endLine - row.startLine))
        };
      });
      
      return { ...acc, [slideIndex]: updatedData };
    }, {});
    
    setSemanticData(updatedSemanticData);
  }, [semanticData]);

  const handleMarkdownChange = useCallback((e) => {
    const newMarkdown = e.target.value;
    setMarkdown(newMarkdown);
    // 繧ｻ繝槭Φ繝・ぅ繧ｯ繧ｹ繝・・繧ｿ縺ｮ譖ｴ譁ｰ繧帝≦蟒ｶ螳溯｡・    requestAnimationFrame(() => {
      updateSemanticDataOnMarkdownChange(newMarkdown);
    });
  }, [updateSemanticDataOnMarkdownChange]);

  const handleSlideSelect = useCallback((index) => {
    setCurrentSlideIndex(index);
    const slideMarkdowns = markdown.split('---');
    const beforeSlides = slideMarkdowns.slice(0, index).join('---');
    if (textareaRef.current) {
      textareaRef.current.setSelectionRange(beforeSlides.length, beforeSlides.length);
      textareaRef.current.focus();
    }
  }, [markdown]);

  const handleNextSlide = useCallback(() => {
    setCurrentSlideIndex(prev => 
      prev < slides.length - 1 ? prev + 1 : prev
    );
  }, [slides.length]);

  const handlePrevSlide = useCallback(() => {
    setCurrentSlideIndex(prev => prev > 0 ? prev - 1 : prev);
  }, []);

  const handleInsert = useCallback((text) => {
    if (!textareaRef.current) return;
    
    const start = textareaRef.current.selectionStart;
    const end = textareaRef.current.selectionEnd;
    const newMarkdown = markdown.substring(0, start) + text + markdown.substring(end);
    setMarkdown(newMarkdown);
    
    setTimeout(() => {
      textareaRef.current.setSelectionRange(start + text.length, start + text.length);
      textareaRef.current.focus();
    }, 0);
  }, [markdown]);

  const focusPlaceholderById = useCallback((placeholderId?: string | null) => {
    if (!placeholderId) return;
    requestAnimationFrame(() => {
      const wrapper = slideEditableRef.current as HTMLElement | null;
      if (!wrapper) return;
      const placeholder = wrapper.querySelector(`[data-melage-placeholder-id="${placeholderId}"]`) as HTMLElement | null;
      if (!placeholder) return;
      const target = (placeholder.querySelector('[data-melage-placeholder-text]') as HTMLElement | null) || placeholder;
      const sel = window.getSelection();
      if (!sel) return;
      try {
        const range = document.createRange();
        if (target.childNodes.length > 0) {
          range.selectNodeContents(target);
        } else {
          range.selectNode(target);
        }
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (e) {
        return;
      }
      try {
        placeholder.removeAttribute('data-melage-placeholder-id');
        placeholder.removeAttribute('data-melage-placeholder');
      } catch (e) {}
    });
  }, []);

  // Insert or transform selection into a list depending on the active tab or current focus
  const handleInsertList = useCallback((type: string) => {
    // If the user has the caret/selection inside the slide preview, prefer inserting into the slide.
    const selCheck = window.getSelection();
    let selectionInSlide = false;
    try {
      if (selCheck && selCheck.rangeCount > 0 && slideEditableRef.current) {
        const r = selCheck.getRangeAt(0);
        const common = r.commonAncestorContainer as Node;
        if (common && slideEditableRef.current.contains(common)) {
          selectionInSlide = true;
        }
      }
    } catch (e) {}

  try { console.log('[handleInsertList] selectionInSlide=', selectionInSlide); } catch (e) {}

    // Fallback: if the current window.getSelection() didn't point inside the slide,
    // try the saved range stored by the melage-save-selection handler (document.__melage_lastRange).
    // This handles timing cases where the browser selection is lost between menu open/choice.
    if (!selectionInSlide) {
      try {
        const saved: any = (document as any).__melage_lastRange;
        if (saved && slideEditableRef.current) {
          const common = (saved.commonAncestorContainer || saved.startContainer || null) as Node | null;
          if (common && slideEditableRef.current.contains(common)) {
            try {
              const sel2 = window.getSelection();
              sel2.removeAllRanges();
              // use a clone if available to avoid reusing the same Range object
              const r2 = typeof saved.cloneRange === 'function' ? saved.cloneRange() : saved;
              sel2.addRange(r2);
              selectionInSlide = true;
            } catch (err) {
              // ignore and continue
            }
          }
        }
      } catch (e) {}
    }

    // If markdown tab is active and selection is NOT inside slide, transform textarea selection into a list
    if (!selectionInSlide && activeTab === 'markdown' && textareaRef.current) {
      const ta = textareaRef.current;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const selected = markdown.substring(start, end) || '';

      if (!selected) {
        // no selection: insert a placeholder list item. For ordered lists, use a running counter.
        if (type === 'ordered') {
          const num = orderedCounterRef.current || 1;
          const placeholder = `${num}. 繝ｪ繧ｹ繝磯・岼\n`;
          handleInsert(placeholder);
          orderedCounterRef.current = (orderedCounterRef.current || 1) + 1;
        } else if (type === 'ordered-paren') {
          const num = orderedCounterRef.current || 1;
          const placeholder = `${num}) 繝ｪ繧ｹ繝磯・岼\n`;
          handleInsert(placeholder);
          orderedCounterRef.current = (orderedCounterRef.current || 1) + 1;
        } else {
          const placeholder = type === 'checkbox' ? '- [ ] 繝ｪ繧ｹ繝磯・岼\n' : '- 繝ｪ繧ｹ繝磯・岼\n';
          handleInsert(placeholder);
          // reset ordering when inserting a non-ordered list
          orderedCounterRef.current = 1;
        }
        return;
      }

      const lines = selected.split('\n');
      let outLines: string[] = [];
      if (type === 'unordered-asterisk') outLines = lines.map(l => (l.trim() === '' ? '' : '* ' + l));
      else if (type === 'unordered-plus') outLines = lines.map(l => (l.trim() === '' ? '' : '+ ' + l));
      else if (type === 'checkbox') outLines = lines.map(l => (l.trim() === '' ? '' : '- [ ] ' + l));
      else if (type === 'ordered') {
        outLines = lines.map((l, idx) => (l.trim() === '' ? '' : `${idx + 1}. ${l}`));
      } else if (type === 'ordered-paren') {
        outLines = lines.map((l, idx) => (l.trim() === '' ? '' : `${idx + 1}) ${l}`));
      } else outLines = lines.map(l => (l.trim() === '' ? '' : '- ' + l));

      const replaced = outLines.join('\n');
      const newMarkdown = markdown.substring(0, start) + replaced + markdown.substring(end);
      setMarkdown(newMarkdown);

      setTimeout(() => {
        const pos = start + replaced.length;
        ta.setSelectionRange(pos, pos);
        ta.focus();
      }, 0);
      return;
    }

    // Otherwise, try to insert HTML list into the contentEditable slide
    const container = slideEditableRef.current;
    if (!container) {
      // fallback to simple insert into markdown
      handleInsert(type === 'ordered' ? '1. 繝ｪ繧ｹ繝磯・岼\n' : type === 'checkbox' ? '- [ ] 繝ｪ繧ｹ繝磯・岼\n' : '- 繝ｪ繧ｹ繝磯・岼\n');
      return;
    }

    const placeholderId = `melage-placeholder-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const placeholderTextSpan = '<span data-melage-placeholder-text="true">繝ｪ繧ｹ繝磯・岼</span>';
    const buildPlaceholderLi = (inner: string, extraAttrs: string[] = []) => {
      const attrs = [...extraAttrs];
      if (placeholderId) {
        attrs.push('data-melage-placeholder="true"');
        attrs.push(`data-melage-placeholder-id="${placeholderId}"`);
      }
      const attrString = attrs.length ? ' ' + attrs.join(' ') : '';
      return `<li${attrString}>${inner}</li>`;
    };
    const requestPlaceholderFocus = () => focusPlaceholderById(placeholderId);

    // Ensure the slide editable has focus before performing DOM insertion so
    // that Range/Selection operations behave predictably.
    try { if (typeof container.focus === 'function') container.focus(); } catch (e) {}

    const sel = window.getSelection();
    let range: Range | null = null;
    if (sel && sel.rangeCount > 0) {
      range = sel.getRangeAt(0).cloneRange();
    } else if ((document as any).__melage_lastRange) {
      // fallback to saved range if selection isn't available on window.getSelection()
      try {
        const saved = (document as any).__melage_lastRange;
        range = saved && typeof saved.cloneRange === 'function' ? saved.cloneRange() : saved;
      } catch (e) {
        range = (document as any).__melage_lastRange || null;
      }
    }

    let html = '';
    if (type === 'ordered-paren') {
      if (!range || (range && range.collapsed)) {
        const num = orderedCounterRef.current || 1;
        const liAttrs = ['class="mb-1 ordered-paren"', `data-melage-order="${num}"`, `value="${num}"`];
        html = `<ol style="list-style-type:none; margin:0; padding-left:0.5rem">${buildPlaceholderLi(`${num}) ${placeholderTextSpan}`, liAttrs)}</ol>`;
        orderedCounterRef.current = (orderedCounterRef.current || 1) + 1;
      } else {
        const liAttrs = ['class="mb-1 ordered-paren"'];
        html = `<ol style="list-style-type:none; margin:0; padding-left:0.5rem">${buildPlaceholderLi(placeholderTextSpan, liAttrs)}</ol>`;
      }
    } else if (type === 'ordered') {
      let startAttr = '';
      const liAttrs = ['class="mb-1 ordered-dot"'];
      if (!range || (range && range.collapsed)) {
        const num = orderedCounterRef.current || 1;
        startAttr = ` start="${num}"`;
        liAttrs.push(`data-melage-order="${num}"`);
        liAttrs.push(`value="${num}"`);
        orderedCounterRef.current = (orderedCounterRef.current || 1) + 1;
      }
      html = `<ol style="list-style-type:decimal;margin:0;padding-left:0.5rem"${startAttr}>${buildPlaceholderLi(placeholderTextSpan, liAttrs)}</ol>`;
    } else if (type === 'checkbox') {
      const checkboxContent = '<input type="checkbox" disabled style="margin-left:-0.5rem;margin-right:0.25rem" /> <span data-melage-placeholder-text="true">繝ｪ繧ｹ繝磯・岼</span>';
      html = `<ul class="list-checkbox" style="list-style-type: none; margin:0; padding-left:0.5rem">${buildPlaceholderLi(checkboxContent, ['class="checkbox-item"'])}</ul>`;
    } else if (type === 'unordered-asterisk') {
      html = `<ul class="list-asterisk" style="list-style-type: circle; margin:0; padding-left:0.5rem">${buildPlaceholderLi(placeholderTextSpan, ['class="asterisk-item"', 'style="list-style-type:circle"'])}</ul>`;
    } else if (type === 'unordered-plus') {
      html = `<ul class="list-plus" style="list-style-type: square; margin:0; padding-left:0.5rem">${buildPlaceholderLi(placeholderTextSpan, ['class="plus-item"', 'style="list-style-type:square"'])}</ul>`;
    } else if (type === 'unordered-dash') {
      html = `<ul class="list-disc" style="list-style-type: disc; margin:0; padding-left:0.5rem">${buildPlaceholderLi(placeholderTextSpan)}</ul>`;
    } else {
      html = `<ul class="list-disc">${buildPlaceholderLi(placeholderTextSpan)}</ul>`;
    }

    if (!range) {
      // Try to restore saved selection (from melage-save-selection) and retry insertion in next tick.
      try {
        document.dispatchEvent(new CustomEvent('melage-restore-selection'));
      } catch (e) {}

      setTimeout(() => {
  try { console.log('[handleInsertList] retry after restore: checking selection'); } catch (e) {}
        try {
          const selRetry = window.getSelection();
          let rangeRetry: Range | null = null;
          if (selRetry && selRetry.rangeCount > 0) rangeRetry = selRetry.getRangeAt(0).cloneRange();

          if (!rangeRetry) {
            // still no range -> append at end
            // Try to honor a saved marker by inserting before it if present
            try {
              const markerId = (document as any).__melage_saved_markerId;
              const markerEl = markerId ? document.querySelector(`[data-melage-selection-marker="${markerId}"]`) : null;
              try {
                if (markerEl && markerEl.parentNode) {
                  const frag = (document.createRange()).createContextualFragment(html);
                  markerEl.parentNode.insertBefore(frag, markerEl);
                  try { markerEl.parentNode.removeChild(markerEl); } catch (e) {}
                  try { delete (document as any).__melage_saved_markerId; } catch (e) {}
                } else {
                  // fallback: if a saved range exists, insert at that range
                  const saved: any = (document as any).__melage_lastRange;
                  if (saved && typeof saved.cloneRange === 'function') {
                    const sr = saved.cloneRange();
                    sr.collapse(false);
                    const frag2 = (document.createRange()).createContextualFragment(html);
                    sr.insertNode(frag2);
                  } else {
                    container.insertAdjacentHTML('beforeend', html);
                  }
                }
              } catch (err) {
                try { container.insertAdjacentHTML('beforeend', html); } catch (e) {}
              }
            } catch (err) {
              try { container.insertAdjacentHTML('beforeend', html); } catch (e) {}
            }
            try { console.warn('[handleInsertList] appended at end (no range)'); } catch (e) {}
            try {
              const wrapper = container.querySelector && container.querySelector('.slide-content') as HTMLElement | null;
              const cleanupTarget = (wrapper ?? container) as HTMLElement | null;
              if (cleanupTarget) {
                removeEmptyBlocksAdjacentToLists(cleanupTarget);
              }
              const htmlContent = wrapper ? wrapper.innerHTML : container.innerHTML;
              setEditingSlideHTML(htmlContent);
              const converted = htmlToMarkdown(htmlContent);
              const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
              const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
              setMarkdown(newMarkdown);
              const parsed = parseMarkdown(newMarkdown);
              setSlides(parsed);
              try { console.log('[handleInsertList] sync after append done'); } catch (e) {}
            } catch (err) {}
            requestPlaceholderFocus();
            return;
          }

          try {
            rangeRetry.deleteContents();
            const frag = rangeRetry.createContextualFragment(html);
            // If a saved marker exists, insert before the marker (precise caret spot)
            const markerId = (document as any).__melage_saved_markerId;
            const markerEl = markerId ? document.querySelector(`[data-melage-selection-marker="${markerId}"]`) : null;
            if (markerEl && markerEl.parentNode) {
              try {
                markerEl.parentNode.insertBefore(frag, markerEl);
                // last inserted node will be the previous sibling of markerEl
                const lastInsertedNode = markerEl.previousSibling;
                selRetry.removeAllRanges();
                const nr = document.createRange();
                if (lastInsertedNode) {
                  try { nr.setStartAfter(lastInsertedNode); } catch (e) { nr.setStart(container, container.childNodes.length); }
                } else {
                  try { nr.setStartBefore(markerEl); } catch (e) { nr.setStart(container, container.childNodes.length); }
                }
                nr.collapse(true);
                selRetry.addRange(nr);
                // remove marker now that we've used it
                try { if (markerEl.parentNode) markerEl.parentNode.removeChild(markerEl); } catch (e) {}
                try { delete (document as any).__melage_saved_markerId; } catch (e) {}
              } catch (e) {
                // fallback to inserting via saved range if available
                try {
                  const saved: any = (document as any).__melage_lastRange;
                  if (saved && typeof saved.cloneRange === 'function') {
                    const sr = saved.cloneRange();
                    sr.collapse(false);
                    sr.insertNode(frag);
                    // move caret after inserted fragment
                    const lastNode = sr.endContainer && sr.endContainer.nodeType === 1 ? sr.endContainer.childNodes[sr.endOffset - 1] : null;
                    try {
                      selRetry.removeAllRanges();
                      const nr2 = document.createRange();
                      if (lastNode) {
                        try { nr2.setStartAfter(lastNode); } catch (e) { nr2.setStart(container, container.childNodes.length); }
                      } else {
                        nr2.setStart(container, container.childNodes.length);
                      }
                      nr2.collapse(true);
                      selRetry.addRange(nr2);
                    } catch (e) {}
                  } else {
                    rangeRetry.insertNode(frag);
                  }
                } catch (err) {
                  rangeRetry.insertNode(frag);
                }
              }
            } else {
              // no marker available: default to inserting at range
              rangeRetry.insertNode(frag);
            }
            // ensure focus
            container.focus();

            try {
              const wrapper = container.querySelector && container.querySelector('.slide-content') as HTMLElement | null;
              const cleanupTarget = (wrapper ?? container) as HTMLElement | null;
              if (cleanupTarget) {
                removeEmptyBlocksAdjacentToLists(cleanupTarget);
              }
              const htmlContent = wrapper ? wrapper.innerHTML : container.innerHTML;
              setEditingSlideHTML(htmlContent);
              const converted = htmlToMarkdown(htmlContent);
              const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
              const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
              setMarkdown(newMarkdown);
              const parsed = parseMarkdown(newMarkdown);
              setSlides(parsed);
              try { console.log('[handleInsertList] inserted via restored range'); } catch (e) {}
            } catch (err) {}
            requestPlaceholderFocus();
          } catch (err) {
            // fallback append
            container.insertAdjacentHTML('beforeend', html);
            try { console.warn('[handleInsertList] fallback appended after error'); } catch (e) {}
              try {
                // If the editable container includes a nested `.slide-content` wrapper
                // use that region for conversion. Try to find the element we just
                // appended and move it into the wrapper if it landed outside.
                const wrapper = container.querySelector && container.querySelector('.slide-content') as HTMLElement | null;
                try {
                  const lastChild = container.lastChild as Node | null;
                  if (lastChild && wrapper && !wrapper.contains(lastChild)) {
                    try { wrapper.appendChild(lastChild); } catch (e) { /* ignore */ }
                  }
                } catch (e) {}

                const cleanupTarget = (wrapper ?? container) as HTMLElement | null;
                if (cleanupTarget) {
                  removeEmptyBlocksAdjacentToLists(cleanupTarget);
                }
                const htmlContent = wrapper ? wrapper.innerHTML : container.innerHTML;
                console.log('[handleInsertList] currentSlideIndex=', currentSlideIndex);
                console.log('[handleInsertList] htmlContent after insert=', htmlContent.substring(0, 400));
                setEditingSlideHTML(htmlContent);
                const converted = htmlToMarkdown(htmlContent);
                const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
                const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
                console.log('[handleInsertList] newMarkdown fragment=', newMarkdown.split('\n').slice(0,10).join('\n'));
                setMarkdown(newMarkdown);
                const parsed = parseMarkdown(newMarkdown);
                setSlides(parsed);
              } catch (err) { console.warn('[handleInsertList] error syncing after insert', err); }
          }
        } catch (e) {
          try { container.insertAdjacentHTML('beforeend', html); } catch (err) {}
        }
      }, 0);

      return;
    }

    try {
      range.deleteContents();
      const frag = range.createContextualFragment(html);
      const lastInserted = frag.lastChild;
      // Prefer inserting at saved marker position if available
      const markerIdNow = (document as any).__melage_saved_markerId;
      const markerElNow = markerIdNow ? document.querySelector(`[data-melage-selection-marker="${markerIdNow}"]`) : null;
      if (markerElNow && markerElNow.parentNode) {
        try {
          markerElNow.parentNode.insertBefore(frag, markerElNow);
          // caret after inserted node -> previousSibling of marker
          const lastNode = markerElNow.previousSibling;
          sel.removeAllRanges();
          const newRange = document.createRange();
          if (lastNode) {
            try { newRange.setStartAfter(lastNode); } catch (e) { newRange.setStart(container, container.childNodes.length); }
          } else {
            try { newRange.setStartBefore(markerElNow); } catch (e) { newRange.setStart(container, container.childNodes.length); }
          }
          newRange.collapse(true);
          sel.addRange(newRange);
          // remove marker after using it
          try { if (markerElNow.parentNode) markerElNow.parentNode.removeChild(markerElNow); } catch (e) {}
          try { delete (document as any).__melage_saved_markerId; } catch (e) {}
        } catch (e) {
          // fallback: try saved range insertion
          try {
            const saved: any = (document as any).__melage_lastRange;
            if (saved && typeof saved.cloneRange === 'function') {
              const sr = saved.cloneRange();
              sr.collapse(false);
              sr.insertNode(frag);
              // attempt to position caret after inserted fragment
              try {
                const nr = document.createRange();
                // best-effort: place at end of container
                nr.setStart(container, container.childNodes.length);
                nr.collapse(true);
                sel.removeAllRanges();
                sel.addRange(nr);
              } catch (er) {}
            } else {
              range.insertNode(frag);
            }
          } catch (err) {
            range.insertNode(frag);
          }
        }
      } else {
        // marker not present: try saved range first, then fallback to range.insertNode
        try {
          const saved: any = (document as any).__melage_lastRange;
          if (saved && typeof saved.cloneRange === 'function') {
            const sr = saved.cloneRange();
            sr.collapse(false);
            sr.insertNode(frag);
            try {
              const nr = document.createRange();
              nr.setStart(container, container.childNodes.length);
              nr.collapse(true);
              sel.removeAllRanges();
              sel.addRange(nr);
            } catch (er) {}
          } else {
            range.insertNode(frag);
            // move caret after the inserted fragment's last node
            sel.removeAllRanges();
            const newRange = document.createRange();
            if (lastInserted) {
              try { newRange.setStartAfter(lastInserted); } catch (e) { newRange.setStart(container, container.childNodes.length); }
            } else {
              newRange.setStart(container, container.childNodes.length);
            }
            newRange.collapse(true);
            sel.addRange(newRange);
          }
        } catch (err) {
          range.insertNode(frag);
        }
      }
      container.focus();
  try { console.log('[handleInsertList] inserted via current range'); } catch (e) {}
      // sync slide HTML -> markdown immediately so external clicks don't lose the change
            try {
              // Prefer `.slide-content` and ensure the inserted node is inside it.
              const wrapper = container.querySelector && container.querySelector('.slide-content') as HTMLElement | null;
              try {
                if (lastInserted && wrapper && !wrapper.contains(lastInserted)) {
                  try { wrapper.appendChild(lastInserted); } catch (e) { /* ignore */ }
                  try {
                    const s2 = window.getSelection();
                    s2.removeAllRanges();
                    const nr2 = document.createRange();
                    nr2.setStartAfter(lastInserted);
                    nr2.collapse(true);
                    s2.addRange(nr2);
                  } catch (e) {}
                }
              } catch (e) {}

              const cleanupTarget = (wrapper ?? container) as HTMLElement | null;
              if (cleanupTarget) {
                removeEmptyBlocksAdjacentToLists(cleanupTarget);
              }
              const htmlContent = wrapper ? wrapper.innerHTML : container.innerHTML;
              console.log('[handleInsertList] currentSlideIndex=', currentSlideIndex);
              console.log('[handleInsertList] htmlContent after restored insert=', htmlContent.substring(0, 400));
              setEditingSlideHTML(htmlContent);
              const converted = htmlToMarkdown(htmlContent);
              const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
              const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
              console.log('[handleInsertList] newMarkdown fragment=', newMarkdown.split('\n').slice(0,10).join('\n'));
              setMarkdown(newMarkdown);
              const parsed = parseMarkdown(newMarkdown);
              setSlides(parsed);
            } catch (err) { console.warn('[handleInsertList] error syncing after restored insert', err); }
            requestPlaceholderFocus();
    } catch (e) {
      container.insertAdjacentHTML('beforeend', html);
      // best-effort sync after fallback insertion
      try {
        removeEmptyBlocksAdjacentToLists(container as HTMLElement);
        const htmlContent = container.innerHTML;
        setEditingSlideHTML(htmlContent);
        const converted = htmlToMarkdown(htmlContent);
        const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
        const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
        setMarkdown(newMarkdown);
        const parsed = parseMarkdown(newMarkdown);
        setSlides(parsed);
      } catch (err) {}
      requestPlaceholderFocus();
    }
  }, [
    activeTab,
    markdown,
    setMarkdown,
    handleInsert,
    slides,
    currentSlideIndex,
    setEditingSlideHTML,
    setSlides,
    htmlToMarkdown,
    parseMarkdown,
    focusPlaceholderById
  ]);

  // Insert local image into the contentEditable slide at the current caret position.
  const handleInsertImage = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    input.onchange = async () => {
      const file = (input.files && input.files[0]) || null;
      if (!file) return;
      const reader = new FileReader();
    reader.onload = async () => {
        const dataUrl = reader.result as string;
        // If markdown tab is active, insert markdown image syntax into textarea instead
        if (activeTab === 'markdown' && textareaRef.current) {
          const mdImage = `![${file.name}](${dataUrl})\n`;
          // use handleInsert so cursor/selection is respected
          handleInsert(mdImage);
          return;
        }
  const el = slideEditableRef.current;
  if (!el) return;
  // Attempt to restore the saved selection (marker/range/textarea) before focusing
  // and performing the insert. Toolbar actions save the selection on mousedown,
  // but the file picker round-trip can clear the live window.getSelection(), so
  // restore now to ensure insertion happens at the original caret.
  try { document.dispatchEvent(new CustomEvent('melage-restore-selection')); } catch (e) {}
  // give the browser a tick to apply the restored range
  await new Promise(res => setTimeout(res, 0));
  el.focus();
  const sel = window.getSelection();
  let range: Range | null = null;
        if (sel && sel.rangeCount > 0) {
          range = sel.getRangeAt(0);
        }
        if (!range) {
          // append at end
          el.insertAdjacentHTML('beforeend', `<img src="${dataUrl}" alt="${file.name}" style="width:40%; max-width:40%; height:auto; max-height:40vh;" />`);
        } else {
          try {
            range.deleteContents();
            const frag = range.createContextualFragment(`<img src="${dataUrl}" alt="${file.name}" style="width:40%; max-width:40%; height:auto; max-height:40vh;" />`);
            const lastInserted = frag.lastChild;
            range.insertNode(frag);
            // move caret after the inserted node (use lastInserted reference)
            sel.removeAllRanges();
            const newRange = document.createRange();
            if (lastInserted) {
              try { newRange.setStartAfter(lastInserted); } catch (e) { newRange.setStart(el, el.childNodes.length); }
            } else {
              newRange.setStart(el, el.childNodes.length);
            }
            newRange.collapse(true);
            sel.addRange(newRange);
          } catch (err) {
            // fallback: append
            el.insertAdjacentHTML('beforeend', `<img src="${dataUrl}" alt="${file.name}" style="width:40%; max-width:40%; height:auto; max-height:40vh;" />`);
          }
        }

        // update editing state and sync to markdown immediately
        const html = el.innerHTML;
        setEditingSlideHTML(html);
        try {
          const converted = htmlToMarkdown(html);
          const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
            if (idx === currentSlideIndex) return converted;
            return s.content || '';
          });
          const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('image insert sync failed', err);
        }
      };
      reader.readAsDataURL(file);
    };
    document.body.appendChild(input);
    input.click();
    // cleanup input after selection (onchange will handle)
    setTimeout(() => { try { input.remove(); } catch (e) {} }, 1000);
  }, [slideEditableRef, htmlToMarkdown, slides, currentSlideIndex, setMarkdown, setSlides, activeTab, handleInsert]);

  // 繧ｻ繝槭Φ繝・ぅ繧ｯ繧ｹ陦後ｒ繧ｹ繝ｩ繧､繝我ｸ翫↓繝峨Ο繝・・縺励※髢句ｧ玖｡・邨ゆｺ・｡後ｒ險ｭ螳壹☆繧・  const handleSemanticRowDropOnSlide = useCallback((e: React.DragEvent) => {
    try { e.preventDefault(); } catch {}
    const raw = e.dataTransfer.getData('application/x-melage-semantic-row') || e.dataTransfer.getData('text/plain');
    if (!raw) return;
    let info: any = null;
    try { info = JSON.parse(raw); } catch { /* text/plain fallback may be just an index */ info = { globalIndex: parseInt(raw) }; }
    if (!info || typeof info.globalIndex !== 'number' || isNaN(info.globalIndex)) return;

    const wrapper = slideEditableRef.current as HTMLElement | null;
    if (!wrapper) return;
    
    // .slide-content 蜀・・繝悶Ο繝・け縺ｮ縺ｿ繧貞ｯｾ雎｡縺ｫ縺吶ｋ
    const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
    const searchRoot = slideContent || wrapper;
    
    // 謾ｹ陦後ヶ繝ｭ繝・け縺ｨ縺励※謇ｱ縺・ｦ∫ｴ繧貞ｺ・￡繧・    const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
    
    // try {
    //   console.debug('[semantic-drop] slideScale=', slideScale, 'blocks.length=', blocks.length, 'clientY=', e.clientY);
    //   blocks.forEach((b, i) => {
    //     const r = b.getBoundingClientRect();
    //     console.debug(`  block[${i}]: tag=${b.tagName} top=${r.top} bottom=${r.bottom} text="${b.textContent?.substring(0, 20)}"`);
    //   });
    // } catch {}
    
    if (blocks.length === 0) {
      // 繝悶Ο繝・け縺檎┌縺代ｌ縺ｰ蜈磯ｭ陦後→縺励※謇ｱ縺・      const slideStartGlobalEmpty = calculateSlideStartLine(currentSlideIndex, markdown);
      const globalLineEmpty = slideStartGlobalEmpty + 1;
      const rowsEmpty = Array.isArray(semanticData[currentSlideIndex]) ? [...semanticData[currentSlideIndex]] : [];
      const rEmpty = rowsEmpty.find(r => r.globalIndex === info.globalIndex);
      if (!rEmpty) return;
      rEmpty.lineRanges = [{ start: globalLineEmpty, end: globalLineEmpty }];
      rEmpty.slideIndex = currentSlideIndex;
      setSemanticData(prev => ({ ...prev, [currentSlideIndex]: rowsEmpty }));
      // try { console.debug('[semantic-drop] empty slide assigned globalLine=', globalLineEmpty); } catch {}
      return;
    }

    // slide-content荳翫〒隍・焚陦碁∈謚槭＆繧後※縺・ｋ縺九メ繧ｧ繝・け・井ｿ晏ｭ倥＆繧後◆驕ｸ謚樒ｯ・峇繧貞━蜈茨ｼ・    let startBlockIdx = -1;
    let endBlockIdx = -1;
    
    // 縺ｾ縺壻ｿ晏ｭ倥＆繧後◆驕ｸ謚樒ｯ・峇繧堤｢ｺ隱・    if (savedSelectionRangeRef.current) {
      startBlockIdx = savedSelectionRangeRef.current.startBlockIdx;
      endBlockIdx = savedSelectionRangeRef.current.endBlockIdx;
      // try {
      //   console.debug('[semantic-drop] Using saved selection: startBlockIdx=', startBlockIdx, 'endBlockIdx=', endBlockIdx);
      // } catch {}
    } else {
      // 菫晏ｭ倥＆繧後◆驕ｸ謚樒ｯ・峇縺後↑縺・ｴ蜷医・迴ｾ蝨ｨ縺ｮ驕ｸ謚樒ｯ・峇繧堤｢ｺ隱・      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const startNode = range.startContainer;
        const endNode = range.endContainer;
        
        // 髢句ｧ九・邨ゆｺ・ヮ繝ｼ繝峨′蜷ｫ縺ｾ繧後ｋ繝悶Ο繝・け隕∫ｴ繧呈爾縺・        const findBlockIndex = (node: Node): number => {
          let current: Node | null = node;
          while (current && current !== searchRoot) {
            if (current instanceof HTMLElement) {
              const idx = blocks.indexOf(current);
              if (idx !== -1) return idx;
            }
            current = current.parentNode;
          }
          return -1;
        };
        
        startBlockIdx = findBlockIndex(startNode);
        endBlockIdx = findBlockIndex(endNode);
        
        if (startBlockIdx !== -1 && endBlockIdx !== -1) {
          // 遽・峇縺碁・・蝣ｴ蜷医・蜈･繧梧崛縺・          if (startBlockIdx > endBlockIdx) {
            [startBlockIdx, endBlockIdx] = [endBlockIdx, startBlockIdx];
          }
          // try {
          //   console.debug('[semantic-drop] Current selection detected: startBlockIdx=', startBlockIdx, 'endBlockIdx=', endBlockIdx);
          // } catch {}
        } else {
          // 驕ｸ謚樒ｯ・峇縺瑚ｦ九▽縺九ｉ縺ｪ縺・ｴ蜷医・繝峨Ο繝・・菴咲ｽｮ縺ｮ縺ｿ菴ｿ逕ｨ
          startBlockIdx = -1;
          endBlockIdx = -1;
        }
      }
    }
    
    // 驕ｸ謚樒ｯ・峇縺後↑縺・ｴ蜷医・繝峨Ο繝・・菴咲ｽｮ縺ｮ1陦後・縺ｿ
    if (startBlockIdx === -1 || endBlockIdx === -1) {
      const y = e.clientY;
      let targetIdx = blocks.findIndex(b => {
        const r = b.getBoundingClientRect();
        return y >= r.top && y <= r.bottom;
      });
      if (targetIdx === -1) {
        let best = 0; let bestDist = Infinity;
        blocks.forEach((b,i) => { const r = b.getBoundingClientRect(); const mid = (r.top + r.bottom)/2; const d = Math.abs(y - mid); if (d < bestDist) { bestDist = d; best = i; } });
        targetIdx = best;
      }
      startBlockIdx = targetIdx;
      endBlockIdx = targetIdx;
    }
    
    // try {
    //   console.debug('[semantic-drop] final range: startBlockIdx=', startBlockIdx, 'endBlockIdx=', endBlockIdx);
    // } catch {}
    
    const slideStartGlobal = calculateSlideStartLine(currentSlideIndex, markdown);
    const globalStartLine = slideStartGlobal + startBlockIdx + 1;
    const globalEndLine = slideStartGlobal + endBlockIdx + 1;
    
    try {
      console.log('[semantic-drop] slideStartGlobal=', slideStartGlobal, 'startBlockIdx=', startBlockIdx, 'endBlockIdx=', endBlockIdx, '=> globalStartLine=', globalStartLine, 'globalEndLine=', globalEndLine);
    } catch {}
    // 繧ｰ繝ｭ繝ｼ繝舌Ν繧､繝ｳ繝・ャ繧ｯ繧ｹ縺九ｉ蜈・ョ繝ｼ繧ｿ陦後ｒ迚ｹ螳夲ｼ亥・繧ｹ繝ｩ繧､繝芽ｵｰ譟ｻ・・    let foundSlideIdx: number | null = null;
    let foundLocalIdx: number | null = null;
    for (const [sIdxStr, rows] of Object.entries(semanticData as any)) {
      const sIdx = parseInt(sIdxStr);
      if (!Array.isArray(rows)) continue;
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].globalIndex === info.globalIndex || rows[i].globalIndex == null) {
          // globalIndex 縺梧悴險ｭ螳壹・蝣ｴ蜷医・謗ｨ螳・ 蜈ｨ菴灘・讒狗ｯ牙ｾ後↓莉倅ｸ弱＆繧後ｋ縺溘ａ local fallback
          if (rows[i].globalIndex === info.globalIndex) {
            foundSlideIdx = sIdx; foundLocalIdx = i; break;
          }
        }
      }
      if (foundSlideIdx !== null) break;
    }
    // fallback: originalSlideIndex 縺後≠繧後・菴ｿ逕ｨ
    if (foundSlideIdx === null && typeof info.originalSlideIndex === 'number') {
      const rows = semanticData[info.originalSlideIndex] || [];
      foundSlideIdx = info.originalSlideIndex;
      if (rows[info.localIndex]) foundLocalIdx = info.localIndex;
    }
    if (foundSlideIdx === null || foundLocalIdx === null) return;

    const targetRows = Array.isArray(semanticData[foundSlideIdx]) ? [...semanticData[foundSlideIdx]] : [];
    const row = targetRows[foundLocalIdx];
    if (!row) return;

    // 陦檎分蜿ｷ遽・峇繧値ineRanges驟榊・縺ｫ霑ｽ蜉・磯∈謚樒ｯ・峇蜈ｨ菴薙ｒ1縺､縺ｮ遽・峇縺ｨ縺励※霑ｽ蜉・・    row.lineRanges = Array.isArray(row.lineRanges)
      ? [...row.lineRanges, { start: globalStartLine, end: globalEndLine }]
      : [{ start: globalStartLine, end: globalEndLine }];
    // When a row is associated to slide content via drag-drop, mark visibility as explicit
    try { row.visibility = 'explicit'; } catch (e) {}
    row.slideIndex = currentSlideIndex;
    // 譁ｰ縺励＞繧ｹ繝ｩ繧､繝峨∈遘ｻ蜍輔☆繧句ｴ蜷・ 驟榊・縺九ｉ蜑企勁縺励※遘ｻ蜍・    if (foundSlideIdx !== currentSlideIndex) {
      const newSource = targetRows.filter((_, idx) => idx !== foundLocalIdx);
      const destRows = Array.isArray(semanticData[currentSlideIndex]) ? [...semanticData[currentSlideIndex]] : [];
      destRows.push(row);
      setSemanticData(prev => ({ ...prev, [foundSlideIdx]: newSource, [currentSlideIndex]: destRows }));
    } else {
      targetRows[foundLocalIdx] = row;
      setSemanticData(prev => ({ ...prev, [currentSlideIndex]: targetRows }));
    }

    // textContent 譖ｴ譁ｰ・医せ繝ｩ繧､繝牙・縺ｮ隧ｲ蠖楢｡梧歓蜃ｺ・・    try {
      const slideContent = slides[currentSlideIndex]?.content || '';
      const lines = slideContent.split('\n');
      const slideStartLine = calculateSlideStartLine(currentSlideIndex, markdown);
      const relStartIdx = globalStartLine - slideStartLine - 1;
      const relEndIdx = globalEndLine - slideStartLine - 1;
      if (relStartIdx >= 0 && relEndIdx < lines.length) {
        row.textContent = lines.slice(relStartIdx, relEndIdx + 1).join('\n');
        row.lastKnownPosition = globalStartLine;
      }
    } catch {}
    try { console.log('[semantic-drop] globalIndex=', info.globalIndex, '-> globalStartLine=', globalStartLine, 'globalEndLine=', globalEndLine, 'slideIndex=', currentSlideIndex); } catch {}
    if (selectedSemanticRow === info.globalIndex && typeof setSemanticHighlightedLines === 'function') {
      try {
        const highlightLines = [];
        for (let i = globalStartLine; i <= globalEndLine; i++) {
          highlightLines.push(i - 1);
        }
        setSemanticHighlightedLines(highlightLines);
      } catch {}
    }
    
    // 繝峨Ο繝・・螳御ｺ・ｾ後∽ｿ晏ｭ倥＆繧後◆驕ｸ謚樒ｯ・峇繧偵け繝ｪ繧｢・郁ｦ冶ｦ夊｡ｨ遉ｺ繧よｶ医☆・・    try {
      const wrapper = slideEditableRef.current as HTMLElement | null;
      if (wrapper) {
        const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
        const searchRoot = slideContent || wrapper;
        const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
        blocks.forEach(b => {
          if (b.hasAttribute('data-saved-selection')) {
            b.removeAttribute('data-saved-selection');
            if (b.getAttribute('data-semantic-highlight') === 'true') {
              b.style.setProperty('background-color', '#fef08a', 'important');
            } else {
              b.style.removeProperty('background-color');
            }
          }
        });
      }
    } catch (e) {}
    savedSelectionRangeRef.current = null;
    // try {
    //   console.debug('[semantic-drop] Cleared saved selection');
    // } catch {}
  }, [markdown, currentSlideIndex, semanticData, selectedSemanticRow, setSemanticHighlightedLines, slides]);

  const handleSemanticRowDragOverOnSlide = useCallback((e: React.DragEvent) => {
    try { e.preventDefault(); } catch {}
  }, []);

  // Global insertion hook for ShapePicker 竊・inserts a simple SVG shape at caret in the slide preview
  useEffect(() => {
    // Track last inserted shape position for consecutive inserts without caret/marker
    let lastInsertedShapeId: string | null = null;

    (window as any).__melage_insert_shape = (type: string) => {
      try { console.log('[__melage_insert_shape] type=', type, 'activeTab=', activeTab); } catch (e) {}
      const w = 160;
      const h = 100;
      let svg = '';
      if (type === 'rectangle') {
        svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" fill="#e5e7eb" stroke="#374151"/><text x="${w/2}" y="${h/2}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text"></text></svg>`;
      } else if (type === 'circle') {
        svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><circle cx="${w/2}" cy="${h/2}" r="${Math.min(w,h)/2 - 8}" fill="#e5e7eb" stroke="#374151"/><text x="${w/2}" y="${h/2}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text"></text></svg>`;
      } else if (type === 'triangle') {
        svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><polygon points="${w/2},12 ${w-12},${h-12} 12,${h-12}" fill="#e5e7eb" stroke="#374151"/><text x="${w/2}" y="${h/2 + 10}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text"></text></svg>`;
      } else if (type === 'line') {
        const stroke = '#374151';
        const sw = 3;
        svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><line x1="8" y1="${h-8}" x2="${w-8}" y2="8" stroke="${stroke}" stroke-width="${sw}"/><text x="${w/2}" y="${h/2}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text"></text></svg>`;
      } else {
        svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" fill="#e5e7eb" stroke="#374151"/><text x="${w/2}" y="${h/2}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text"></text></svg>`;
      }

      // Wrap svg in a shape container so DOM structure remains stable and we can relocate precisely.
      // Add inline styles for positioning and resizing capability.
      const shapeId = `shape_${Date.now().toString(36)}_${Math.floor(Math.random()*10000)}`;
  const shapeHtml = `<div class="shape" data-shape-id="${shapeId}" style="position:absolute;left:0;top:0;cursor:move;z-index:1;">${svg}</div>`;

      // Always insert into the slide preview (contentEditable) even if markdown tab is active.
      // This ensures consistent placement (using markers/ranges) and avoids the markdown竊辿TML
      // conversion from reordering shapes. The slide竊知arkdown sync will reflect the change
      // immediately in the markdown editor.
      // (Removed the activeTab==='markdown' early-return path that was causing position drift.)

      // Insert into the contentEditable slide preview
      const el = slideEditableRef.current;
      if (!el) return;
      
      // Ensure focus and try to use saved marker/range for precise insertion
      try { if (typeof el.focus === 'function') el.focus(); } catch (e) {}
      
      const sel = window.getSelection();
      let range: Range | null = null;
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0).cloneRange();
        // Use the range only if it's inside the slide editable; otherwise ignore
        if (el.contains(r.commonAncestorContainer)) {
          range = r;
        }
      }
      
      // Try to use saved marker for precise insertion at original caret
      const markerIdNow = (document as any).__melage_saved_markerId;
      const markerElNow = markerIdNow ? document.querySelector(`[data-melage-selection-marker="${markerIdNow}"]`) : null;
      try { console.log('[__melage_insert_shape] markerId=', markerIdNow, 'markerEl exists=', !!markerElNow, 'hasRange=', !!range); } catch (e) {}
      
      if (markerElNow && markerElNow.parentNode) {
        try {
          const frag = (document.createRange()).createContextualFragment(shapeHtml);
          markerElNow.parentNode.insertBefore(frag, markerElNow);
          // After insertion, ensure the shape is inside .slide-content
          try {
            const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
            const shapeEl = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
            if (wrapper && shapeEl && !wrapper.contains(shapeEl)) {
              // Shape was inserted outside wrapper, move it to just before the marker
              const markerInWrapper = wrapper.contains(markerElNow);
              if (markerInWrapper) {
                try { wrapper.insertBefore(shapeEl, markerElNow); } catch (e) {}
              } else {
                try { wrapper.appendChild(shapeEl); } catch (e) {}
              }
            }
          } catch (e) {}

          // Place caret after the inserted shape
          const shapeEl = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
          sel.removeAllRanges();
          const newRange = document.createRange();
          if (shapeEl) {
            try { newRange.setStartAfter(shapeEl); } catch (e) { newRange.setStart(el, el.childNodes.length); }
          } else {
            try { newRange.setStartBefore(markerElNow); } catch (e) { newRange.setStart(el, el.childNodes.length); }
          }
          newRange.collapse(true);
          sel.addRange(newRange);
          lastInsertedShapeId = shapeId;
          try { console.log('[__melage_insert_shape] inserted via marker'); } catch (e) {}
        } catch (e) {
          // fallback to range or append
          if (range) {
            try {
              range.deleteContents();
              const frag = range.createContextualFragment(shapeHtml);
              range.insertNode(frag);
              // ensure inserted shape resides inside .slide-content even if the range was outside
              try {
                const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
                const shapeEl = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
                if (wrapper && shapeEl && !wrapper.contains(shapeEl)) {
                  try { wrapper.appendChild(shapeEl); } catch (e) {}
                }
              } catch (e) {}
              try { console.log('[__melage_insert_shape] inserted via current range'); } catch (er) {}
            } catch (err) { el.insertAdjacentHTML('beforeend', shapeHtml); }
          } else {
            el.insertAdjacentHTML('beforeend', shapeHtml);
          }
        }
      } else if (range) {
        // no marker: try saved range
        try {
          const saved: any = (document as any).__melage_lastRange;
          if (saved && typeof saved.cloneRange === 'function') {
            const sr = saved.cloneRange();
            sr.collapse(false);
            const frag2 = (document.createRange()).createContextualFragment(shapeHtml);
            sr.insertNode(frag2);
            try { console.log('[__melage_insert_shape] inserted via saved range'); } catch (e) {}
            // ensure inserted shape resides inside .slide-content
            try {
              const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
              const shapeEl = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
              if (wrapper && shapeEl && !wrapper.contains(shapeEl)) {
                try { wrapper.appendChild(shapeEl); } catch (e) {}
              }
            } catch (e) {}
          } else {
            range.deleteContents();
            const frag = range.createContextualFragment(shapeHtml);
            const lastInserted = frag.lastChild;
            range.insertNode(frag);
            sel.removeAllRanges();
            const newRange = document.createRange();
            if (lastInserted) {
              try { newRange.setStartAfter(lastInserted); } catch (e) { newRange.setStart(el, el.childNodes.length); }
            } else {
              newRange.setStart(el, el.childNodes.length);
            }
            newRange.collapse(true);
            sel.addRange(newRange);
            lastInsertedShapeId = shapeId; // remember for consecutive inserts
            try { console.log('[__melage_insert_shape] inserted via range fallback'); } catch (e) {}
            // ensure inserted shape resides inside .slide-content
            try {
              const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
              const shapeEl = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
              if (wrapper && shapeEl && !wrapper.contains(shapeEl)) {
                try { wrapper.appendChild(shapeEl); } catch (e) {}
              }
            } catch (e) {}
          }
        } catch (err) {
          el.insertAdjacentHTML('beforeend', shapeHtml);
        }
      } else {
        // no marker and no range: insert after the last inserted shape, or at start if this is the first
        try {
          const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
          if (wrapper) {
            const frag = (document.createRange()).createContextualFragment(shapeHtml);
            // Try to insert after the last shape we inserted
            const lastShape = lastInsertedShapeId ? document.querySelector(`[data-shape-id="${lastInsertedShapeId}"]`) : null;
            if (lastShape && wrapper.contains(lastShape) && lastShape.nextSibling) {
              wrapper.insertBefore(frag, lastShape.nextSibling);
              try { console.log('[__melage_insert_shape] inserted after last shape id=', lastInsertedShapeId); } catch (e) {}
            } else if (lastShape && wrapper.contains(lastShape)) {
              wrapper.appendChild(frag);
              try { console.log('[__melage_insert_shape] appended after last shape id=', lastInsertedShapeId); } catch (e) {}
            } else {
              // first insert or last shape not found: append at end for more natural placement
              wrapper.appendChild(frag);
              try { console.log('[__melage_insert_shape] appended at slide-content end (first insert)'); } catch (e) {}
            }
            lastInsertedShapeId = shapeId;
          } else {
            el.insertAdjacentHTML('beforeend', shapeHtml);
            lastInsertedShapeId = shapeId;
            try { console.log('[__melage_insert_shape] appended at end (no wrapper)'); } catch (e) {}
          }
        } catch (err) {
          el.insertAdjacentHTML('beforeend', shapeHtml);
          lastInsertedShapeId = shapeId;
          try { console.log('[__melage_insert_shape] appended after error'); } catch (e) {}
        }
      }

      // Sync immediately for slide-preview insertion
      const html = el.innerHTML;
      setEditingSlideHTML(html);
      try {
        const converted = htmlToMarkdown(html);
        const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
          if (idx === currentSlideIndex) return converted;
          return s.content || '';
        });
        const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
        setMarkdown(newMarkdown);
        const parsed = parseMarkdown(newMarkdown);
        setSlides(parsed);
      } catch (err) {
        console.error('shape insert sync failed', err);
      }
      // auto-select the newly inserted shape to make it visible (brings z-index up and shows handles)
      try {
        const attemptReselect = (delays: number[]) => {
          delays.forEach(d => {
            setTimeout(() => {
              const inserted = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
              if (inserted) inserted.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            }, d);
          });
        };
        attemptReselect([0, 60, 120, 240]);
      } catch (e) {}
    };

    return () => { try { delete (window as any).__melage_insert_shape; } catch (e) {} };
  }, [slideEditableRef, htmlToMarkdown, slides, currentSlideIndex, setMarkdown, setSlides, activeTab, textareaRef, handleInsert]);

  // Shape resizing functionality: add resize handles to shapes and enable drag-to-resize
  useEffect(() => {
    const el = slideEditableRef.current;
    if (!el) return;

    let selectedShape: HTMLElement | null = null;
    let resizeHandles: HTMLElement[] = [];
    let isResizing = false;
    let isDragging = false;
    let resizeDirection = '';
  let dragStartX = 0;
    let dragStartY = 0;
    let shapeStartX = 0;
    let shapeStartY = 0;
    let startX = 0;
    let startY = 0;
    let startWidth = 0;
    let startHeight = 0;
    let startTranslateX = 0;
    let startTranslateY = 0;
  // line-specific drag state
  let isLineDragging = false;
  let lineDragTarget: '1' | '2' | '' = '';
  let lineDragStartX = 0;
  let lineDragStartY = 0;
  let startLineX1 = 0, startLineY1 = 0, startLineX2 = 0, startLineY2 = 0;

    const createResizeHandles = (shape: HTMLElement) => {
      // Remove any existing handles first
      removeResizeHandles();
      selectedShape = shape;

      // Check if this is a line shape
      const svg = shape.querySelector('svg');
      const ln = svg ? (svg.querySelector('line') as SVGLineElement | null) : null;
      const isLine = !!ln;

      // For line shapes, skip the 8-direction resize handles (only use endpoint handles)
      if (!isLine) {
        const positions = [
          { name: 'nw', cursor: 'nw-resize', top: '-4px', left: '-4px' },
          { name: 'n', cursor: 'n-resize', top: '-4px', left: '50%', transform: 'translateX(-50%)' },
          { name: 'ne', cursor: 'ne-resize', top: '-4px', right: '-4px' },
          { name: 'e', cursor: 'e-resize', top: '50%', right: '-4px', transform: 'translateY(-50%)' },
          { name: 'se', cursor: 'se-resize', bottom: '-4px', right: '-4px' },
          { name: 's', cursor: 's-resize', bottom: '-4px', left: '50%', transform: 'translateX(-50%)' },
          { name: 'sw', cursor: 'sw-resize', bottom: '-4px', left: '-4px' },
          { name: 'w', cursor: 'w-resize', top: '50%', left: '-4px', transform: 'translateY(-50%)' }
        ];

        positions.forEach(pos => {
          const handle = document.createElement('div');
          handle.className = 'resize-handle';
          handle.dataset.direction = pos.name;
          handle.style.position = 'absolute';
          handle.style.width = '8px';
          handle.style.height = '8px';
          handle.style.background = '#3b82f6';
          handle.style.border = '1px solid #fff';
          handle.style.borderRadius = '50%';
          handle.style.cursor = pos.cursor;
          handle.style.zIndex = '1000';
          if (pos.top) handle.style.top = pos.top;
          if (pos.bottom) handle.style.bottom = pos.bottom;
          if (pos.left) handle.style.left = pos.left;
          if (pos.right) handle.style.right = pos.right;
          if (pos.transform) handle.style.transform = pos.transform;

          handle.addEventListener('mousedown', startResize);
          shape.appendChild(handle);
          resizeHandles.push(handle);
        });
      }

      // If line shape, add endpoint handles for free orientation
      const addEndpointHandle = (x: number, y: number, endpoint: '1' | '2') => {
        const h = document.createElement('div');
        h.className = 'line-endpoint-handle';
        (h as any).dataset.endpoint = endpoint;
        h.style.position = 'absolute';
        h.style.width = '10px';
        h.style.height = '10px';
        h.style.background = '#10b981';
        h.style.border = '2px solid #fff';
        h.style.borderRadius = '50%';
        h.style.cursor = 'move';
        h.style.left = `${Math.max(0, x - 5)}px`;
        h.style.top = `${Math.max(0, y - 5)}px`;
        h.style.zIndex = '1001';
        h.addEventListener('mousedown', startLineEndpointDrag);
        shape.appendChild(h);
        resizeHandles.push(h);
      };
      if (ln) {
        const x1 = parseFloat(ln.getAttribute('x1') || '0');
        const y1 = parseFloat(ln.getAttribute('y1') || '0');
        const x2 = parseFloat(ln.getAttribute('x2') || '0');
        const y2 = parseFloat(ln.getAttribute('y2') || '0');
        addEndpointHandle(x1, y1, '1');
        addEndpointHandle(x2, y2, '2');
      }

      // Add visual feedback: border around selected shape (skip outline for line shapes to keep line visible)
      if (!isLine) {
        shape.style.outline = '2px solid #3b82f6';
        shape.style.outlineOffset = '2px';
      }
      // Bring shape above text while selected so handles remain clickable
      shape.style.zIndex = '100';
      
      // Enable dragging on the shape itself (but not on resize handles)
      shape.addEventListener('mousedown', startDrag);
    };

    const removeResizeHandles = () => {
      resizeHandles.forEach(h => {
        try {
          h.removeEventListener('mousedown', startResize);
          if (h.parentNode) h.parentNode.removeChild(h);
        } catch (e) {}
      });
      resizeHandles = [];
      if (selectedShape) {
        selectedShape.style.outline = '';
        selectedShape.style.outlineOffset = '';
        // Return shape to default layer when deselected (z-index:1 keeps it visible above text)
        selectedShape.style.zIndex = '1';
        selectedShape.removeEventListener('mousedown', startDrag);
        selectedShape = null;
      }

      // Remove endpoint dragging listeners if any
      document.removeEventListener('mousemove', handleLineEndpointDrag);
      document.removeEventListener('mouseup', stopLineEndpointDrag);
    };

    const updateLineEndpointHandles = (shape: HTMLElement) => {
      const svg = shape.querySelector('svg');
      const ln = svg ? (svg.querySelector('line') as SVGLineElement | null) : null;
      if (!ln) return;
      const x1 = parseFloat(ln.getAttribute('x1') || '0');
      const y1 = parseFloat(ln.getAttribute('y1') || '0');
      const x2 = parseFloat(ln.getAttribute('x2') || '0');
      const y2 = parseFloat(ln.getAttribute('y2') || '0');
      const handles = shape.querySelectorAll('.line-endpoint-handle') as NodeListOf<HTMLElement>;
      handles.forEach(h => {
        const ep = (h as any).dataset.endpoint;
        if (ep === '1') {
          h.style.left = `${Math.max(0, x1 - 5)}px`;
          h.style.top = `${Math.max(0, y1 - 5)}px`;
        } else if (ep === '2') {
          h.style.left = `${Math.max(0, x2 - 5)}px`;
          h.style.top = `${Math.max(0, y2 - 5)}px`;
        }
      });
    };

    const startLineEndpointDrag = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!selectedShape || !target.classList.contains('line-endpoint-handle')) return;
      e.preventDefault();
      e.stopPropagation();
      isLineDragging = true;
      lineDragTarget = ((target as any).dataset.endpoint as any) || '';
      lineDragStartX = e.clientX;
      lineDragStartY = e.clientY;
      const svg = selectedShape.querySelector('svg');
      const ln = svg ? (svg.querySelector('line') as SVGLineElement | null) : null;
      if (ln) {
        startLineX1 = parseFloat(ln.getAttribute('x1') || '0');
        startLineY1 = parseFloat(ln.getAttribute('y1') || '0');
        startLineX2 = parseFloat(ln.getAttribute('x2') || '0');
        startLineY2 = parseFloat(ln.getAttribute('y2') || '0');
      }
      document.addEventListener('mousemove', handleLineEndpointDrag);
      document.addEventListener('mouseup', stopLineEndpointDrag);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'move';
    };

    const handleLineEndpointDrag = (e: MouseEvent) => {
      if (!isLineDragging || !selectedShape) return;
      e.preventDefault();
      const svg = selectedShape.querySelector('svg') as SVGSVGElement | null;
      const ln = svg ? (svg.querySelector('line') as SVGLineElement | null) : null;
      if (!svg || !ln || !lineDragTarget) return;
      
      // Get shape's bounding rectangle to convert screen coordinates to SVG coordinates
      const shapeRect = selectedShape.getBoundingClientRect();
      const svgX = e.clientX - shapeRect.left;
      const svgY = e.clientY - shapeRect.top;
      
      // Update the appropriate endpoint based on which handle is being dragged
      let x1 = startLineX1, y1 = startLineY1, x2 = startLineX2, y2 = startLineY2;
      if (lineDragTarget === '1') {
        x1 = Math.max(0, svgX);
        y1 = Math.max(0, svgY);
      } else if (lineDragTarget === '2') {
        x2 = Math.max(0, svgX);
        y2 = Math.max(0, svgY);
      }
      
      // Calculate required SVG size to contain both endpoints with padding
      const padding = 10;
      const newWidth = Math.max(160, Math.ceil(Math.max(x1, x2) + padding));
      const newHeight = Math.max(100, Math.ceil(Math.max(y1, y2) + padding));
      
      // Update SVG dimensions if needed
      svg.setAttribute('width', String(newWidth));
      svg.setAttribute('height', String(newHeight));
      svg.setAttribute('viewBox', `0 0 ${newWidth} ${newHeight}`);
      
      // Update line endpoints
      ln.setAttribute('x1', String(x1));
      ln.setAttribute('y1', String(y1));
      ln.setAttribute('x2', String(x2));
      ln.setAttribute('y2', String(y2));
      
      // center text at mid-point
      const textEl = svg.querySelector('.shape-text') as SVGTextElement | null;
      if (textEl) {
        textEl.setAttribute('x', String((x1 + x2) / 2));
        textEl.setAttribute('y', String((y1 + y2) / 2));
      }
      updateLineEndpointHandles(selectedShape);
    };

    const stopLineEndpointDrag = () => {
      if (!isLineDragging) return;
      isLineDragging = false;
      lineDragTarget = '';
      const reselectId = selectedShape?.getAttribute('data-shape-id') || '';
      document.removeEventListener('mousemove', handleLineEndpointDrag);
      document.removeEventListener('mouseup', stopLineEndpointDrag);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      // sync to markdown
      if (el) {
        try {
          const html = el.innerHTML;
          setEditingSlideHTML(html);
          const converted = htmlToMarkdown(html);
          const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
            if (idx === currentSlideIndex) return converted;
            return s.content || '';
          });
          const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('line endpoint drag sync failed', err);
        }
      }
      if (reselectId) {
        try {
          [0,60,120,240].forEach(d => setTimeout(() => {
            const again = document.querySelector(`[data-shape-id="${reselectId}"]`) as HTMLElement | null;
            if (again) {
              again.dispatchEvent(new MouseEvent('click', { bubbles: true }));
              // After reselection, ensure endpoint handles are positioned correctly
              setTimeout(() => {
                if (selectedShape) updateLineEndpointHandles(selectedShape);
              }, 10);
            }
          }, d));
        } catch {}
      }
    };

    const startDrag = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
  // Don't start drag if clicking on a resize handle or line endpoint handle
  if (target.classList.contains('resize-handle') || target.classList.contains('line-endpoint-handle')) return;
      
      e.preventDefault();
      e.stopPropagation();
      
      if (!selectedShape) return;
      
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      
      // Get current position (from transform or default to 0)
      const transform = selectedShape.style.transform || '';
      const translateMatch = transform.match(/translate\(([^,]+)px,\s*([^)]+)px\)/);
      shapeStartX = translateMatch ? parseFloat(translateMatch[1]) : 0;
      shapeStartY = translateMatch ? parseFloat(translateMatch[2]) : 0;
      
      document.addEventListener('mousemove', handleDrag);
      document.addEventListener('mouseup', stopDrag);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'move';
    };

    const handleDrag = (e: MouseEvent) => {
      if (!isDragging || !selectedShape) return;
      e.preventDefault();
      
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      
      const newX = shapeStartX + dx;
      const newY = shapeStartY + dy;
      
      selectedShape.style.transform = `translate(${newX}px, ${newY}px)`;
    };

    const stopDrag = () => {
      if (!isDragging) return;
      isDragging = false;
      const reselectId = selectedShape?.getAttribute('data-shape-id') || '';
      document.removeEventListener('mousemove', handleDrag);
      document.removeEventListener('mouseup', stopDrag);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      
      // Sync to markdown after drag (position is stored in inline transform style)
      if (el) {
        try {
          const html = el.innerHTML;
          setEditingSlideHTML(html);
          const converted = htmlToMarkdown(html);
          const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
            if (idx === currentSlideIndex) return converted;
            return s.content || '';
          });
          const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('drag sync failed', err);
        }
      }
      // Reselect the same shape so it remains visible above text after re-render
      if (reselectId) {
        try {
          [0,60,120,240].forEach(d => setTimeout(() => {
            const again = document.querySelector(`[data-shape-id="${reselectId}"]`) as HTMLElement | null;
            if (again) {
              again.dispatchEvent(new MouseEvent('click', { bubbles: true }));
              // After reselection, ensure endpoint handles are positioned correctly
              setTimeout(() => {
                if (selectedShape) updateLineEndpointHandles(selectedShape);
              }, 10);
            }
          }, d));
        } catch {}
      }
    };

    const startResize = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const handle = e.target as HTMLElement;
      resizeDirection = handle.dataset.direction || '';
      isResizing = true;
      startX = e.clientX;
      startY = e.clientY;

      if (selectedShape) {
        const svg = selectedShape.querySelector('svg');
        if (svg) {
          startWidth = parseInt(svg.getAttribute('width') || '160', 10);
          startHeight = parseInt(svg.getAttribute('height') || '100', 10);
          const ln = svg.querySelector('line') as SVGLineElement | null;
          if (ln) {
            startLineX1 = parseFloat(ln.getAttribute('x1') || '8');
            startLineY1 = parseFloat(ln.getAttribute('y1') || String(Math.max(0, startHeight - 8)));
            startLineX2 = parseFloat(ln.getAttribute('x2') || String(Math.max(0, startWidth - 8)));
            startLineY2 = parseFloat(ln.getAttribute('y2') || '8');
          }
        }
        
        // Get current transform values
        const transform = selectedShape.style.transform || '';
        const translateMatch = transform.match(/translate\(([^,]+)px,\s*([^)]+)px\)/);
        if (translateMatch) {
          startTranslateX = parseFloat(translateMatch[1]);
          startTranslateY = parseFloat(translateMatch[2]);
        } else {
          startTranslateX = 0;
          startTranslateY = 0;
        }
      }

      document.addEventListener('mousemove', handleResize);
      document.addEventListener('mouseup', stopResize);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = handle.style.cursor;
    };

    const handleResize = (e: MouseEvent) => {
      if (!isResizing || !selectedShape) return;
      e.preventDefault();

      const svg = selectedShape.querySelector('svg');
      if (!svg) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      let newWidth = startWidth;
      let newHeight = startHeight;
      let newTranslateX = startTranslateX;
      let newTranslateY = startTranslateY;

      // Calculate new dimensions and position based on resize direction
      if (resizeDirection.includes('e')) {
        newWidth = Math.max(20, startWidth + dx);
      }
      if (resizeDirection.includes('w')) {
        newWidth = Math.max(20, startWidth - dx);
        // When resizing from the left, move the shape to the right
        newTranslateX = startTranslateX + (startWidth - newWidth);
      }
      if (resizeDirection.includes('s')) {
        newHeight = Math.max(20, startHeight + dy);
      }
      if (resizeDirection.includes('n')) {
        newHeight = Math.max(20, startHeight - dy);
        // When resizing from the top, move the shape down
        newTranslateY = startTranslateY + (startHeight - newHeight);
      }

      // Update shape position
      selectedShape.style.transform = `translate(${newTranslateX}px, ${newTranslateY}px)`;

      // Update SVG dimensions
      svg.setAttribute('width', String(newWidth));
      svg.setAttribute('height', String(newHeight));
      svg.setAttribute('viewBox', `0 0 ${newWidth} ${newHeight}`);

      // Update shape geometry based on type
  const rect = svg.querySelector('rect');
  const circle = svg.querySelector('circle');
  const polygon = svg.querySelector('polygon');
  const line = svg.querySelector('line');
      const textEl = svg.querySelector('.shape-text');

      if (rect) {
        rect.setAttribute('width', String(newWidth));
        rect.setAttribute('height', String(newHeight));
        // Update text position for rectangle
        if (textEl) {
          textEl.setAttribute('x', String(newWidth / 2));
          textEl.setAttribute('y', String(newHeight / 2));
        }
      } else if (circle) {
        const cx = newWidth / 2;
        const cy = newHeight / 2;
        const r = Math.min(newWidth, newHeight) / 2 - 8;
        circle.setAttribute('cx', String(cx));
        circle.setAttribute('cy', String(cy));
        circle.setAttribute('r', String(Math.max(0, r)));
        // Update text position for circle
        if (textEl) {
          textEl.setAttribute('x', String(cx));
          textEl.setAttribute('y', String(cy));
        }
      } else if (polygon) {
        const points = `${newWidth/2},12 ${newWidth-12},${newHeight-12} 12,${newHeight-12}`;
        polygon.setAttribute('points', points);
        // Update text position for triangle (slightly lower than center)
        if (textEl) {
          textEl.setAttribute('x', String(newWidth / 2));
          textEl.setAttribute('y', String(newHeight / 2 + 10));
        }
      } else if (line) {
        // Scale endpoints proportionally to preserve orientation
        const scaleX = newWidth / Math.max(1, startWidth);
        const scaleY = newHeight / Math.max(1, startHeight);
        const nx1 = Math.min(Math.max(0, startLineX1 * scaleX), newWidth);
        const ny1 = Math.min(Math.max(0, startLineY1 * scaleY), newHeight);
        const nx2 = Math.min(Math.max(0, startLineX2 * scaleX), newWidth);
        const ny2 = Math.min(Math.max(0, startLineY2 * scaleY), newHeight);
        line.setAttribute('x1', String(nx1));
        line.setAttribute('y1', String(ny1));
        line.setAttribute('x2', String(nx2));
        line.setAttribute('y2', String(ny2));
        if (textEl) {
          textEl.setAttribute('x', String((nx1 + nx2) / 2));
          textEl.setAttribute('y', String((ny1 + ny2) / 2));
        }
        updateLineEndpointHandles(selectedShape);
      }
    };

    const stopResize = () => {
      if (!isResizing) return;
      isResizing = false;
      resizeDirection = '';
      const reselectId = selectedShape?.getAttribute('data-shape-id') || '';
      document.removeEventListener('mousemove', handleResize);
      document.removeEventListener('mouseup', stopResize);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';

      // Sync to markdown after resize
      if (el) {
        try {
          const html = el.innerHTML;
          setEditingSlideHTML(html);
          const converted = htmlToMarkdown(html);
          const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
            if (idx === currentSlideIndex) return converted;
            return s.content || '';
          });
          const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('resize sync failed', err);
        }
      }
      if (reselectId) {
        try {
          [0,60,120,240].forEach(d => setTimeout(() => {
            const again = document.querySelector(`[data-shape-id="${reselectId}"]`) as HTMLElement | null;
            if (again) {
              again.dispatchEvent(new MouseEvent('click', { bubbles: true }));
              // After reselection, ensure endpoint handles are positioned correctly
              setTimeout(() => {
                if (selectedShape) updateLineEndpointHandles(selectedShape);
              }, 10);
            }
          }, d));
        } catch {}
      }
    };

    const handleShapeClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const shape = target.closest('.shape') as HTMLElement | null;

      if (shape && !target.classList.contains('resize-handle') && !target.classList.contains('line-endpoint-handle')) {
        e.preventDefault();
        e.stopPropagation();
        createResizeHandles(shape);
      } else if (!shape && selectedShape) {
        // Clicked outside: remove handles
        removeResizeHandles();
      }
    };

    const handleShapeDblClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const shape = target.closest('.shape') as HTMLElement | null;
      
      if (shape) {
        e.preventDefault();
        e.stopPropagation();
        
        // Find the text element inside the SVG
        const textEl = shape.querySelector('.shape-text') as SVGTextElement | null;
        if (textEl) {
          // Make text editable by creating a foreignObject with contentEditable div
          const svg = shape.querySelector('svg');
          if (!svg) return;
          
          const svgWidth = parseFloat(svg.getAttribute('width') || '160');
          const svgHeight = parseFloat(svg.getAttribute('height') || '100');
          
          // Create a foreignObject to hold editable HTML content
          const foreignObj = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
          foreignObj.setAttribute('x', '0');
          foreignObj.setAttribute('y', '0');
          foreignObj.setAttribute('width', svgWidth.toString());
          foreignObj.setAttribute('height', svgHeight.toString());
          
          const editDiv = document.createElement('div');
          editDiv.contentEditable = 'true';
          editDiv.style.width = '100%';
          editDiv.style.height = '100%';
          editDiv.style.display = 'flex';
          editDiv.style.alignItems = 'center';
          editDiv.style.justifyContent = 'center';
          editDiv.style.textAlign = 'center';
          editDiv.style.fontSize = '16px';
          editDiv.style.fontFamily = 'sans-serif';
          editDiv.style.color = '#374151';
          editDiv.style.outline = 'none';
          editDiv.style.padding = '8px';
          editDiv.style.wordWrap = 'break-word';
          editDiv.textContent = textEl.textContent || '';
          
          foreignObj.appendChild(editDiv);
          
          // Hide the original text element and add foreignObject
          textEl.style.display = 'none';
          svg.appendChild(foreignObj);
          
          // Focus and select all text
          editDiv.focus();
          const selection = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(editDiv);
          selection?.removeAllRanges();
          selection?.addRange(range);
          
          // Handle blur to save text and remove foreignObject
          const handleBlur = () => {
            const newText = editDiv.textContent || '';
            textEl.textContent = newText;
            textEl.style.display = '';
            foreignObj.remove();
            
            // Sync to markdown
            try {
              const newHtml = el.innerHTML;
              const newMarkdown = htmlToMarkdown(newHtml);
              setMarkdown(newMarkdown);
              const parsed = parseMarkdown(newMarkdown);
              setSlides(parsed);
            } catch (err) {
              console.error('text edit sync failed', err);
            }
          };
          
          editDiv.addEventListener('blur', handleBlur);
          
          // Handle Enter key to finish editing
          const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              editDiv.blur();
            }
          };
          
          editDiv.addEventListener('keydown', handleKeyDown);
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedShape) {
        e.preventDefault();
        selectedShape.remove();
        removeResizeHandles();
        
        // Sync to markdown
        try {
          const newHtml = el.innerHTML;
          const newMarkdown = htmlToMarkdown(newHtml);
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('delete shape sync failed', err);
        }
      }
    };

    el.addEventListener('click', handleShapeClick);
    el.addEventListener('dblclick', handleShapeDblClick);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      el.removeEventListener('click', handleShapeClick);
      el.removeEventListener('dblclick', handleShapeDblClick);
      document.removeEventListener('keydown', handleKeyDown);
      removeResizeHandles();
      document.removeEventListener('mousemove', handleResize);
      document.removeEventListener('mouseup', stopResize);
      document.removeEventListener('mousemove', handleDrag);
      document.removeEventListener('mouseup', stopDrag);
    };
  }, [slideEditableRef, htmlToMarkdown, slides, currentSlideIndex, setMarkdown, setSlides]);

  // Save/restore selection so toolbar actions don't lose caret position when they open menus
  // Improved: insert a zero-width marker element inside the slide DOM at the caret position
  // and use that marker to deterministically restore the caret. This avoids relying on
  // Range objects surviving across focus/menu interactions which were causing insertions
  // to sometimes fall back to the slide start.
  useEffect(() => {
  let lastRange: Range | null = null;
  let lastMarkerId: string | null = null;
  let lastTextareaSel: { start: number; end: number } | null = null;
  // remember where the selection lived when saved: 'slide' | 'textarea' | null
  let lastSelectionTarget: 'slide' | 'textarea' | null = null;

    // lightweight on-screen debug/messages (visible even when console is hidden)
    let debugContainer: HTMLElement | null = null;
    const ensureDebugContainer = () => {
      if (debugContainer) return debugContainer;
      try {
        debugContainer = document.createElement('div');
        debugContainer.style.position = 'fixed';
        debugContainer.style.right = '12px';
        debugContainer.style.top = '12px';
        debugContainer.style.zIndex = '99999';
        debugContainer.style.display = 'flex';
        debugContainer.style.flexDirection = 'column';
        debugContainer.style.gap = '6px';
        document.body.appendChild(debugContainer);
      } catch (e) { debugContainer = null; }
      return debugContainer;
    };

    const showDebugMessage = (text: string, level: 'info'|'warn' = 'info') => {
      try {
        const c = ensureDebugContainer();
        if (!c) return;
        const el = document.createElement('div');
        el.textContent = text;
        el.style.background = level === 'warn' ? 'rgba(250, 224, 210, 0.95)' : 'rgba(220, 234, 255, 0.95)';
        el.style.color = '#111827';
        el.style.padding = '6px 10px';
        el.style.borderRadius = '6px';
        el.style.boxShadow = '0 2px 6px rgba(0,0,0,0.12)';
        el.style.fontSize = '12px';
        el.style.maxWidth = '320px';
        el.style.overflow = 'hidden';
        el.style.whiteSpace = 'nowrap';
        el.style.textOverflow = 'ellipsis';
        c.appendChild(el);
        setTimeout(() => {
          try { el.style.transition = 'opacity 300ms'; el.style.opacity = '0'; } catch (e) {}
          setTimeout(() => { try { if (el && el.parentNode) el.parentNode.removeChild(el); } catch (e) {} }, 320);
        }, 1600);
      } catch (e) {}
    };

    const removeMarkerById = (id: string | null) => {
      if (!id) return;
      try {
        const el = document.querySelector(`[data-melage-selection-marker="${id}"]`);
        if (el && el.parentNode) el.parentNode.removeChild(el);
      } catch (e) {}
    };

    const saveHandler = () => {
      try {
  try { console.log('[melage-save-selection] invoked'); } catch (e) {}
  try { showDebugMessage('[melage-save-selection] invoked', 'info'); } catch (e) {}
        // save DOM Range if present
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          lastRange = sel.getRangeAt(0).cloneRange();

          // If caret is inside our slide editable area, create a zero-width marker element
          try {
            const r = sel.getRangeAt(0).cloneRange();
            const common = r.commonAncestorContainer as Node | null;
            const insideSlide = !!(common && slideEditableRef.current && slideEditableRef.current.contains(common));
            try { console.log('[melage-save-selection] range present, insideSlide=', insideSlide); } catch (e) {}
            if (insideSlide) {
              // remove previous marker if any
              try { removeMarkerById(lastMarkerId); } catch (e) {}

              const markerId = `melage_marker_${Date.now()}_${Math.floor(Math.random()*100000)}`;
              const marker = document.createElement('span');
              marker.setAttribute('data-melage-selection-marker', markerId);
              // Make marker visually inert and zero-width
              marker.style.display = 'inline-block';
              marker.style.width = '0px';
              marker.style.height = '0px';
              marker.style.overflow = 'hidden';
              marker.style.lineHeight = '0';
              marker.setAttribute('aria-hidden', 'true');

              // Collapse the range to the caret position and insert marker
                try {
                r.collapse(false);
                r.insertNode(marker);
                lastMarkerId = markerId;
                lastSelectionTarget = 'slide';
                try { console.log('[melage-save-selection] marker inserted id=', markerId); } catch (e) {}
                try { showDebugMessage(`[melage-save-selection] marker inserted id=${markerId}`, 'info'); } catch (e) {}
              } catch (e) {
                // insert may fail in some contexts; ignore and keep lastRange as fallback
                try { console.warn('[melage-save-selection] marker insert failed', e); } catch (e) {}
              }
            }
          } catch (e) {
            // ignore marker attempt failures
            try { console.warn('[melage-save-selection] marker attempt error', e); } catch (e) {}
          }
        }
      } catch (e) { lastRange = null; }

      // save textarea selection only if the textarea currently has focus
      try {
        const ta = textareaRef.current;
        if (ta && document.activeElement === ta) {
          try {
            lastTextareaSel = { start: ta.selectionStart, end: ta.selectionEnd };
            lastSelectionTarget = 'textarea';
          } catch (e) { lastTextareaSel = null; }
        } else {
          // do not overwrite previously saved textarea selection if textarea was not the active target
        }
      } catch (e) { lastTextareaSel = null; }
    };

    const restoreSelection = () => {
      try {
    try { console.log('[melage-restore-selection] invoked'); } catch (e) {}
    try { showDebugMessage('[melage-restore-selection] invoked', 'info'); } catch (e) {}
        // Decide restore order based on where the selection was saved from.
        const savedTarget: 'slide' | 'textarea' | null = (document as any).__melage_selection_target || lastSelectionTarget || null;
        const sel = window.getSelection();
  try { console.log('[melage-restore-selection] savedTarget=', savedTarget, 'lastMarkerId=', lastMarkerId, 'hasLastRange=', !!lastRange); } catch (e) {}
  try { showDebugMessage('[melage-restore-selection] savedTarget=' + String(savedTarget), 'info'); } catch (e) {}
        // If the saved target was textarea, try textarea first
        if (savedTarget === 'textarea') {
          try {
            const savedTA: any = (document as any).__melage_textarea_selection || lastTextareaSel;
            const ta = textareaRef.current;
            if (ta && savedTA && typeof savedTA.start === 'number') {
              try {
                ta.focus();
                ta.setSelectionRange(savedTA.start, savedTA.end);
                return;
              } catch (e) {
                // continue to other fallbacks
              }
            }
          } catch (e) {}
        }

        // Then try to find and use the marker for slide restore
        const markerId = (document as any).__melage_saved_markerId || lastMarkerId;
        if (markerId) {
            try {
            const el = document.querySelector(`[data-melage-selection-marker="${markerId}"]`);
              if (el) {
              const r = document.createRange();
              try {
                // place caret after the marker
                r.setStartAfter(el);
              } catch (e) {
                // fallback: place at end of slide
                if (slideEditableRef.current) r.setStart(slideEditableRef.current, slideEditableRef.current.childNodes.length);
              }
              r.collapse(true);
              sel.removeAllRanges();
              sel.addRange(r);
              // ensure the editable slide has focus so further DOM operations insert at caret
              try { if (slideEditableRef.current && typeof slideEditableRef.current.focus === 'function') slideEditableRef.current.focus(); } catch (e) {}
              try { console.log('[melage-restore-selection] restored via marker id=', markerId); } catch (e) {}
              try { showDebugMessage('[melage-restore-selection] restored via marker id=' + markerId, 'info'); } catch (e) {}
              // NOTE: do NOT remove the marker here. Leave it in the DOM so
              // insertion code can locate the exact caret spot and insert
              // the fragment right before the marker. The marker will be
              // removed by the insertion path after successful insertion.
              return;
            }
          } catch (e) {
            try { console.warn('[melage-restore-selection] marker-based restore failed', e); } catch (e) {}
            // continue to fallback
          }
        }

        // Fallback: restore lastRange if available
        if (lastRange) {
          sel.removeAllRanges();
          sel.addRange(lastRange);
          try { if (slideEditableRef.current && typeof slideEditableRef.current.focus === 'function') slideEditableRef.current.focus(); } catch (e) {}
          try { console.log('[melage-restore-selection] restored via lastRange'); } catch (e) {}
          try { showDebugMessage('[melage-restore-selection] restored via lastRange', 'info'); } catch (e) {}
          return;
        }

        // Final fallback: if document.__melage_lastRange exists use it
        try {
          const saved: any = (document as any).__melage_lastRange;
          if (saved && typeof saved.cloneRange === 'function') {
            const r2 = saved.cloneRange();
            sel.removeAllRanges();
            sel.addRange(r2);
            try { if (slideEditableRef.current && typeof slideEditableRef.current.focus === 'function') slideEditableRef.current.focus(); } catch (e) {}
            try { console.log('[melage-restore-selection] restored via document.__melage_lastRange'); } catch (e) {}
          }
        } catch (e) {}
      } catch (e) {}
    };

    // Exposed handlers used by toolbar components
    const saveHandlerExposed = () => {
      saveHandler();
      try { (document as any).__melage_lastRange = lastRange; } catch (e) {}
      try { (document as any).__melage_saved_markerId = lastMarkerId; } catch (e) {}
      try { (document as any).__melage_textarea_selection = lastTextareaSel; } catch (e) {}
      try { (document as any).__melage_selection_target = lastSelectionTarget; } catch (e) {}
  try { console.log('[melage-save-selection] exposed saved', { lastSelectionTarget, lastMarkerId, hasLastRange: !!lastRange, lastTextareaSel }); } catch (e) {}
  try { showDebugMessage('[melage-save-selection] exposed saved target=' + String(lastSelectionTarget), 'info'); } catch (e) {}
    };

    const restoreSelectionExposed = () => {
      try {
        try { console.log('[melage-restore-selection] exposed called'); } catch (e) {}
        try { showDebugMessage('[melage-restore-selection] exposed called', 'info'); } catch (e) {}
        // attempt immediate restore via textarea / marker / range
        restoreSelection();
      } catch (e) { try { console.warn('[melage-restore-selection] exposed error', e); } catch (e) {} }
    };

    document.addEventListener('melage-save-selection', saveHandlerExposed as EventListener);
    document.addEventListener('melage-restore-selection', restoreSelectionExposed as EventListener);

    // Expose a synchronous restore function so toolbar/menu code can request
    // immediate restoration and receive a boolean indicating whether the
    // caret/selection is now inside the slide editable area.
    try {
      (window as any).__melage_do_restore = () => {
        try {
          restoreSelection();
        } catch (e) {
          try { console.warn('__melage_do_restore: restoreSelection threw', e); } catch (er) {}
        }
        try {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0 && slideEditableRef.current) {
            try {
              const r = sel.getRangeAt(0);
              const common = r.commonAncestorContainer as Node | null;
              const inside = !!(common && slideEditableRef.current && slideEditableRef.current.contains(common));
              try { showDebugMessage('__melage_do_restore -> ' + String(inside), inside ? 'info' : 'warn'); } catch (e) {}
              return inside;
            } catch (e) { try { showDebugMessage('__melage_do_restore -> false (error)', 'warn'); } catch (er) {} return false; }
          }
        } catch (e) {}
        try { showDebugMessage('__melage_do_restore -> false', 'warn'); } catch (e) {}
        return false;
      };
    } catch (e) {}

    return () => {
      try { removeMarkerById(lastMarkerId); } catch (e) {}
      try { delete (document as any).__melage_lastRange; } catch (e) {}
      try { delete (document as any).__melage_saved_markerId; } catch (e) {}
      try { delete (document as any).__melage_textarea_selection; } catch (e) {}
      try { delete (window as any).__melage_do_restore; } catch (e) {}
      document.removeEventListener('melage-save-selection', saveHandlerExposed as EventListener);
      document.removeEventListener('melage-restore-selection', restoreSelectionExposed as EventListener);
    };
  }, []);

  const handleFormat = useCallback((prefix, suffix) => {
    if (!textareaRef.current) return;
    
    const start = textareaRef.current.selectionStart;
    const end = textareaRef.current.selectionEnd;
    const selectedText = markdown.substring(start, end);
    const formattedText = prefix + selectedText + suffix;
    const newMarkdown = markdown.substring(0, start) + formattedText + markdown.substring(end);
    setMarkdown(newMarkdown);
    
    setTimeout(() => {
      textareaRef.current.setSelectionRange(start + prefix.length, start + prefix.length + selectedText.length);
      textareaRef.current.focus();
    }, 0);
  }, [markdown]);

  // saved-selection繧偵け繝ｪ繧｢縺吶ｋ髢｢謨ｰ
  const clearSavedSelection = useCallback(() => {
    savedSelectionRangeRef.current = null;
    try {
      const wrapper = slideEditableRef.current as HTMLElement | null;
      if (wrapper) {
        const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
        const searchRoot = slideContent || wrapper;
        const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
        blocks.forEach(b => {
          if (b.hasAttribute('data-saved-selection')) {
            b.removeAttribute('data-saved-selection');
            // restore semantic highlight if present, otherwise clear
            if (b.getAttribute('data-semantic-highlight') === 'true') {
              b.style.setProperty('background-color', '#fef08a', 'important');
            } else {
              b.style.removeProperty('background-color');
            }
          }
        });
      }
    } catch (e) {
      console.error('[clearSavedSelection] Error:', e);
    }
  }, []);

  // slide-content蜿ｳ繧ｯ繝ｪ繝・け繝上Φ繝峨Λ繝ｼ・郁､・焚陦碁∈謚槫ｯｾ蠢懶ｼ・  const handleSlideContentContextMenu = (event) => {
    event.preventDefault();
    event.stopPropagation();

    const wrapper = slideEditableRef.current as HTMLElement | null;
    if (!wrapper) return;

    const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
    const searchRoot = slideContent || wrapper;
    const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];

    let startBlockIdx = -1;
    let endBlockIdx = -1;
    let globalLineIndices: number[] = [];

    // 菫晏ｭ倥＆繧後◆驕ｸ謚樒ｯ・峇縺後≠繧後・縺昴ｌ繧剃ｽｿ逕ｨ
    if (savedSelectionRangeRef.current) {
      startBlockIdx = savedSelectionRangeRef.current.startBlockIdx;
      endBlockIdx = savedSelectionRangeRef.current.endBlockIdx;
    } else if (lastHoveredEl.current) {
      // 蜊倅ｸ陦鯉ｼ医・繝舌・荳ｭ縺ｮ隕∫ｴ・・      const blockIdx = blocks.indexOf(lastHoveredEl.current);
      if (blockIdx === -1) return;
      startBlockIdx = blockIdx;
      endBlockIdx = blockIdx;
    } else {
      return;
    }

    // 蜷・ヶ繝ｭ繝・け縺ｫ蟇ｾ蠢懊☆繧貴arkdown陦後ｒ蜿門ｾ・    const slideContentText = slides[currentSlideIndex]?.content || '';
    const lines = slideContentText.split('\n');
    const slideStartLine = calculateSlideStartLine(currentSlideIndex, markdown);

    for (let blockIdx = startBlockIdx; blockIdx <= endBlockIdx; blockIdx++) {
      const block = blocks[blockIdx];
      if (!block) continue;

      const elementText = (block.textContent || '').trim();
      if (!elementText || elementText.length === 0) continue;

      // 繝・く繧ｹ繝医↓蟇ｾ蠢懊☆繧貴arkdown陦後ｒ謗｢縺・      const pos = findTextPosition(lines, elementText);
      let targetLineInSlide = -1;
      if (pos !== -1) {
        targetLineInSlide = pos;
      } else {
        // 驛ｨ蛻・ｸ閾ｴ縺ｧ謗｢縺・        const snippet = elementText.substring(0, 20);
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].includes(snippet)) {
            targetLineInSlide = i;
            break;
          }
        }
      }

      if (targetLineInSlide !== -1) {
        // globalLineIdx縺ｯ1-based縺ｫ縺吶ｋ・・emantic rows縺ｮlineRanges縺ｯ1-based・・        const globalLineIdx = slideStartLine + targetLineInSlide + 1;
        globalLineIndices.push(globalLineIdx);
      }
    }

    if (globalLineIndices.length === 0) return;

    // 縺薙ｌ繧峨・陦後ｒ蜷ｫ繧semantic rows繧呈､懃ｴ｢・・lobalIndex繝吶・繧ｹ・・    const matchingRows: number[] = [];
    let globalRowCounter = 0;
    Object.keys(semanticData).forEach((key) => {
      const slideIdx = parseInt(key, 10);
      const slideData = semanticData[slideIdx] || [];
      slideData.forEach((row: any) => {
        if (row && row.lineRanges) {
          for (const range of row.lineRanges) {
            // 縺・★繧後°縺ｮ驕ｸ謚櫁｡後′遽・峇蜀・↓蜷ｫ縺ｾ繧後※縺・ｋ縺・            if (globalLineIndices.some(lineIdx => lineIdx >= range.start && lineIdx <= range.end)) {
              matchingRows.push(globalRowCounter);
              break;
            }
          }
        }
        globalRowCounter++;
      });
    });

    // 蟇ｾ蠢懆｡後ｒ蠑ｷ隱ｿ・医Γ繝九Η繝ｼ縺ｯ陦ｨ遉ｺ縺励↑縺・ｼ・    setSlideContentContextMenu({
      x: event.clientX,
      y: event.clientY,
      startBlockIdx,
      endBlockIdx,
      globalLineIndices // 隍・焚陦後・蝣ｴ蜷医・驟榊・
    });
    setHighlightedSemanticRows(matchingRows);
  };

  const handleSlideMouseOver = (event) => {
    const rawTarget = event.target as HTMLElement | null;
    if (!rawTarget) return;

    // 1) 蝗ｳ蠖｢(.shape)荳翫・繝帙ヰ繝ｼ繧貞━蜈・    const shapeEl = (rawTarget.closest && (rawTarget.closest('.shape') as HTMLElement)) || null;
    if (shapeEl) {
      // 莉･蜑阪ワ繧､繝ｩ繧､繝医＠縺溯ｦ∫ｴ縺後≠繧後・繧ｯ繝ｪ繧｢
      if (lastHoveredEl.current && lastHoveredEl.current !== shapeEl) {
        try {
          if (!lastHoveredEl.current.hasAttribute('data-saved-selection') && 
              !lastHoveredEl.current.hasAttribute('data-semantic-highlight')) {
            lastHoveredEl.current.style.backgroundColor = '';
          }
          (lastHoveredEl.current.style as any).outline = '';
          lastHoveredEl.current.style.boxShadow = '';
        } catch (e) {}
      }
      // 蝗ｳ蠖｢繧偵ワ繧､繝ｩ繧､繝茨ｼ医い繧ｦ繝医Λ繧､繝ｳ + 繧上★縺九↑閭梧勹・・      try {
        (shapeEl.style as any).outline = '2px solid rgba(255, 215, 0, 0.7)';
        shapeEl.style.backgroundColor = 'rgba(255, 255, 0, 0.06)';
        shapeEl.style.boxShadow = '0 0 0 2px rgba(255, 215, 0, 0.2) inset';
      } catch (e) {}
      lastHoveredEl.current = shapeEl;
      // 蝗ｳ蠖｢縺ｮ蝣ｴ蜷医・Markdown蛛ｴ縺ｮ陦後ワ繧､繝ｩ繧､繝医・陦後ｏ縺ｪ縺・      setHighlightedLines([]);
      return;
    }

    // 2) 繝・く繧ｹ繝医ヶ繝ｭ繝・け(li, h1-3, p)縺ｮ繝上う繝ｩ繧､繝・    const el = (rawTarget.closest && (rawTarget.closest('li,h1,h2,h3,p') as HTMLElement)) || null;
    
    // CRITICAL FIX: Only highlight if the rawTarget itself is the block element or a direct child
    // This prevents highlighting block[0] when hovering over slide-content container margins/padding
    if (!el || (el !== rawTarget && !el.contains(rawTarget))) {
      // 繝悶Ο繝・け隕∫ｴ縺後↑縺・√∪縺溘・繝槭え繧ｹ縺悟ｮ滄圀縺ｫ繝悶Ο繝・け蜀・↓縺ｪ縺・ｴ蜷医・繝上う繝ｩ繧､繝医＠縺ｪ縺・      if (lastHoveredEl.current) {
        try {
          if (!lastHoveredEl.current.hasAttribute('data-saved-selection') && 
              !lastHoveredEl.current.hasAttribute('data-semantic-highlight')) {
            lastHoveredEl.current.style.backgroundColor = '';
          }
          (lastHoveredEl.current.style as any).outline = '';
          lastHoveredEl.current.style.boxShadow = '';
        } catch (e) {}
        lastHoveredEl.current = null;
      }
      setHighlightedLines([]);
      return;
    }

    // Clear previous highlight if switching to a different element
    if (lastHoveredEl.current && lastHoveredEl.current !== el) {
      try {
        // 莉･蜑阪・繝上う繝ｩ繧､繝医ｒ繧ｯ繝ｪ繧｢・井ｿ晏ｭ倬∈謚槭ｄsemantic highlight縺ｯ谿九☆・・        if (!lastHoveredEl.current.hasAttribute('data-saved-selection') && 
            !lastHoveredEl.current.hasAttribute('data-semantic-highlight')) {
          lastHoveredEl.current.style.backgroundColor = '';
        }
        (lastHoveredEl.current.style as any).outline = '';
        lastHoveredEl.current.style.boxShadow = '';
      } catch (e) {}
    }

    // Find block index for debugging
    const wrapper = slideEditableRef.current as HTMLElement | null;
    let blockIdx = -1;
    if (wrapper) {
      const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
      const searchRoot = slideContent || wrapper;
      const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
      blockIdx = blocks.indexOf(el);
    }

    // 菫晏ｭ倬∈謚槭ｄsemantic highlight縺後≠繧句ｴ蜷医・繝槭え繧ｹ繧ｪ繝ｼ繝舌・繝上う繝ｩ繧､繝医ｒ繧ｹ繧ｭ繝・・
    if (el.hasAttribute('data-saved-selection') || el.hasAttribute('data-semantic-highlight')) {
      lastHoveredEl.current = el;
      // Markdown蛛ｴ縺ｮ繝上う繝ｩ繧､繝医ｂ陦後ｏ縺ｪ縺・      setHighlightedLines([]);
      return;
    }

    try { el.style.backgroundColor = 'rgba(255, 255, 0, 0.08)'; } catch (e) {}
    lastHoveredEl.current = el;

    const slideContent = slides[currentSlideIndex]?.content || '';
    const lines = slideContent.split('\n');
    const elementText = (el.textContent || '').trim();

    if (elementText && elementText.length > 0) {
      const pos = findTextPosition(lines, elementText);
      if (pos !== -1) {
        setHighlightedLines([pos]);
        return;
      }
      const snippet = elementText.substring(0, 20);
      const matchingLines = lines.reduce((acc: number[], line: string, index: number) => {
        if (line.includes(snippet)) return [...acc, index];
        return acc;
      }, []);
      if (matchingLines.length > 0) {
        setHighlightedLines(matchingLines);
      } else {
        setHighlightedLines([]);
      }
    } else {
      setHighlightedLines([]);
    }
  };

  const handleSlideMouseOut = (event) => {
    // 繧ｯ繝ｪ繧｢縺ｯ lastHoveredEl 繧剃ｽｿ縺｣縺ｦ遒ｺ螳溘↓陦後≧
    if (lastHoveredEl.current) {
      try {
        // 菫晏ｭ倬∈謚槭ｄsemantic highlight縺ｯ谿九☆
        if (!lastHoveredEl.current.hasAttribute('data-saved-selection') && 
            !lastHoveredEl.current.hasAttribute('data-semantic-highlight')) {
          lastHoveredEl.current.style.backgroundColor = '';
        }
        (lastHoveredEl.current.style as any).outline = '';
        lastHoveredEl.current.style.boxShadow = '';
      } catch (e) {}
      lastHoveredEl.current = null;
    }
    setHighlightedLines([]);
  };

  const getCurrentSlideStartLine = useCallback(() => {
    return calculateSlideStartLine(currentSlideIndex, markdown);
  }, [currentSlideIndex, markdown]);

  const exportSlideAsPNG = useCallback(async () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1920;
      canvas.height = 1080;
      const ctx = canvas.getContext('2d');
      
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 1920, 1080);
      ctx.fillStyle = 'black';
      ctx.font = '48px Arial';
      
      const content = slides[currentSlideIndex]?.content || '';
      const lines = content.split('\n').filter(line => line.trim());
      let y = 150;
      
      lines.forEach(line => {
        let text = line.replace(/^#+\s*/, '').replace(/\*\*/g, '').replace(/\*/g, '');
        if (line.startsWith('#')) {
          ctx.font = line.startsWith('###') ? '36px Arial' : 
                   line.startsWith('##') ? '42px Arial' : '48px Arial';
          ctx.fillStyle = line.startsWith('###') ? '#2563eb' :
                         line.startsWith('##') ? '#1d4ed8' : '#1e40af';
        } else if (line.startsWith('-') || line.startsWith('*')) {
          ctx.font = '32px Arial';
          ctx.fillStyle = 'black';
          text = '窶｢ ' + text.replace(/^[-*]\s*/, '');
        } else {
          ctx.font = '32px Arial';
          ctx.fillStyle = 'black';
        }
        
        if (text.trim()) {
          ctx.fillText(text, 100, y);
          y += parseInt(ctx.font) + 20;
        }
      });

      canvas.toBlob((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `slide-${currentSlideIndex + 1}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 'image/png');
      
    } catch (error) {
      console.error('PNG蜃ｺ蜉帙お繝ｩ繝ｼ:', error);
      alert('PNG蜃ｺ蜉帑ｸｭ縺ｫ繧ｨ繝ｩ繝ｼ縺檎匱逕溘＠縺ｾ縺励◆縲・);
    }
  }, [slides, currentSlideIndex]);

  const handleSemanticChange = useCallback((slideIndex, newData) => {
    const migratedData = newData.map(row => ({
      ...row,
      id: row.id || Date.now() + Math.random(),
      textContent: row.textContent || '',
      lastKnownPosition: row.lastKnownPosition || row.startLine || getCurrentSlideStartLine() + 1
    }));

    // DEBUG: log migrated data so we can verify subject/predicate/object are present
    try {
      console.debug('[handleSemanticChange] slideIndex=', slideIndex, 'migratedData=', JSON.parse(JSON.stringify(migratedData)));
    } catch (e) {
      console.debug('[handleSemanticChange] slideIndex=', slideIndex, 'migratedData=', migratedData);
    }

    setSemanticData(prev => ({
      ...prev,
      [slideIndex]: migratedData
    }));
  }, [getCurrentSlideStartLine]);

  const handleSlideAction = useCallback((action) => {
    const slideMarkdowns = markdown.split('---');
    let newMarkdown;
    let newIndex = currentSlideIndex;
    
    switch (action) {
      case 'add':
        newMarkdown = [...slideMarkdowns, "\n\n# 譁ｰ縺励＞繧ｹ繝ｩ繧､繝噂n\n蜀・ｮｹ繧貞・蜉帙＠縺ｦ縺上□縺輔＞\n\n"].join('---');
        newIndex = slideMarkdowns.length;
        break;
        
      case 'copy':
        if (slideMarkdowns[currentSlideIndex]) {
          const newSlides = [...slideMarkdowns];
          newSlides.splice(currentSlideIndex + 1, 0, slideMarkdowns[currentSlideIndex]);
          newMarkdown = newSlides.join('---');
          newIndex = currentSlideIndex + 1;
        }
        break;
        
      case 'delete':
        if (slideMarkdowns.length > 1) {
          const newSlides = slideMarkdowns.filter((_, index) => index !== currentSlideIndex);
          newMarkdown = newSlides.join('---');
          newIndex = Math.max(0, currentSlideIndex - 1);
        }
        break;
    }
    
    if (newMarkdown) {
      setMarkdown(newMarkdown);
      setCurrentSlideIndex(newIndex);
    }
  }, [markdown, currentSlideIndex]);

  const handleDragStart = useCallback((e, index) => {
    setDraggedSlide(index);
    e.dataTransfer.effectAllowed = 'move';
  }, []);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback((e, dropIndex) => {
    e.preventDefault();
    if (draggedSlide === null || draggedSlide === dropIndex) {
      setDraggedSlide(null);
      return;
    }
    
    const slideMarkdowns = markdown.split('---');
    const draggedContent = slideMarkdowns[draggedSlide];
    
    const newSlides = slideMarkdowns.filter((_, index) => index !== draggedSlide);
    const insertIndex = draggedSlide < dropIndex ? dropIndex - 1 : dropIndex;
    newSlides.splice(insertIndex, 0, draggedContent);
    
    setMarkdown(newSlides.join('---'));
    setCurrentSlideIndex(insertIndex);
    setDraggedSlide(null);
  }, [draggedSlide, markdown]);

  // 繝峨Λ繝・げ荳ｭ繝上う繝ｩ繧､繝育ｮ｡逅・ｼ医せ繝ｩ繧､繝牙・繝峨Ο繝・・繧ｿ繝ｼ繧ｲ繝・ヨ逕ｨ・・  const dragHoverElRef = useRef<HTMLElement | null>(null);
  const clearDragHover = useCallback(() => {
    const el = dragHoverElRef.current;
    if (!el) return;
    try {
      el.style.backgroundColor = '';
      (el.style as any).outline = '';
      el.style.boxShadow = '';
    } catch {}
    dragHoverElRef.current = null;
  }, []);

  const handleSlideDragOver = useCallback((e: React.DragEvent) => {
    try {
      const dt = e.dataTransfer;
      const hasSemantic = Array.from(dt.types || []).includes('application/x-melage-semantic-row');
      if (!hasSemantic) return;
      e.preventDefault();

      const target = e.target as HTMLElement | null;
      if (!target) return;
      const editable = slideEditableRef.current as HTMLElement | null;
      // 蜆ｪ蜈・ 蝗ｳ蠖｢
      const shapeEl = (target.closest && (target.closest('.shape') as HTMLElement)) || null;
      const textEl = (!shapeEl && editable) ? ((target.closest && (target.closest('li,h1,h2,h3,p,blockquote,pre') as HTMLElement)) || null) : null;

      // 譌｢蟄倥ワ繧､繝ｩ繧､繝医ｒ繧ｯ繝ｪ繧｢/譖ｴ譁ｰ
      if (dragHoverElRef.current && dragHoverElRef.current !== (shapeEl || textEl)) {
        clearDragHover();
      }

      const el = shapeEl || textEl;
      if (el && dragHoverElRef.current !== el) {
        dragHoverElRef.current = el;
        try {
          if (shapeEl) {
            (el.style as any).outline = '2px solid rgba(255, 215, 0, 0.7)';
            el.style.backgroundColor = 'rgba(255, 255, 0, 0.06)';
            el.style.boxShadow = '0 0 0 2px rgba(255, 215, 0, 0.2) inset';
          } else {
            el.style.backgroundColor = 'rgba(255, 255, 0, 0.12)';
          }
        } catch {}
      }
    } catch {}
  }, [clearDragHover]);

  const handleSlideDrop = useCallback((e: React.DragEvent) => {
    try {
      const dt = e.dataTransfer;
      const payload = dt.getData('application/x-melage-semantic-row');
      if (!payload) return;
      e.preventDefault();

      const info = JSON.parse(payload || '{}');
      const { originalSlideIndex, localIndex } = info || {};
      clearDragHover();

      // 逡ｰ縺ｪ繧九せ繝ｩ繧､繝峨・陦後・蟇ｾ雎｡螟厄ｼ亥ｿ・ｦ√↑繧峨％縺薙〒遘ｻ蜍輔・莉墓ｧ倥ｒ螳溯｣・ｼ・      if (typeof originalSlideIndex !== 'number' || originalSlideIndex !== currentSlideIndex) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (!target) return;
      const editable = slideEditableRef.current as HTMLElement | null;
      const shapeEl = (target.closest && (target.closest('.shape') as HTMLElement)) || null;

      // 繧ｹ繝ｩ繧､繝峨・陦碁・蛻励ｒ蜿門ｾ・      const currentSlideRows = Array.isArray(semanticData[originalSlideIndex]) ? [...semanticData[originalSlideIndex]] : [];
      if (localIndex < 0 || localIndex >= currentSlideRows.length) return;
      const updatedRow = { ...(currentSlideRows[localIndex] || {}) } as any;

      if (shapeEl) {
        const sid = shapeEl.getAttribute('data-shape-id');
        if (sid) {
          updatedRow.targetShapeId = sid;
          // 莉ｻ諢・ 繝・く繧ｹ繝井ｽ咲ｽｮ縺ｯ邯ｭ謖・        }
      } else if (editable) {
        const textEl = (target.closest && (target.closest('li,h1,h2,h3,p,blockquote,pre') as HTMLElement)) || null;
        if (textEl) {
          const slideContent = slides[currentSlideIndex]?.content || '';
          const lines = slideContent.split('\n');
          const elementText = (textEl.textContent || '').trim();
          const pos = findTextPosition(lines, elementText);
          if (pos !== -1) {
            const startAbs = calculateSlideStartLine(currentSlideIndex, markdown) + pos + 1;
            updatedRow.startLine = startAbs;
            updatedRow.endLine = startAbs; // 蜊倅ｸ陦後→縺励※邏蝉ｻ倥￠・亥ｿ・ｦ√↑繧画僑蠑ｵ蜿ｯ・・            updatedRow.textContent = elementText;
          }
        }
      }

      currentSlideRows[localIndex] = updatedRow;
      handleSemanticChange(originalSlideIndex, currentSlideRows);
    } catch {}
  }, [semanticData, currentSlideIndex, slides, markdown, handleSemanticChange, clearDragHover]);

  const handleContextMenu = useCallback((e, index) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, slideIndex: index });
  }, []);

  const handleContextAction = useCallback((action, slideIndex) => {
    const slideMarkdowns = markdown.split('---');
    let newSlides = [...slideMarkdowns];
    
    switch (action) {
      case 'insert':
        newSlides.splice(slideIndex + 1, 0, "\n\n# 譁ｰ縺励＞繧ｹ繝ｩ繧､繝噂n\n");
        break;
      case 'copy':
        newSlides.splice(slideIndex + 1, 0, slideMarkdowns[slideIndex]);
        break;
      case 'delete':
        if (slideMarkdowns.length > 1) {
          newSlides = newSlides.filter((_, index) => index !== slideIndex);
        }
        break;
      case 'moveUp':
        if (slideIndex > 0) {
          [newSlides[slideIndex - 1], newSlides[slideIndex]] = 
          [newSlides[slideIndex], newSlides[slideIndex - 1]];
        }
        break;
      case 'moveDown':
        if (slideIndex < newSlides.length - 1) {
          [newSlides[slideIndex], newSlides[slideIndex + 1]] = 
          [newSlides[slideIndex + 1], newSlides[slideIndex]];
        }
        break;
    }
    
    setMarkdown(newSlides.join('---'));
    setContextMenu(null);
  }, [markdown]);

  const handleHorizontalResize = useCallback((delta) => {
    setLeftPanelWidth(prev => {
      const newWidth = prev + (delta / window.innerWidth) * 100;
      // 蛻ｶ髯舌↑縺・- 繝ｦ繝ｼ繧ｶ繝ｼ縺瑚・逕ｱ縺ｫ繝ｪ繧ｵ繧､繧ｺ縺ｧ縺阪ｋ
      return newWidth;
    });
  }, []);

  const handlePreviewResize = useCallback((delta) => {
    const container = document.querySelector('.left-panel');
    if (!container) return;
    const containerHeight = container.clientHeight;
    // 0縲・00% 縺ｮ遽・峇縺ｧ險ｱ蜿ｯ・医ぐ繝ｪ繧ｮ繝ｪ縺ｾ縺ｧ繝ｪ繧ｵ繧､繧ｺ・・    setPreviewHeight(prev => {
      const next = prev + (delta / containerHeight) * 100;
      return Math.min(Math.max(next, 0), 100);
    });
  }, []);

  const handleMarkdownContextMenu = useCallback((e) => {
    e.preventDefault();
    
    if (!textareaRef.current) return;
    
    const textarea = textareaRef.current;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    
    if (start === end) {
      setMarkdownContextMenu(null);
      return;
    }
    
    const selectedText = markdown.substring(start, end);
    const beforeText = markdown.substring(0, start);
    
    const startLine = beforeText.split('\n').length;
    const endLine = startLine + selectedText.split('\n').length - 1;
    
    setSelectedRange({
      text: selectedText,
      startLine,
      endLine,
      startPos: start,
      endPos: end
    });
    
    setMarkdownContextMenu({
      x: e.clientX,
      y: e.clientY
    });
  }, [markdown]);

  const closeMarkdownContextMenu = useCallback(() => {
    setMarkdownContextMenu(null);
    setSelectedRange(null);
  }, []);

  const createNewSemantic = useCallback(() => {
    if (!selectedRange) return;
    
    const currentSemanticData = semanticData[currentSlideIndex] || [];
    
    const newSemanticRow = {
      id: Date.now() + Math.random(),
      subject: '',
      predicate: '',
      object: '',
      visibility: '',
      startLine: selectedRange.startLine,
      endLine: selectedRange.endLine,
      textContent: selectedRange.text,
      lastKnownPosition: selectedRange.startLine
    };
    
    handleSemanticChange(currentSlideIndex, [...currentSemanticData, newSemanticRow]);
    closeMarkdownContextMenu();
  }, [selectedRange, semanticData, currentSlideIndex, handleSemanticChange, closeMarkdownContextMenu]);

  const attachToExistingSemantic = useCallback(() => {
    if (!selectedRange || selectedSemanticRow === null) return;
    
    // selectedSemanticRow縺ｯ繧ｰ繝ｭ繝ｼ繝舌Ν繧､繝ｳ繝・ャ繧ｯ繧ｹ縺ｪ縺ｮ縺ｧ縲∝ｮ滄圀縺ｮ繧ｹ繝ｩ繧､繝峨→繝ｭ繝ｼ繧ｫ繝ｫ繧､繝ｳ繝・ャ繧ｯ繧ｹ繧定ｦ九▽縺代ｋ
    const allSemanticData = [];
    slides.forEach((slide, slideIndex) => {
      const slideData = semanticData[slideIndex] || [];
      slideData.forEach((row, rowIndex) => {
        allSemanticData.push({
          ...row,
          slideIndex,
          globalIndex: allSemanticData.length,
          localIndex: rowIndex
        });
      });
    });
    
    const targetRow = allSemanticData[selectedSemanticRow];
    if (!targetRow) return;
    
    const { slideIndex, localIndex } = targetRow;
    const currentSlideData = semanticData[slideIndex] || [];
    
    if (localIndex < currentSlideData.length) {
      const updatedData = currentSlideData.map((row, index) => 
        index === localIndex 
          ? {
              ...row,
              startLine: selectedRange.startLine,
              endLine: selectedRange.endLine,
              textContent: selectedRange.text,
              lastKnownPosition: selectedRange.startLine
            }
          : row
      );
      
      handleSemanticChange(slideIndex, updatedData);
    }
    
    closeMarkdownContextMenu();
  }, [selectedRange, selectedSemanticRow, semanticData, slides, handleSemanticChange, closeMarkdownContextMenu]);

  return (
    <div className="flex flex-col h-screen bg-gray-100">
      <Header />
      
      <Toolbar 
        onInsert={handleInsert}
        onInsertList={handleInsertList}
        onFormat={handleFormat}
        currentSlide={currentSlideIndex}
        onSlideAction={handleSlideAction}
        onExportSlide={exportSlideAsPNG}
        isMetaPanelVisible={isMetaPanelVisible}
        onToggleMetaPanel={() => setIsMetaPanelVisible(v => !v)}
        onInsertImage={handleInsertImage}
      />
      
      <div className="flex flex-1 overflow-hidden">
        <div 
          className="left-panel border-r border-gray-300 flex flex-col overflow-hidden" 
          style={{ width: `${leftPanelWidth}%`, minWidth: 0 }}
        >
          <div 
            className="border-b border-gray-300 bg-white p-4 overflow-auto"
            style={{ height: `${previewHeight}%` }}
          >
            <SlidePreview 
              currentSlideIndex={currentSlideIndex}
              slides={slides}
              onPrevSlide={handlePrevSlide}
              onNextSlide={handleNextSlide}
              onSlideMouseOver={handleSlideMouseOver}
              onSlideMouseOut={handleSlideMouseOut}
            />
            <div className="flex flex-col justify-start items-center gap-2 pt-2 h-full">
                {/* 繧ｹ繝ｩ繧､繝牙､悶Ν繝ｼ繝ｩ繝ｼ */}
                <div
                  ref={rulerRef}
                  className="relative select-none"
                  style={{
                    height: 24,
                    width: '90%',
                    backgroundImage: `repeating-linear-gradient(90deg, #e5e7eb, #e5e7eb 1px, transparent 1px, transparent 10px)`,
                    borderBottom: '1px solid #e5e7eb'
                  }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    try {
                      const sel = window.getSelection();
                      const anchor = sel?.anchorNode || null;
                      const editable = slideEditableRef.current as HTMLElement | null;
                      let targetEl: HTMLElement | null = null;
                      if (anchor && editable) {
                        let node: Node | null = anchor;
                        while (node && node !== editable) {
                          if (node instanceof HTMLElement) {
                            if (/^(P|H1|H2|H3|H4|H5|H6|LI|BLOCKQUOTE|PRE)$/i.test(node.tagName)) {
                              targetEl = node;
                              break;
                            }
                          }
                          node = node.parentNode;
                        }
                      }
                      indentTargetRef.current = targetEl;
                      if (targetEl) {
                        const cs = getComputedStyle(targetEl);
                        const pad = parseFloat(cs.paddingInlineStart || '0') || 0;
                        setTextStartPx(pad);
                      }
                    } catch {}
                    setIsDraggingRuler(true);
                  }}
                >
                  <div
                    role="slider"
                    aria-label="text-indent"
                    aria-valuemin={0}
                    aria-valuemax={1000}
                    aria-valuenow={Math.round(textStartPx)}
                    className="absolute top-0 h-full cursor-col-resize"
                    style={{
                      left: `${(rulerLeftOffset) + (textStartPx * (slideScale || 1))}px`,
                      width: 8,
                      backgroundColor: '#60a5fa'
                    }}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      try {
                        const sel = window.getSelection();
                        const anchor = sel?.anchorNode || null;
                        const editable = slideEditableRef.current as HTMLElement | null;
                        let targetEl: HTMLElement | null = null;
                        if (anchor && editable) {
                          let node: Node | null = anchor;
                          while (node && node !== editable) {
                            if (node instanceof HTMLElement) {
                              if (/^(P|H1|H2|H3|H4|H5|H6|LI|BLOCKQUOTE|PRE)$/i.test(node.tagName)) {
                                targetEl = node;
                                break;
                              }
                            }
                            node = node.parentNode;
                          }
                        }
                        indentTargetRef.current = targetEl;
                        if (targetEl) {
                          const cs = getComputedStyle(targetEl);
                          const pad = parseFloat(cs.paddingInlineStart || '0') || 0;
                          setTextStartPx(pad);
                        }
                      } catch {}
                      setIsDraggingRuler(true);
                    }}
                    title={`蟾ｦ菴咏區: ${Math.round(textStartPx)}px`}
                  />
                </div>
                
                <div 
                  ref={slideContainerRef}
                  className="border border-gray-200 rounded-lg bg-white shadow-inner overflow-hidden"
                  style={{ aspectRatio: '16 / 9', width: '90%' }}
                >
                
                <div 
                  className="w-full h-full p-4 overflow-auto"
                  style={{
                    transform: `scale(${slideScale})`,
                    transformOrigin: 'top left',
                    width: `${100 / slideScale}%`,
                    height: `${100 / slideScale}%`,
                    overflow: 'hidden',
                    position: 'relative'
                  }}
                  onMouseOver={handleSlideMouseOver}
                  onMouseOut={handleSlideMouseOut}
                  onContextMenu={handleSlideContentContextMenu}
                  onDragOver={handleSlideDragOver}
                  onDrop={handleSlideDrop}
                >
                  {/* 縺薙％繧団ontentEditable縺ｫ縺励※繧ｹ繝ｩ繧､繝峨・蜀・ｮｹ繧堤峩謗･邱ｨ髮・〒縺阪ｋ繧医≧縺ｫ縺励∪縺吶・                      邱ｨ髮・ｾ後・ markdown 繧呈峩譁ｰ縺励※繧ｹ繝ｩ繧､繝峨ｒ蜀咲函謌舌＠縺ｾ縺吶・*/}
                  <div
                    className="w-full h-full text-lg leading-7 outline-none"
                    contentEditable
                    suppressContentEditableWarning
                    onDragOver={handleSemanticRowDragOverOnSlide}
                    onDrop={handleSemanticRowDropOnSlide}
                    onMouseUp={() => {
                      // 驕ｸ謚樒ｯ・峇繧剃ｿ晏ｭ假ｼ・emantic row縺ｮ繝峨Λ繝・げ譎ゅ↓菴ｿ逕ｨ・・                      try {
                        const sel = window.getSelection();
                        if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
                          const wrapper = slideEditableRef.current as HTMLElement | null;
                          if (!wrapper) return;
                          const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
                          const searchRoot = slideContent || wrapper;
                          const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
                          
                          const range = sel.getRangeAt(0);
                          const startNode = range.startContainer;
                          const endNode = range.endContainer;
                          
                          const findBlockIndex = (node: Node): number => {
                            let current: Node | null = node;
                            while (current && current !== searchRoot) {
                              if (current instanceof HTMLElement) {
                                const idx = blocks.indexOf(current);
                                if (idx !== -1) return idx;
                              }
                              current = current.parentNode;
                            }
                            return -1;
                          };
                          
                          let startBlockIdx = findBlockIndex(startNode);
                          let endBlockIdx = findBlockIndex(endNode);
                          
                          if (startBlockIdx !== -1 && endBlockIdx !== -1) {
                            if (startBlockIdx > endBlockIdx) {
                              [startBlockIdx, endBlockIdx] = [endBlockIdx, startBlockIdx];
                            }
                            savedSelectionRangeRef.current = { startBlockIdx, endBlockIdx };
                            // Apply a visual saved-selection mark so the blue selection remains visible
                            try {
                              const wrapper = slideEditableRef.current as HTMLElement | null;
                              if (wrapper) {
                                const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
                                const searchRoot = slideContent || wrapper;
                                const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
                                blocks.forEach((b, i) => {
                                  if (i >= startBlockIdx && i <= endBlockIdx) {
                                    b.setAttribute('data-saved-selection', 'true');
                                    b.style.setProperty('background-color', 'rgba(59,130,246,0.18)', 'important');
                                  } else {
                                    if (b.hasAttribute('data-saved-selection')) {
                                      b.removeAttribute('data-saved-selection');
                                      // restore semantic highlight if present, otherwise clear
                                      if (b.getAttribute('data-semantic-highlight') === 'true') {
                                        b.style.setProperty('background-color', '#fef08a', 'important');
                                      } else {
                                        b.style.removeProperty('background-color');
                                      }
                                    }
                                  }
                                });
                              }
                            } catch (e) {}
                            // console.debug('[slide-content] Selection saved:', savedSelectionRangeRef.current);
                          }
                        } else {
                          // clear saved selection visuals
                          try {
                            const wrapper = slideEditableRef.current as HTMLElement | null;
                            if (wrapper) {
                              const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
                              const searchRoot = slideContent || wrapper;
                              const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
                              blocks.forEach(b => {
                                if (b.hasAttribute('data-saved-selection')) {
                                  b.removeAttribute('data-saved-selection');
                                  if (b.getAttribute('data-semantic-highlight') === 'true') {
                                    b.style.setProperty('background-color', '#fef08a', 'important');
                                  } else {
                                    b.style.removeProperty('background-color');
                                  }
                                }
                              });
                            }
                          } catch (e) {}
                          savedSelectionRangeRef.current = null;
                        }
                      } catch (e) {
                        console.error('[slide-content] Error saving selection:', e);
                      }
                    }}
                    onMouseDown={() => {
                      // 繧ｯ繝ｪ繝・け縺ｧ繧ｫ繝ｼ繧ｽ繝ｫ陦後↓繝上Φ繝峨Ν菴咲ｽｮ繧貞酔譛・                      try {
                        const sel = window.getSelection();
                        const anchor = sel?.anchorNode || null;
                        const editable = slideEditableRef.current as HTMLElement | null;
                        let targetEl: HTMLElement | null = null;
                        if (anchor && editable) {
                          let node: Node | null = anchor;
                          while (node && node !== editable) {
                            if (node instanceof HTMLElement) {
                              if (/^(P|H1|H2|H3|H4|H5|H6|LI|BLOCKQUOTE|PRE)$/i.test(node.tagName)) {
                                targetEl = node;
                                break;
                              }
                            }
                            node = node.parentNode;
                          }
                        }
                        indentTargetRef.current = targetEl;
                        if (targetEl) {
                          const cs = getComputedStyle(targetEl);
                          const pad = parseFloat(cs.paddingInlineStart || '0') || 0;
                          setTextStartPx(pad);
                        }
                      } catch {}
                    }}
                    onKeyUp={() => {
                      // 繧ｭ繝ｼ遘ｻ蜍輔〒繧ｫ繝ｼ繧ｽ繝ｫ陦後′螟峨ｏ縺｣縺溷ｴ蜷医↓蜷梧悄
                      try {
                        const sel = window.getSelection();
                        const anchor = sel?.anchorNode || null;
                        const editable = slideEditableRef.current as HTMLElement | null;
                        let targetEl: HTMLElement | null = null;
                        if (anchor && editable) {
                          let node: Node | null = anchor;
                          while (node && node !== editable) {
                            if (node instanceof HTMLElement) {
                              if (/^(P|H1|H2|H3|H4|H5|H6|LI|BLOCKQUOTE|PRE)$/i.test(node.tagName)) {
                                targetEl = node;
                                break;
                              }
                            }
                            node = node.parentNode;
                          }
                        }
                        indentTargetRef.current = targetEl;
                        if (targetEl) {
                          const cs = getComputedStyle(targetEl);
                          const pad = parseFloat(cs.paddingInlineStart || '0') || 0;
                          setTextStartPx(pad);
                        }
                      } catch {}
                    }}
                     onBeforeInput={(e: any) => {
                       // 蜈･蜉帙′繝・く繧ｹ繝郁ｿｽ蜉縺ｮ蝣ｴ蜷医・縺ｿ繝√ぉ繝・け
                       if (e.inputType && e.inputType.startsWith('insert')) {
                         const target = e.target as HTMLElement;
                         // 迴ｾ蝨ｨ縺ｮ繧ｹ繧ｯ繝ｭ繝ｼ繝ｫ鬮倥＆縺瑚｡ｨ遉ｺ鬮倥＆繧定ｶ・∴縺ｦ縺・ｋ蝣ｴ蜷医・蜈･蜉帙ｒ諡貞凄
                         requestAnimationFrame(() => {
                           if (target.scrollHeight > target.clientHeight) {
                             // 蜈･蜉帛ｾ後↓雜・℃縺励※縺・ｋ蝣ｴ蜷医・蜈・↓謌ｻ縺・                             document.execCommand('undo');
                           }
                         });
                       }
                     }}
                    onInput={(e: any) => {
                      const html = e.target.innerHTML || '';
                       // 鬮倥＆蛻ｶ髯舌メ繧ｧ繝・け
                       const target = e.target as HTMLElement;
                       if (target.scrollHeight > target.clientHeight) {
                         // 雜・℃縺励※縺・ｋ蝣ｴ蜷医・蜈・↓謌ｻ縺・                         document.execCommand('undo');
                         e.preventDefault();
                         return;
                       }
                      setEditingSlideHTML(html);
                      // Debounced live update to markdown and slides
                      try {
                        if (editingDebounceRef.current) {
                          clearTimeout(editingDebounceRef.current);
                        }
                      } catch (err) {}
                      editingDebounceRef.current = window.setTimeout(() => {
                        try {
                          const converted = htmlToMarkdown(html);
                          const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
                            if (idx === currentSlideIndex) return converted;
                            return s.content || '';
                          });
                          const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
                          setMarkdown(newMarkdown);
                          const parsed = parseMarkdown(newMarkdown);
                          setSlides(parsed);
                        } catch (err) {
                          console.error('live sync failed', err);
                        }
                        editingDebounceRef.current = null;
                      }, 300);
                    }}
                    onBlur={(e: any) => {
                      // clear any pending debounce and perform final sync
                      try {
                        if (editingDebounceRef.current) {
                          clearTimeout(editingDebounceRef.current);
                          editingDebounceRef.current = null;
                        }
                      } catch (err) {}
                      const html = editingSlideHTML || e.target.innerHTML || '';
                      try {
                        const converted = htmlToMarkdown(html);
                        const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
                          if (idx === currentSlideIndex) return converted;
                          return s.content || '';
                        });
                        const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
                        // Update markdown and slides synchronously so the markdown editor
                        // reflects the change immediately and the slide state matches.
                        setMarkdown(newMarkdown);
                        const parsed = parseMarkdown(newMarkdown);
                        setSlides(parsed);
                        setEditingSlideHTML('');
                      } catch (err) {
                        console.error('failed to apply slide edit', err);
                      }
                    }}
                    onKeyDown={(e: any) => {
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        (e.target as HTMLElement).blur();
                      }
                    }}
                    // 蛻晄悄陦ｨ遉ｺ縺ｯ繧ｹ繝ｩ繧､繝峨・繝励Ξ繝ｼ繝ｳ繝・く繧ｹ繝茨ｼ・ontent・峨ｒ innerText 縺ｨ縺励※蜈･繧後ｋ
                    ref={slideEditableRef}
                  />
                </div>
              </div>
            </div>
          </div>
          
          <Divider orientation="horizontal" onResize={handlePreviewResize} />
          
          <div className="flex-1 p-4 flex flex-col" style={{ minHeight: 0 }}>
            <div className="flex border-b border-gray-300 mb-2">
              <button
                className={`px-4 py-2 text-sm font-medium transition-colors ${
                  activeTab === 'markdown'
                    ? 'bg-white border-t border-l border-r border-gray-300 -mb-px'
                    : 'bg-gray-100 border-b border-gray-300 hover:bg-gray-200'
                }`}
                onClick={() => setActiveTab('markdown')}
              >
                                繝槭・繧ｯ繝繧ｦ繝ｳ繧ｨ繝・ぅ繧ｿ
              </button>
              <button
                className={`px-4 py-2 text-sm font-medium transition-colors ${
                  activeTab === 'ontology'
                    ? 'bg-white border-t border-l border-r border-gray-300 -mb-px'
                    : 'bg-gray-100 border-b border-gray-300 hover:bg-gray-200'
                }`}
                onClick={() => setActiveTab('ontology')}
              >
                繧ｪ繝ｳ繝医Ο繧ｸ繝ｼ繝薙Η繝ｼ繝ｯ繝ｼ
              </button>
              <button
                className={`px-4 py-2 text-sm font-medium transition-colors ${
                  activeTab === 'metacognition'
                    ? 'bg-white border-t border-l border-r border-gray-300 -mb-px'
                    : 'bg-gray-100 border-b border-gray-300 hover:bg-gray-200'
                }`}
                onClick={() => setActiveTab('metacognition')}
              >
                繝｡繧ｿ隱咲衍遏･隴・              </button>
              <div className="flex-1 border-b border-gray-300"></div>
            </div>
            
            <div className="flex-1" style={{ minHeight: 0 }}>
              {activeTab === 'markdown' ? (
                <LineNumberTextarea
                  value={markdown}
                  onChange={handleMarkdownChange}
                  textareaRef={textareaRef}
                  placeholder="繝槭・繧ｯ繝繧ｦ繝ｳ繧貞・蜉帙＠縺ｦ縺上□縺輔＞..."
                  highlightedLines={[
                    ...highlightedLines.map(line => getCurrentSlideStartLine() + line), 
                    ...semanticHighlightedLines
                  ]}
                  onContextMenu={handleMarkdownContextMenu}
                />
              ) : activeTab === 'ontology' ? (
                <div className="h-full">
                  {!ontologyData ? (
                    <OntologyXMLLoader 
                      onDataLoaded={(data) => {
                        setOntologyData(data);
                        setOntologyError(null);
                      }}
                      onError={(error) => {
                        setOntologyError(error.message);
                        setOntologyData(null);
                      }}
                    />
                  ) : (
                    <OntologyGraphViewer 
                      data={ontologyData}
                      filterConfig={{ includeResearchCognitive: true }}
                    />
                  )}
                  {ontologyError && (
                    <div className="absolute bottom-4 right-4 p-4 bg-red-50 border border-red-200 rounded-lg max-w-md">
                      <p className="text-red-700">{ontologyError}</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-full overflow-auto">
                  <MetaCognitionPanel 
                    highlightedIndices={highlightedMetaAreas} 
                    onAreaClick={handleMetaAreaClick}
                    onAreaContextMenu={(index) => {
                      // -1 縺梧ｸ｡縺輔ｌ縺溷ｴ蜷医・蜿ｳ繧ｯ繝ｪ繝・け險俶・繧定ｧ｣髯､
                      if (index === -1) {
                        setMetaCognitionContextMenu(null);
                        setHighlightedMetaAreas([]);
                      } else {
                        setMetaCognitionContextMenu({ areaIndex: index });
                        setHighlightedMetaAreas([index]); // 蜿ｳ繧ｯ繝ｪ繝・け縺ｧ繝上う繝ｩ繧､繝・                      }
                    }}
                    onShowGeneralStructure={() => setShowGeneralStructure(true)}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
        
        <Divider orientation="vertical" onResize={handleHorizontalResize} />
        <div className="flex-1 flex flex-col min-w-0 bg-white p-0" style={{overflow: 'hidden'}}>
          <div className="meta-semantic-container flex flex-col" style={{ height: '100%', width: '100%' }}>
            <div style={{ flex: '1 1 0%', minHeight: 0, overflow: 'auto' }}>
              {/* MetaCognitionPanel縺ｮ鬆伜沺謨ｰ繧貞叙蠕励＠縺ｦ貂｡縺・*/}
              <UnifiedSemanticEditor
                slides={slides}
                currentSlideIndex={currentSlideIndex}
                semanticData={semanticData}
                onSemanticChange={handleSemanticChange}
                markdown={markdown}
                selectedSemanticRow={selectedSemanticRow}
                setSelectedSemanticRow={setSelectedSemanticRow}
                selectedSemanticRows={selectedSemanticRows}
                setSelectedSemanticRows={setSelectedSemanticRows}
                onRowHover={() => {}}
                setHighlightedMetaAreas={setHighlightedMetaAreas}
                setSemanticHighlightedLines={setSemanticHighlightedLines}
                metaCognitionAreaCount={7} // MetaCognitionPanel縺ｮareas驟榊・髟ｷ縺ｨ蜷医ｏ縺帙ｋ
                highlightedSemanticRows={highlightedSemanticRows}
                slideContentContextMenu={slideContentContextMenu}
                setSlideContentContextMenu={setSlideContentContextMenu}
                setHighlightedSemanticRows={setHighlightedSemanticRows}
                metaCognitionContextMenu={metaCognitionContextMenu}
                setMetaCognitionContextMenu={setMetaCognitionContextMenu}
                clearSavedSelection={clearSavedSelection}
                showTable={isSemanticTableVisible}
                onToggleTable={handleToggleSemanticTable}
              />
            </div>
          </div>
        </div>
      </div>
      
      <SlideThumbnails 
        slides={slides}
        currentSlideIndex={currentSlideIndex}
        onSlideSelect={handleSlideSelect}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onContextMenu={handleContextMenu}
        height={thumbnailHeight}
      />
      
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          slideIndex={contextMenu.slideIndex}
          onClose={() => setContextMenu(null)}
          onAction={handleContextAction}
        />
      )}
      
      {markdownContextMenu && selectedRange && (
        <MarkdownContextMenu
          x={markdownContextMenu.x}
          y={markdownContextMenu.y}
          onClose={closeMarkdownContextMenu}
          onCreateNew={createNewSemantic}
          onAttachExisting={attachToExistingSemantic}
          selectedRange={selectedRange}
          hasSelectedSemantic={selectedSemanticRow !== null}
        />
      )}
      
      {/* slide-content蜿ｳ繧ｯ繝ｪ繝・け譎ゅ・繝｡繝九Η繝ｼ陦ｨ遉ｺ縺帙★縲∝ｼｷ隱ｿ陦ｨ遉ｺ縺ｮ縺ｿ */}
      {/* slideContentContextMenu && (
        <SlideContentContextMenu
          x={slideContentContextMenu.x}
          y={slideContentContextMenu.y}
          onClose={() => {
            setSlideContentContextMenu(null);
            setHighlightedSemanticRows([]);
          }}
          onAssociate={() => {
            // 縲碁∈謚槭阪メ繧ｧ繝・け縺御ｻ倥＞縺ｦ縺・ｋ陦後↓蟇ｾ蠢應ｻ倥￠繧定ｿｽ蜉
            if (!slideContentContextMenu) return;
            const { globalLineIdx } = slideContentContextMenu;
            
            // selectedSemanticRows縺ｫ繝√ぉ繝・け縺御ｻ倥＞縺ｦ縺・ｋ陦後ｒ蜿門ｾ・            if (!selectedSemanticRows || selectedSemanticRows.length === 0) {
              alert('縲碁∈謚槭阪↓繝√ぉ繝・け繧貞・繧後◆陦後′縺ゅｊ縺ｾ縺帙ｓ');
              return;
            }

            // 蜷・∈謚槭＆繧後◆陦後・lineRanges縺ｫ譁ｰ縺励＞遽・峇繧定ｿｽ蜉
            const updatedSemanticData = { ...semanticData };
            selectedSemanticRows.forEach((rowIdx: number) => {
              // rowIdx縺九ｉ蜈・・slideIndex縺ｨlocalIndex繧貞叙蠕・              let targetSlideIndex = -1;
              let targetLocalIndex = -1;
              let rowCounter = 0;
              Object.keys(semanticData).forEach((key) => {
                const slideIdx = parseInt(key, 10);
                const slideData = semanticData[slideIdx] || [];
                slideData.forEach((row: any, localIdx: number) => {
                  if (rowCounter === rowIdx) {
                    targetSlideIndex = slideIdx;
                    targetLocalIndex = localIdx;
                  }
                  rowCounter++;
                });
              });

              if (targetSlideIndex === -1 || targetLocalIndex === -1) return;

              const row = updatedSemanticData[targetSlideIndex][targetLocalIndex];
              if (!row) return;

              // lineRanges縺ｫ譁ｰ縺励＞遽・峇繧定ｿｽ蜉・・陦後・縺ｿ・・              if (!Array.isArray(row.lineRanges)) {
                row.lineRanges = [];
              }
              row.lineRanges.push({ start: globalLineIdx, end: globalLineIdx });
              
              // visibility繧弾xplicit縺ｫ螟画峩
              row.visibility = 'explicit';

              updatedSemanticData[targetSlideIndex][targetLocalIndex] = row;
            });

            // 譖ｴ譁ｰ繧貞渚譏
            Object.keys(updatedSemanticData).forEach((key) => {
              const slideIdx = parseInt(key, 10);
              handleSemanticChange(slideIdx, updatedSemanticData[slideIdx]);
            });

            // 繝｡繝九Η繝ｼ繧帝哩縺倥ｋ
            setSlideContentContextMenu(null);
            setHighlightedSemanticRows([]);
          }}
        />
      ) */}

      {/* 荳闊ｬ讒矩陦ｨ遉ｺ繝代ロ繝ｫ */}
      {showGeneralStructure && (
        <div 
          className="fixed bg-blue-50 border-2 border-blue-400 rounded-lg shadow-2xl p-6 z-50"
          style={{
            top: generalStructurePos.y || '50%',
            left: generalStructurePos.x || '50%',
            transform: generalStructurePos.x ? 'none' : 'translate(-50%, -50%)',
            maxWidth: '500px',
            cursor: isDraggingGeneral ? 'grabbing' : 'grab'
          }}
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).tagName !== 'BUTTON') {
              setIsDraggingGeneral(true);
              const rect = e.currentTarget.getBoundingClientRect();
              setDragOffset({
                x: e.clientX - rect.left,
                y: e.clientY - rect.top
              });
            }
          }}
          onMouseMove={(e) => {
            if (isDraggingGeneral) {
              setGeneralStructurePos({
                x: e.clientX - dragOffset.x,
                y: e.clientY - dragOffset.y
              });
            }
          }}
          onMouseUp={() => setIsDraggingGeneral(false)}
          onMouseLeave={() => setIsDraggingGeneral(false)}
        >
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-bold text-blue-800">荳闊ｬ讒矩</h2>
            <button
              onClick={() => setShowGeneralStructure(false)}
              className="text-blue-600 hover:text-blue-800 text-2xl font-bold leading-none"
            >
              ﾃ・            </button>
          </div>
          <div className="space-y-3 text-gray-800 text-sm">
            <div className="flex bg-white p-2 rounded">
              <span className="font-semibold flex-shrink-0 mr-2 text-blue-600">竭</span>
              <span>・育岼逧・ｼ会ｼ壻ｽ輔ｒ隱ｭ縺ｿ蜿悶ｋ縺ｹ縺阪°</span>
            </div>
            <div className="flex bg-white p-2 rounded">
              <span className="font-semibold flex-shrink-0 mr-2 text-blue-600">竭｡</span>
              <span>・域焔谿ｵ・会ｼ壻ｽ輔ｒ閠・∴繧九％縺ｨ縺ｧ竭繧帝＃謌舌☆繧九％縺ｨ縺ｫ縺､縺ｪ縺後ｋ縺・/span>
            </div>
            <div className="flex bg-white p-2 rounded">
              <span className="font-semibold flex-shrink-0 mr-2 text-blue-600">竭｢</span>
              <span>・育岼逧・↓蟇ｾ縺吶ｋ謇区ｮｵ縺ｮ蜷育炊諤ｧ・会ｼ壺蔵繧定ｪｭ縺ｿ蜿悶ｋ縺溘ａ縺ｫ竭｡繧定・∴繧九％縺ｨ縺梧怏蜉ｹ縺ｪ逅・罰縺ｯ菴輔°</span>
            </div>
          </div>
        </div>
      )}

      <StatusBar 
        slideCount={slides.length}
        currentSlide={currentSlideIndex + 1}
        characterCount={markdown.length}
      />
    </div>
  );
};

// StatusBar is provided by src/components/StatusBar and imported above.

export default MelageEditor;
