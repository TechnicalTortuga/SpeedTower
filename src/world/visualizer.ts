import { BlockType } from './block_types';

/** Single-character symbols keep the preview narrow enough for a console. */
const SYMBOL_MAP: Record<BlockType, string> = {
  [BlockType.AIR]: ' ',
  [BlockType.SOLID]: '█',
  [BlockType.RAMP_UP_RIGHT]: '↗',
  [BlockType.RAMP_UP_LEFT]: '↖',
  [BlockType.STAIRS_RIGHT]: '⌗',
  [BlockType.STAIRS_LEFT]: '⌗',
  [BlockType.ONE_WAY_PLATFORM]: '═',
  [BlockType.HAZARD_SPIKE]: '▲',
  [BlockType.BOUNCE_PAD]: '■',
  [BlockType.CRUMBLE_PLATFORM]: '░',
  [BlockType.VINES]: '~',
  [BlockType.CHEST]: '▣',
  [BlockType.PORTAL_START]: 'S',
  [BlockType.PORTAL_EXIT]: 'E',
  [BlockType.TORCH]: 'T',
};

/** Higher-priority blocks survive horizontal compression. */
const DISPLAY_PRIORITY: Record<BlockType, number> = {
  [BlockType.AIR]: 0,
  [BlockType.SOLID]: 1,
  [BlockType.RAMP_UP_RIGHT]: 2,
  [BlockType.RAMP_UP_LEFT]: 2,
  [BlockType.STAIRS_RIGHT]: 2,
  [BlockType.STAIRS_LEFT]: 2,
  [BlockType.CRUMBLE_PLATFORM]: 2,
  [BlockType.ONE_WAY_PLATFORM]: 3,
  [BlockType.VINES]: 3,
  [BlockType.BOUNCE_PAD]: 4,
  [BlockType.CHEST]: 5,
  [BlockType.PORTAL_START]: 6,
  [BlockType.PORTAL_EXIT]: 6,
  [BlockType.TORCH]: 1,
  [BlockType.HAZARD_SPIKE]: 7,
};

/** Maximum rendered columns; wider grids are compacted rather than wrapped. */
export const PREVIEW_MAX_COLUMNS = 80;

interface PreviewGrid {
  rows: BlockType[][];
  sourceColumns: number;
  displayedColumns: number;
}

/** Renders an arbitrary 2D slice (width x height) as a compact ASCII string. */
export function render2DGrid(
  grid: BlockType[][],
  maxColumns: number = PREVIEW_MAX_COLUMNS
): string {
  const preview = compactGrid(grid, maxColumns);
  if (preview.rows.length === 0 || preview.displayedColumns === 0) return '';

  const lines: string[] = [];
  if (preview.sourceColumns === preview.displayedColumns) {
    lines.push(`    Columns: ${preview.sourceColumns} (1 char per block)`);
  } else {
    const ratio = (preview.sourceColumns / preview.displayedColumns).toFixed(2);
    lines.push(
      `    Columns: ${preview.sourceColumns} → ${preview.displayedColumns} (${ratio} blocks/char)`
    );
  }

  lines.push(`    ┌${'─'.repeat(preview.displayedColumns)}┐ (wrapping seam)`);

  // Render from top down so ceiling is top and ground is bottom.
  for (let y = preview.rows.length - 1; y >= 0; y -= 1) {
    const row = preview.rows[y] ?? [];
    const yLabel = y.toString().padStart(3, ' ');
    const rowStr = row.map((type) => SYMBOL_MAP[type] ?? '?').join('');
    lines.push(`${yLabel} │${rowStr}│`);
  }

  lines.push(`    └${'─'.repeat(preview.displayedColumns)}┘`);

  const ruler = '     ' +
    Array.from(
      { length: preview.displayedColumns },
      (_, column) => (column % 10 === 0 ? '┬' : '─')
    ).join('');
  lines.push(ruler);

  let labels = '     ';
  for (let column = 0; column < preview.displayedColumns; column += 10) {
    labels += column.toString().padEnd(10, ' ');
  }
  lines.push(labels.trimEnd());

  return lines.join('\n');
}

/** Logs a full stage or chunk directly to the browser or terminal. */
export function printLevelPreview(grid: BlockType[][], title: string = 'Level Preview'): void {
  console.log(`\n=== ${title} ===`);
  console.log(render2DGrid(grid));
  console.log('Legend: [█] Solid  [▲] Spike  [═] One-Way  [~] Vine  [■] Bounce  [E] Exit\n');
}

function compactGrid(grid: BlockType[][], maxColumns: number): PreviewGrid {
  const sourceColumns = grid[0]?.length ?? 0;
  const displayedColumns = Math.min(sourceColumns, Math.max(1, maxColumns));

  if (displayedColumns === 0 || sourceColumns === 0) {
    return { rows: [], sourceColumns, displayedColumns };
  }

  const rows = grid.map((row) => {
    const compactRow: BlockType[] = [];

    for (let display = 0; display < displayedColumns; display += 1) {
      const start = Math.floor((display * sourceColumns) / displayedColumns);
      const end = Math.max(
        start + 1,
        Math.floor(((display + 1) * sourceColumns) / displayedColumns)
      );

      let chosen = BlockType.AIR;
      let bestPriority = -1;
      for (let column = start; column < end; column += 1) {
        const type = row[column] ?? BlockType.AIR;
        const priority = DISPLAY_PRIORITY[type] ?? 0;
        if (priority > bestPriority) {
          bestPriority = priority;
          chosen = type;
        }
      }
      compactRow.push(chosen);
    }

    return compactRow;
  });

  return { rows, sourceColumns, displayedColumns };
}
