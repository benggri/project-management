"use client";

import { useMemo, useRef, type CSSProperties } from "react";
import {
  columnOrderingFeature,
  columnSizingFeature,
  createSortedRowModel,
  flexRender,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
  type Header,
  type OnChangeFn,
  type RowData,
  type SortingState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { restrictToHorizontalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, ArrowUpDown, GripVertical } from "lucide-react";
import { Button, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/shared/ui";
import { useT } from "@/i18n/client";
import { cn } from "cn";
import { buildAnnouncements } from "./announcements";
import { useColumnOrder } from "./column-order";

const features = tableFeatures({
  columnOrderingFeature,
  columnSizingFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  // sortFn 'auto'가 값 형태에 따라 고르는 정렬 함수만 등록한다.
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic, datetime: sortFn_datetime, text: sortFn_text },
});
type GridFeatures = typeof features;

export type DataGridColumnDef<T extends RowData> = ColumnDef<GridFeatures, T, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface DataGridProps<T extends RowData> {
  gridId: string;
  label: string;
  data: T[];
  columns: DataGridColumnDef<T>[];
  getRowId: (row: T) => string;
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
  rowHeight?: number;
  labelledBy?: string;
}

const OVERSCAN = 8;
const VIEWPORT_HEIGHT = 640;

function defLabel<T extends RowData>(def: DataGridColumnDef<T>, id: string): string {
  const meta = def.meta as { label?: string } | undefined;
  return meta?.label ?? (typeof def.header === "string" ? def.header : id);
}

function columnLabel<T extends RowData>(header: Header<GridFeatures, T, unknown>): string {
  return defLabel(header.column.columnDef as DataGridColumnDef<T>, header.column.id);
}

function columnIds<T extends RowData>(columns: DataGridColumnDef<T>[]): string[] {
  return columns.map((c, i) => {
    if (typeof c.id !== "string" || !c.id) {
      if (process.env.NODE_ENV !== "production") {
        throw new Error(`DataGrid: columns[${i}] must have an explicit string \`id\` (used for column order and drag).`);
      }
      return String(i);
    }
    return c.id;
  });
}

function SortIcon({ sorted }: Readonly<{ sorted: false | "asc" | "desc" }>) {
  let Icon = ArrowUpDown;
  if (sorted) Icon = sorted === "asc" ? ArrowUp : ArrowDown;
  return <Icon className="size-3.5" aria-hidden />;
}

const ariaSort = (sorted: false | "asc" | "desc") => {
  if (!sorted) return "none";
  return sorted === "asc" ? "ascending" : "descending";
};

function headZ(isDragging: boolean, pinned: boolean): string {
  if (isDragging) return "z-20 opacity-80";
  return pinned ? "z-10 sm:z-20" : "z-10";
}

function HeaderCell<T extends RowData>({ header, pinned }: Readonly<{
  header: Header<GridFeatures, T, unknown>;
  pinned: boolean;
}>) {
  const { t } = useT();
  const { column } = header;
  const label = columnLabel(header);
  const sortable = column.getCanSort();
  const sorted = column.getIsSorted();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: column.id,
    disabled: pinned,
    attributes: { roleDescription: t("grid.columnRole") },
  });
  const style: CSSProperties = {
    width: header.getSize(),
    transform: CSS.Translate.toString(transform),
    transition,
  };

  return (
    <TableHead
      ref={setNodeRef}
      style={style}
      aria-sort={sortable ? ariaSort(sorted) : undefined}
      className={cn(
        "group/head sticky top-0 h-9 bg-background text-xs font-medium text-muted-foreground",
        pinned && "sm:left-0",
        headZ(isDragging, pinned),
      )}
    >
      <div className="flex items-center gap-1">
        {!pinned && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={t("grid.moveColumn", { label })}
            className="cursor-grab touch-none rounded text-muted-foreground opacity-0 outline-none pointer-coarse:opacity-100 group-hover/head:opacity-100 group-focus-within/head:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <GripVertical className="size-3.5" aria-hidden />
          </button>
        )}
        {sortable ? (
          <button
            type="button"
            onClick={column.getToggleSortingHandler()}
            className="inline-flex items-center gap-1 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {label}
            <SortIcon sorted={sorted} />
          </button>
        ) : (
          label
        )}
      </div>
    </TableHead>
  );
}

export function DataGrid<T extends RowData>({
  gridId,
  label,
  data,
  columns,
  getRowId,
  sorting,
  onSortingChange,
  rowHeight = 44,
  labelledBy,
}: Readonly<DataGridProps<T>>) {
  const translator = useT();
  const { t } = translator;
  const defaults = columnIds(columns);
  const announcements = useMemo(() => {
    const labels = new Map(columns.map((c, i) => [defaults[i], defLabel(c, defaults[i])]));
    return buildAnnouncements((id) => labels.get(id) ?? id, translator);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, defaults.join("\u0000"), translator]);
  const { order, setOrder, reset, isDefault } = useColumnOrder(gridId, defaults);

  // The grid cycles asc -> desc -> none; keep a sort always applied by returning to asc instead.
  const alwaysSorted: OnChangeFn<SortingState> = (updater) => {
    const next = typeof updater === "function" ? updater(sorting) : updater;
    onSortingChange(next.length || !sorting.length ? next : [{ id: sorting[0].id, desc: false }]);
  };

  const table = useTable<GridFeatures, T>({
    features,
    data,
    columns,
    getRowId,
    state: { sorting, columnOrder: order },
    onSortingChange: alwaysSorted,
    enableMultiSort: false,
  });

  const rows = table.getRowModel().rows;
  const scrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: OVERSCAN,
    initialRect: { width: 0, height: VIEWPORT_HEIGHT },
  });
  const items = virtualizer.getVirtualItems();
  const padTop = items.length ? items[0].start : 0;
  const padBottom = items.length ? virtualizer.getTotalSize() - items.at(-1)!.end : 0;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = order.indexOf(String(active.id));
    const to = order.indexOf(String(over.id));
    if (from < 1 || to < 1) return;
    setOrder(arrayMove(order, from, to));
  };

  const headers = table.getHeaderGroups()[0]?.headers ?? [];
  const visibleColumns = headers.length;
  const tableWidth = headers.reduce((sum, h) => sum + h.getSize(), 0);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={t("grid.resetOrderFor", { label })}
          onClick={() => {
            reset();
            scrollRef.current?.focus();
          }}
          disabled={isDefault}
        >
          {t("grid.resetOrder")}
        </Button>
      </div>
      <section
        ref={scrollRef}
        aria-label={label}
        tabIndex={0}
        className="max-h-[min(70vh,640px)] overflow-auto rounded-md border bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
      >
        <DndContext
          id={`grid-${gridId}`}
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToHorizontalAxis]}
          onDragEnd={onDragEnd}
          accessibility={{ announcements, screenReaderInstructions: { draggable: t("grid.instructions") } }}
        >
          <table
            aria-labelledby={labelledBy}
            aria-rowcount={data.length + 1}
            className="w-full table-fixed caption-bottom text-sm"
            style={{ minWidth: tableWidth }}
          >
            <TableHeader>
              <TableRow aria-rowindex={1}>
                <SortableContext items={order.slice(1)} strategy={horizontalListSortingStrategy}>
                  {headers.map((header, i) => (
                    <HeaderCell key={header.id} header={header} pinned={i === 0} />
                  ))}
                </SortableContext>
              </TableRow>
            </TableHeader>
            <TableBody>
              {padTop > 0 && (
                <tr aria-hidden style={{ height: padTop }}>
                  <td colSpan={visibleColumns} className="p-0" />
                </tr>
              )}
              {items.map((item) => {
                const row = rows[item.index];
                return (
                  <TableRow key={row.id} aria-rowindex={item.index + 2} style={{ height: rowHeight }} className="group/row">
                    {row.getAllCells().map((cell, ci) => (
                      <TableCell key={cell.id} className={cn("overflow-hidden py-2.5", ci === 0 && "sm:sticky sm:left-0 sm:z-[1] bg-card group-hover/row:bg-[color-mix(in_oklab,var(--card),var(--muted)_50%)]")}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
              {padBottom > 0 && (
                <tr aria-hidden style={{ height: padBottom }}>
                  <td colSpan={visibleColumns} className="p-0" />
                </tr>
              )}
            </TableBody>
          </table>
        </DndContext>
      </section>
    </div>
  );
}
