import Database from 'better-sqlite3';
import * as fs from 'fs';
import * as path from 'path';

const dbPath = path.resolve(process.cwd(), 'data/tracker.db');
const db = new Database(dbPath, { readonly: true });

interface TableRow {
  name: string;
}

interface ColumnInfo {
  name: string;
  type: string;
  notnull: number;
  pk: number;
}

interface ForeignKeyInfo {
  table: string;
  from: string;
  to: string;
}

const tables = db
  .prepare(
    `SELECT name FROM sqlite_master 
     WHERE type='table' 
       AND name NOT LIKE 'sqlite_%' 
       AND name NOT LIKE '__drizzle%'`,
  )
  .all() as TableRow[];

const lines: string[] = [
  '@startuml',
  'title C4 Level 4 (Code) - SQLite Physical ERD',
  'hide circle',
  'skinparam linetype ortho',
  '',
];

const fkRelations: string[] = [];

for (const { name } of tables) {
  const columns = db
    .prepare(`PRAGMA table_info(${name})`)
    .all() as ColumnInfo[];
  const fks = db
    .prepare(`PRAGMA foreign_key_list(${name})`)
    .all() as ForeignKeyInfo[];
  const fkColumns = new Set(fks.map((fk) => fk.from));

  lines.push(`entity "${name}" as ${name} {`);

  for (const col of columns.filter((c) => c.pk > 0)) {
    lines.push(`  * ${col.name} : ${col.type || 'TEXT'} <<PK>>`);
  }
  lines.push('  --');

  for (const col of columns.filter((c) => c.pk === 0)) {
    const req = col.notnull ? '*' : ' ';
    const fkTag = fkColumns.has(col.name) ? ' <<FK>>' : '';
    lines.push(`  ${req} ${col.name} : ${col.type || 'TEXT'}${fkTag}`);
  }

  lines.push('}', '');

  for (const fk of fks) {
    fkRelations.push(`${name} }o--|| ${fk.table} : "${fk.from} -> ${fk.to}"`);
  }
}

lines.push(...fkRelations, '', '@enduml');

const outPath = path.resolve(process.cwd(), 'docs/c4-level4-erd.puml');
fs.writeFileSync(outPath, lines.join('\n'), 'utf-8');
console.log(`Physical ERD successfully created at: ${outPath}`);
