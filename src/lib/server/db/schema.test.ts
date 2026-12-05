import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TABLES } from './schema';

/**
 * `schema.ts` is the database as TypeScript; `migration.sql` is the database.
 * This reads the second and compares it with the first, so neither can move
 * without the other — a column added to the migration and not to the types,
 * or the other way round, fails here.
 */

interface Parsed {
	kind: 'number' | 'string' | 'json';
	nullable: boolean;
	defaulted: boolean;
}

const sql = readFileSync(join(import.meta.dirname, 'migration.sql'), 'utf8')
	.split('\n')
	.map((line) => line.replace(/--.*$/, ''))
	.join('\n');

function kindOf(type: string): Parsed['kind'] {
	const t = type.toUpperCase();
	if (/^(SERIAL|INTEGER|BIGINT|NUMERIC|SMALLINT|REAL|DOUBLE)/.test(t)) return 'number';
	if (/^(VARCHAR|TEXT|DATE|TIMESTAMPTZ|TIMESTAMP|UUID)/.test(t)) return 'string';
	if (/^JSONB?/.test(t)) return 'json';
	throw new Error(`schema.test.ts does not know the SQL type ${type}; teach kindOf`);
}

function parseColumn(definition: string): [string, Parsed] | null {
	const match = /^\s*([a-z_][a-z0-9_]*)\s+([A-Z]+(?:\s*\([^)]*\))?)(.*)$/s.exec(definition);
	if (!match) return null;
	const [, name, type, rest] = match;
	if (['unique', 'primary', 'constraint', 'check', 'foreign'].includes(name)) return null;
	const upper = `${type} ${rest}`.toUpperCase();
	return [
		name,
		{
			kind: kindOf(type),
			nullable: !/NOT NULL|PRIMARY KEY/.test(upper),
			defaulted: /SERIAL|DEFAULT/.test(upper)
		}
	];
}

/** Split on commas that are not inside parentheses: `NUMERIC(6, 4)` is one column. */
function splitTopLevel(body: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let current = '';
	for (const ch of body) {
		if (ch === '(') depth++;
		if (ch === ')') depth--;
		if (ch === ',' && depth === 0) {
			parts.push(current);
			current = '';
		} else current += ch;
	}
	if (current.trim()) parts.push(current);
	return parts;
}

function parseMigration(): Record<string, Record<string, Parsed>> {
	const tables: Record<string, Record<string, Parsed>> = {};

	for (const [, name, body] of sql.matchAll(
		/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\n\);/g
	)) {
		tables[name] = {};
		for (const part of splitTopLevel(body)) {
			const column = parseColumn(part.trim());
			if (column) tables[name][column[0]] = column[1];
		}
	}

	for (const [, name, body] of sql.matchAll(/ALTER TABLE (\w+)\s+(ADD COLUMN[\s\S]*?);/g)) {
		for (const part of splitTopLevel(body)) {
			const definition = part.trim().replace(/^ADD COLUMN IF NOT EXISTS\s+/, '');
			const column = parseColumn(definition);
			if (column) tables[name][column[0]] = column[1];
		}
	}

	if (/DROP COLUMN|RENAME COLUMN|ALTER COLUMN/i.test(sql)) {
		throw new Error('migration.sql changes a column in place; teach schema.test.ts to follow it');
	}
	return tables;
}

describe('schema.ts against migration.sql', () => {
	const migrated = parseMigration();

	it('names the same tables', () => {
		expect(Object.keys(TABLES).sort()).toEqual(Object.keys(migrated).sort());
	});

	it.each(Object.keys(TABLES))('%s has the same columns, nullability and defaults', (table) => {
		expect(TABLES[table as keyof typeof TABLES]).toEqual(migrated[table]);
	});
});
