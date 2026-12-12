// ─── The 0066 case-taking schema, built once and shared ─────────────────────
//
// Extracted so the store harness and the concurrency harness build the SAME
// schema. They were going to be two copies of a 25-line migration list, and
// a list like that drifts: one harness gains a migration, the other keeps
// proving something about a shape Production no longer has.
//
// Every comment below is the original's, including the two that record what
// went wrong the first time this was assembled.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  MIGRATIONS, SCAFFOLD, SHIM, PRODUCTION_RLS, FIXTURES, strip,
  ADMIN, CLIENT, PT, CASE_T,
} from './chainSchema.mjs'

/**
 * @param psql  the one-shot runner from chainSchema
 * @returns the psql result, so the caller decides what a failure means
 */
export function caseTakingSchemaSteps() {
  return [
  'drop schema if exists public cascade; drop schema if exists auth cascade; create schema public;',
  readFileSync(SCAFFOLD, 'utf8'),
  SHIM,
  // The scaffold's simplified copy must go, or 0066 cannot create the real one.
  'drop table if exists public.case_taking_answers cascade;',
  'drop table if exists public.case_taking_sessions cascade;',
  strip(join(MIGRATIONS, '0066_case_taking_persistence.sql')),
  // 0070 adds the four signing provenance columns AND the trigger that derives
  // them; it depends on 0069, which it reads. Omitting them cost four checks
  // in the first run of this harness: every signing test failed on "column
  // override_active_at_signing does not exist", and the two immutability tests
  // after them then PASSED a no-op, because the signature they assumed had
  // never landed.
  // 0069 is NOT applied: it recreates a testing_mode policy the scaffold
  // already has, and fails on the duplicate. 0070 only needs testing_mode
  // and client_cases.is_test_data to exist, and the scaffold supplies both,
  // so the trigger under test reads the same inputs it reads in Production.
  strip(join(MIGRATIONS, '0070_signature_provenance.sql')),
  strip(join(MIGRATIONS, '0071_effective_test_authority.sql')),
  strip(join(MIGRATIONS, '0072_non_clinical_contributor.sql')),
  strip(join(MIGRATIONS, '0073_authority_withdrawal_serialisation.sql')),
  PRODUCTION_RLS,
  // 0066 created its tables after the scaffold's grants ran, so they have
  // none. Without these every check below fails on "permission denied" — a
  // refusal for the wrong reason, which proves nothing. That exact fault
  // produced four false passes in the 0076 harness earlier this release.
  `grant usage on schema public to authenticated, service_role;
   grant select, insert, update, delete on public.case_taking_sessions,
     public.case_taking_answers to authenticated, service_role;`,
  FIXTURES,
  // ── Make PT a clinically-roled, linked, consented Lead ──
  // As the superuser, so RLS does not apply: this is fixture construction, not
  // a behaviour under test. Order matters — the care-link trigger refuses an
  // ineligible practitioner, so eligibility comes first.
  `update public.test_eligibility set eligible = true, blockers = '{}'
     where practitioner_id = '${PT}';
   insert into public.client_practitioner_links (client_id, practitioner_id)
     values ('${CLIENT}','${PT}') on conflict do nothing;
   insert into public.case_team_roles (case_id, practitioner_id, team_role, assigned_by)
     values ('${CASE_T}','${PT}','lead','${ADMIN}') on conflict do nothing;
   insert into public.consent_records
     (profile_id, consent_type, consented, context_practitioner_id)
     values ('${CLIENT}','practitioner_access', true, '${PT}');`,
  ]
}

export async function buildCaseTakingSchema(psql) {
  return psql(caseTakingSchemaSteps().join('\n'))
}
