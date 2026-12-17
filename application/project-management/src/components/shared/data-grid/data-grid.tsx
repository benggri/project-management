"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import { flexRender, type OnChangeFn, type RowData, type SortingState } from "@tanstack/react-table";
import {
  getCoreRowModel,
  getSortedRowModel,
  useLegacyTable,
  type LegacyColumnDef,
  type LegacyHeader,
} from "@tanstack/react-table/legacy";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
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
import { cn } from "cn";
import { useColumnOrder } from "./column-order";

export type DataGridColumnDef<T extends RowData> = LegacyColumnDef<T, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface DataGridProps<T extends RowData> {
  gridId: string;
  label: string;
  data: T[];
  columns: DataGridColumnDef<T>[];
  getRowId: (row: T) => string;
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
  rowHeight?: number;
  toolbarEnd?: ReactNode;
}

const OVERSCAN = 8;
const VIEWPORT_HEIGHT = 640;

function columnLabel<T extends RowData>(header: LegacyHeader<T, unknown>): string {
  const def = header.column.columnDef;
  const meta = def.meta as { label?: string } | undefined;
  return meta?.label ?? (typeof def.header === "string" ? def.header : header.column.id);
}

function HeaderCell<T extends RowData>({ header, pinned }: { header: LegacyHeader<T, unknown>; pinned: boolean }) {
  const { column } = header;
  const label = columnLabel(header);
  const sortable = column.getCanSort();
  const sorted = column.getIsSorted();
  const Icon = !sorted ? ArrowUpDown : sorted === "asc" ? ArrowUp : ArrowDown;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: column.id,
    disabled: pinned,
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
      aria-sort={sortable ? (!sorted ? "none" : sorted === "asc" ? "ascending" : "descending") : undefined}
      className={cn("sticky top-0 bg-background", isDragging ? "z-20 opacity-80" : "z-10")}
    >
      <div className="flex items-center gap-1">
        {!pinned && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`열 이동: ${label}`}
            className="cursor-grab touch-none rounded text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <GripVertical className="size-3.5" aria-hidden />
          </button>
        )}
        {sortable ? (
          <button
            type="button"
            onClick={column.getToggleSortingHandler()}
            className="inline-flex items-center gap-1 rounded outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {label}
            <Icon className="size-3.5" aria-hidden />
          </button>
        ) : (
          label
        )}
      </div>
    </TableHead>
  );
}

const announcements: Announcements = {
  onDragStart: ({ active }) => `열 ${active.id}을(를) 집었습니다.`,
  onDragOver: ({ active, over }) => (over ? `열 ${active.id}이(가) ${over.id} 위로 이동했습니다.` : undefined),
  onDragEnd: ({ active, over }) =>
    over ? `열 ${active.id}을(를) ${over.id} 위치로 옮겼습니다.` : `열 ${active.id}의 이동을 취소했습니다.`,
  onDragCancel: ({ active }) => `열 ${active.id}의 이동을 취소했습니다.`,
};

const screenReaderInstructions = {
  draggable:
    "스페이스바로 열을 집고 좌우 화살표로 이동한 뒤 스페이스바로 놓습니다. Esc 키로 취소할 수 있습니다.",
};

export function DataGrid<T extends RowData>({
  gridId,
  label,
  data,
  columns,
  getRowId,
  sorting,
  onSortingChange,
  rowHeight = 44,
  toolbarEnd,
}: DataGridProps<T>) {
  const defaults = columns.map((c) => c.id as string);
  const { order, setOrder, reset, isDefault } = useColumnOrder(gridId, defaults);

  const table = useLegacyTable<T>({
    data,
    columns,
    getRowId,
    state: { sorting, columnOrder: order },
    onSortingChange,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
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
  const padBottom = items.length ? virtualizer.getTotalSize() - items[items.length - 1].end : 0;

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
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm text-muted-foreground">{toolbarEnd}</div>
        <Button type="button" variant="outline" size="sm" onClick={reset} disabled={isDefault}>
          열 순서 초기화
        </Button>
      </div>
      <div
        ref={scrollRef}
        role="region"
        aria-label={label}
        tabIndex={0}
        className="max-h-[min(70vh,640px)] overflow-auto rounded-md border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <DndContext
          id={`grid-${gridId}`}
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToHorizontalAxis]}
          onDragEnd={onDragEnd}
          accessibility={{ announcements, screenReaderInstructions }}
        >
          <table
            aria-label={label}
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
                  <TableRow key={row.id} aria-rowindex={item.index + 2} style={{ height: rowHeight }}>
                    {row.getAllCells().map((cell) => (
                      <TableCell key={cell.id} className="overflow-hidden">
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
      </div>
    </div>
  );
}
