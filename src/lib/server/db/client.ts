import { createClient } from '@supabase/supabase-js';
import type { Database } from './schema';
import { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } from '$app/env/private';

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
	console.warn('Supabase credentials not configured. Database features will be unavailable.');
}

export const supabase = createClient<Database>(
	SUPABASE_URL ?? '',
	SUPABASE_SERVICE_ROLE_KEY ?? '',
	{
		auth: {
			autoRefreshToken: false,
			persistSession: false
		}
	}
);
