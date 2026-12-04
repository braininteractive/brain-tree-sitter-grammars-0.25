import { useMemo, useState, type ReactNode } from 'react';

export interface ColumnDef<Row> {
  key: Extract<keyof Row, string>;
  header: string;
  width?: number;
  sortable?: boolean;
  render?: (value: Row[keyof Row], row: Row) => ReactNode;
}

type SortState<Row> = { key: keyof Row; direction: 'asc' | 'desc' } | null;

interface DataTableProps<Row extends { id: string | number }> {
  rows: readonly Row[];
  columns: readonly ColumnDef<Row>[];
  emptyMessage?: ReactNode;
  onRowClick?(row: Row): void;
}

export function DataTable<Row extends { id: string | number }>({
  rows,
  columns,
  emptyMessage = 'No data',
  onRowClick,
}: DataTableProps<Row>) {
  const [sort, setSort] = useState<SortState<Row>>(null);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const factor = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => (a[sort.key] > b[sort.key] ? factor : a[sort.key] < b[sort.key] ? -factor : 0));
  }, [rows, sort]);

  const toggleSort = (key: keyof Row) =>
    setSort((prev) =>
      prev?.key === key ? (prev.direction === 'asc' ? { key, direction: 'desc' } : null) : { key, direction: 'asc' },
    );

  if (sorted.length === 0) {
    return <p className="empty">{emptyMessage}</p>;
  }

  return (
    <table>
      <thead>
        <tr>
          {columns.map((column) => (
            <th
              key={column.key}
              style={{ width: column.width }}
              aria-sort={sort?.key === column.key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
              onClick={column.sortable ? () => toggleSort(column.key) : undefined}
            >
              {column.header}
              {sort?.key === column.key && (sort.direction === 'asc' ? ' ▲' : ' ▼')}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sorted.map((row) => (
          <tr key={row.id} onClick={onRowClick && (() => onRowClick(row))}>
            {columns.map((column) => (
              <td key={column.key}>{column.render ? column.render(row[column.key], row) : String(row[column.key])}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type User = { id: number; name: string; email: string; createdAt: Date; admin: boolean };

const userColumns = [
  { key: 'name', header: 'Name', sortable: true },
  { key: 'email', header: 'Email', render: (value) => <a href={`mailto:${String(value)}`}>{String(value)}</a> },
  { key: 'createdAt', header: 'Joined', render: (value) => (value as Date).toLocaleDateString() },
  { key: 'admin', header: 'Role', width: 80, render: (_, row) => (row.admin ? 'Admin' : 'Member') },
] as const satisfies readonly ColumnDef<User>[];

export function UsersPage({ users }: { users: User[] }) {
  return <DataTable<User> rows={users} columns={userColumns} onRowClick={(u) => console.log(u.id)} />;
}
