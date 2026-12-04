// GET /api/endorsement-pdf?id=<application uuid>   -> one candidate packet PDF
// GET /api/endorsement-pdf?all=open                -> combined packet of all open applications
//
// Auth: Authorization: Bearer <supabase access token>; RLS + has_permission('endorsements','read') gate the data.
// Requires: npm i @react-pdf/renderer   Runtime: nodejs (not edge).
import React from 'react';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../../../lib/supabase-public.mjs';
import { answersFor } from '../../../lib/endorsement-answers.mjs';
import { raceLabel, countyLabel, submittedByLabel, cycleYearOf, daysInStage, isPastCycle } from '../../../lib/endorsement-race.mjs';
import { resultBadge } from '../../../lib/endorsement-results.mjs';
import { renderToBuffer, Document, Page, Text, View, Image, StyleSheet } from '@react-pdf/renderer';

export const runtime = 'nodejs';

const NAVY = '#0F2233', BLUE = '#73D7EE', LINE = '#D8E2EA', MUTED = '#5B6B77';

const s = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 48, paddingHorizontal: 44, fontSize: 9.5, color: '#10202E', fontFamily: 'Helvetica' },
  cover: { backgroundColor: NAVY, color: '#FFFFFF', margin: -44, marginTop: -40, padding: 44, paddingBottom: 22, marginBottom: 18, flexDirection: 'row', alignItems: 'center', gap: 16 },
  coverText: { flexGrow: 1, flexShrink: 1 },
  headshot: { width: 64, height: 64, borderRadius: 6, objectFit: 'cover', flexShrink: 0 },
  kicker: { fontSize: 8, letterSpacing: 2, color: BLUE, marginBottom: 6, textTransform: 'uppercase' },
  h1: { fontSize: 20, fontFamily: 'Helvetica-Bold' },
  sub: { fontSize: 10, marginTop: 4, color: '#D9E6EE' },
  h2: { fontSize: 12, fontFamily: 'Helvetica-Bold', color: NAVY, marginTop: 14, marginBottom: 6, paddingBottom: 3, borderBottomWidth: 1.5, borderBottomColor: BLUE },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '50%', marginBottom: 5 },
  lbl: { fontSize: 7.5, color: MUTED, textTransform: 'uppercase', letterSpacing: 0.5 },
  val: { fontSize: 9.5 },
  q: { fontFamily: 'Helvetica-Bold', marginTop: 7 },
  a: { marginTop: 2, lineHeight: 1.45 },
  ans: { fontFamily: 'Helvetica-Bold' },
  tallyRow: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  tallyBox: { flexGrow: 1, borderWidth: 1, borderColor: LINE, borderRadius: 4, padding: 8, textAlign: 'center' },
  review: { borderBottomWidth: 0.5, borderBottomColor: LINE, paddingVertical: 4, flexDirection: 'row', justifyContent: 'space-between' },
  foot: { position: 'absolute', bottom: 20, left: 44, right: 44, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: MUTED },
});

// Votes are endorse / decline / abstain, matching the endorsement_reviews
// CHECK and the admin vote bar. Keep the three in step: the packet is the
// record the board signs off on.
const label = (k) => ({ endorse: 'Endorse', decline: 'Decline', abstain: 'Abstain' }[k] || k);
const yn = (v) => v === true ? 'Yes' : v === false ? 'No' : '—';
const dt = (v) => v ? new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

function Packet({ app, questions, reviews, activity, photo }) {
  // Shared with the admin candidate page so the packet the board signs off on
  // and the screen they voted from can never show different answers.
  const qa = answersFor(app, questions).map(a => ({
    prompt: a.prompt,
    value: a.isBool ? yn(a.boolValue) : a.value,
    explanation: a.explanation,
  }));

  const buckets = { endorse: 0, decline: 0, abstain: 0 };
  for (const r of reviews) {
    if (r.vote === 'endorse') buckets.endorse++;
    else if (r.vote === 'decline') buckets.decline++;
    else buckets.abstain++;
  }

  return (
    <Page size="LETTER" style={s.page} wrap>
      <View style={s.cover}>
        <View style={s.coverText}>
          <Text style={s.kicker}>Ohio Pride PAC · Endorsement File</Text>
          <Text style={s.h1}>{app.candidate_name || [app.first_name, app.last_name].filter(Boolean).join(' ')}</Text>
          <Text style={s.sub}>{raceLabel(app, '  ·  ', { includeParty: true })}</Text>
          <Text style={{ ...s.sub, marginTop: 6 }}>
            Status: {(app.status || 'submitted').replace(/_/g, ' ')}
            {daysInStage(app) != null ? ` (${daysInStage(app)} days)` : ''}
            {'   ·   '}Submitted {dt(app.created_at)}
          </Text>
        </View>
        {photo ? <Image src={photo} style={s.headshot} /> : null}
      </View>

      <Text style={s.h2}>Candidate</Text>
      <View style={s.grid}>
        {[['Pronouns', app.pronouns], ['Out', app.is_out], ['Incumbent', yn(app.is_incumbent)], ['Current office', app.current_office],
          ['County', countyLabel(app.county)], ['Election cycle', cycleYearOf(app)],
          ['Result', app.status === 'endorsed' && app.result ? resultBadge(app) : null],
          ['Committee', app.committee_name], ['Treasurer', app.treasurer_name], ['Email', app.email], ['Phone', app.phone],
          ['Website', app.website], ['Path', app.endorsement_path], ['Office category', app.office_category],
          ['Special election', yn(app.is_special_election)],
          ['Submitted by', submittedByLabel(app)],
          ['Submitter email', app.submitted_by_kind && app.submitted_by_kind !== 'candidate' ? app.submitted_by_email : null]]
          .filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== '—')
          .map(([l, v]) => (
            <View key={l} style={s.cell}><Text style={s.lbl}>{l}</Text><Text style={s.val}>{String(v)}</Text></View>
          ))}
      </View>
      {app.bio ? (<><Text style={s.h2}>Bio</Text><Text style={s.a}>{app.bio}</Text></>) : null}

      <Text style={s.h2}>Questionnaire</Text>
      {qa.length ? qa.map((x, i) => (
        <View key={i} wrap={false}>
          <Text style={s.q}>{x.prompt}</Text>
          {x.value ? <Text style={s.a}><Text style={s.ans}>{x.value}</Text>{x.explanation ? ` — ${x.explanation}` : ''}</Text>
                   : <Text style={s.a}>{x.explanation}</Text>}
        </View>
      )) : <Text style={s.a}>No questionnaire responses on file.</Text>}
      {app.conflicts_disclosure ? (<><Text style={s.h2}>Disclosures</Text><Text style={s.a}>{app.conflicts_disclosure}</Text></>) : null}

      <Text style={s.h2}>Board review</Text>
      <View style={s.tallyRow}>
        <View style={s.tallyBox}><Text style={{ fontSize: 14, fontFamily: 'Helvetica-Bold' }}>{buckets.endorse}</Text><Text style={s.lbl}>Endorse</Text></View>
        <View style={s.tallyBox}><Text style={{ fontSize: 14, fontFamily: 'Helvetica-Bold' }}>{buckets.decline}</Text><Text style={s.lbl}>Decline</Text></View>
        <View style={s.tallyBox}><Text style={{ fontSize: 14, fontFamily: 'Helvetica-Bold' }}>{buckets.abstain}</Text><Text style={s.lbl}>Abstain</Text></View>
      </View>
      {reviews.map(r => (
        <View key={r.id} style={s.review}>
          <Text>{r.reviewer_name || r.reviewer_email}</Text>
          <Text style={{ fontFamily: 'Helvetica-Bold' }}>{label(r.vote)}{r.recommendation ? `  ·  ${r.recommendation}` : ''}</Text>
        </View>
      ))}
      {!reviews.length && <Text style={s.a}>No votes recorded yet.</Text>}

      {activity.length ? (<>
        <Text style={s.h2}>Activity</Text>
        {activity.slice(0, 14).map(a => (
          <Text key={a.id} style={{ marginBottom: 2 }}>{dt(a.created_at)} — {a.summary || a.event_type}</Text>
        ))}
      </>) : null}

      <View style={s.foot} fixed>
        <Text>Internal — Ohio Pride PAC endorsement file. Not for distribution.</Text>
        <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
      </View>
    </Page>
  );
}

export async function GET(req) {
  const auth = (req.headers.get('authorization') || '').match(/^Bearer (.+)$/i);
  if (!auth) return new Response(JSON.stringify({ ok: false, error: 'missing_bearer' }), { status: 401 });

  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${auth[1]}` } },
  });
  const { data: allowed } = await sb.rpc('has_permission', { p_module: 'endorsements', p_action: 'read' });
  if (!allowed) return new Response(JSON.stringify({ ok: false, error: 'forbidden' }), { status: 403 });

  const url = new URL(req.url);
  const id = url.searchParams.get('id');
  const all = url.searchParams.get('all');

  let apps = [];
  if (id) {
    const { data, error } = await sb.from('endorsement_applications').select('*').eq('id', id).limit(1);
    if (error || !data?.length) return new Response(JSON.stringify({ ok: false, error: 'not_found' }), { status: 404 });
    apps = data;
  } else if (all === 'open') {
    const { data } = await sb.from('endorsement_applications').select('*')
      .in('status', ['submitted', 'under_review']).order('created_at');
    // An undecided application from an election that is already over is not
    // on the board's agenda; it sits under Not endorsed in the queue.
    apps = (data || []).filter(a => !isPastCycle(a));
  } else {
    return new Response(JSON.stringify({ ok: false, error: 'pass ?id=<uuid> or ?all=open' }), { status: 400 });
  }

  const ids = apps.map(a => a.id);
  const [qRes, rRes, aRes] = await Promise.all([
    sb.from('endorsement_questions').select('*'),
    sb.from('endorsement_reviews').select('*').in('application_id', ids),
    sb.from('endorsement_activity').select('*').in('application_id', ids).order('created_at', { ascending: false }),
  ]);
  const failed = [qRes, rRes, aRes].find(r => r.error);
  if (failed) {
    // A packet that silently claims zero votes is worse than no packet.
    return new Response(JSON.stringify({ ok: false, error: 'packet_query_failed', detail: failed.error.message }), { status: 500 });
  }
  const questions = qRes.data, reviews = rRes.data, activity = aRes.data;

  // Submitted photos ride along on the cover. Read through the caller's JWT
  // like everything else, so the bucket policy (endorsements:read) applies.
  // react-pdf renders JPEG and PNG only; anything else, or a failed download,
  // just leaves the cover without a photo rather than failing the packet.
  const photos = new Map();
  await Promise.all(apps.filter(a => a.photo_path && /\.(jpe?g|png)$/i.test(a.photo_path)).map(async (a) => {
    try {
      const { data } = await sb.storage.from('endorsement-photos').download(a.photo_path);
      if (data) photos.set(a.id, Buffer.from(await data.arrayBuffer()));
    } catch { /* cover renders without it */ }
  }));

  const doc = (
    <Document title="Ohio Pride PAC — Endorsement Packet" author="Ohio Pride PAC">
      {apps.map(app => (
        <Packet key={app.id} app={app} questions={questions || []}
          reviews={(reviews || []).filter(r => r.application_id === app.id)}
          activity={(activity || []).filter(a => a.application_id === app.id)}
          photo={photos.get(app.id) || null} />
      ))}
    </Document>
  );
  const buf = await renderToBuffer(doc);
  const name = apps.length === 1
    ? `endorsement-${(apps[0].candidate_name || 'candidate').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`
    : `endorsement-packet-open-applications.pdf`;

  return new Response(buf, {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'no-store',
    },
  });
}
