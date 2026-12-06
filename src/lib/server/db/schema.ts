/**
 * The database as `migration.sql` builds it, as TypeScript, so the client is
 * typed (`createClient<Database>`) and a column name or a row shape that
 * does not match the tables fails `bun run check`.
 *
 * Until this, the client was untyped: `.eq('user_id', …)`, `.select('…')`
 * and every row were unchecked strings and `any`, and the DAOs' own
 * interfaces said what a row held without anything holding them to it.
 *
 * Written by hand rather than by `supabase gen types`, because generating
 * needs a connection to the database and the type would then describe
 * whichever database it was generated from, not the migration in this
 * repository. `schema.test.ts` holds the two together: it parses
 * `migration.sql` and fails on any table, column, nullability or default
 * that differs from {@link TABLES}. A migration that adds a column adds it
 * here in the same commit (agents.md §9, Touching the database).
 */

/** How PostgREST hands a column back over JSON. */
type Kind = 'number' | 'string' | 'json';

interface Column {
	kind: Kind;
	/** No `NOT NULL` (and not a primary key): a row may hold `null`. */
	nullable: boolean;
	/** `SERIAL` or a `DEFAULT`: an insert may leave it out. */
	defaulted: boolean;
}

/** Literal types throughout, so the row types below can be read off them. */
function column<K extends Kind, N extends boolean, D extends boolean>(
	kind: K,
	nullable: N,
	defaulted: D
): { kind: K; nullable: N; defaulted: D } {
	return { kind, nullable, defaulted };
}
const col = <K extends Kind>(kind: K) => column(kind, false, false);
const serial = () => column('number', false, true);
const optional = <K extends Kind>(kind: K) => column(kind, true, false);
const stamped = () => column('string', true, true);

export const TABLES = {
	prediction_history: {
		id: serial(),
		user_id: col('number'),
		predicted_time: col('string'),
		predicted_pace: col('string'),
		recorded_at: col('string'),
		created_at: stamped(),
		predicted_time_10k: optional('string'),
		predicted_pace_10k: optional('string'),
		derived_time_10k: optional('string'),
		derived_pace_10k: optional('string'),
		predicted_time_5k: optional('string'),
		predicted_time_half: optional('string'),
		predicted_time_marathon: optional('string'),
		riegel_exponent: optional('number'),
		riegel_level: optional('number'),
		riegel_source: optional('string')
	},
	goal_history: {
		id: serial(),
		user_id: col('number'),
		goal_name: col('string'),
		distance: col('string'),
		goal_time: col('string'),
		goal_pace: col('string'),
		final_predicted_time: optional('string'),
		final_predicted_pace: optional('string'),
		start_date: col('string'),
		end_date: col('string'),
		archived_at: stamped(),
		result_time: optional('string'),
		result_pace: optional('string'),
		result_distance: optional('string')
	},
	news_read_state: {
		user_id: col('number'),
		last_seen_id: col('number'),
		last_seen_created_at: col('number'),
		updated_at: stamped()
	},
	chat_read_state: {
		user_id: col('number'),
		thread_id: col('number'),
		last_seen_message_id: col('number'),
		updated_at: stamped()
	},
	goal_share: {
		id: serial(),
		user_id: col('number'),
		goal_id: col('number'),
		token: col('string'),
		title: optional('string'),
		display_name: optional('string'),
		snapshot: optional('json'),
		snapshot_at: optional('string'),
		revoked_at: optional('string'),
		created_at: stamped()
	}
} as const satisfies Record<string, Record<string, Column>>;

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type TsOf<K extends Kind> = K extends 'number' ? number : K extends 'string' ? string : Json;
type Value<C extends Column> = C['nullable'] extends true
	? TsOf<C['kind']> | null
	: TsOf<C['kind']>;

type Row<T extends Record<string, Column>> = { [K in keyof T]: Value<T[K]> };
type Insert<T extends Record<string, Column>> = {
	[
		K in keyof T as T[K]['defaulted'] extends true
			? never
			: T[K]['nullable'] extends true
				? never
				: K
	]: Value<T[K]>;
} & {
	[
		K in keyof T as T[K]['defaulted'] extends true ? K : T[K]['nullable'] extends true ? K : never
	]?: Value<T[K]>;
};

type Tables = {
	[Name in keyof typeof TABLES]: {
		Row: Row<(typeof TABLES)[Name]>;
		Insert: Insert<(typeof TABLES)[Name]>;
		Update: Partial<Row<(typeof TABLES)[Name]>>;
		Relationships: [];
	};
};

/** The shape `createClient<Database>` expects. */
export interface Database {
	public: {
		Tables: Tables;
		Views: { [_ in never]: never };
		Functions: { [_ in never]: never };
		Enums: { [_ in never]: never };
		CompositeTypes: { [_ in never]: never };
	};
}

export type TableRow<Name extends keyof typeof TABLES> = Tables[Name]['Row'];
