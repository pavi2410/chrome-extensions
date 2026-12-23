import type { Rule } from 'turndown';

// Replaces the cell rule in @truto/turndown-plugin-gfm, which doubles every backslash
// and so turns an escaped pipe back into a column separator
export const tableCell: Rule = {
  filter: ['th', 'td'],
  replacement(content, node) {
    const cell = node as HTMLTableCellElement;
    const text = content.trim().replace(/\s+/g, ' ').replace(/\|/g, '\\|');
    const start = cell.previousElementSibling ? '' : '|';
    return `${start} ${text} |` + ' |'.repeat(Math.max(cell.colSpan || 1, 1) - 1);
  },
};
