import { supabase } from '@/integrations/supabase/client';

export type DemoKind = 'makan' | 'tur';

export interface DemoAccount {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  partner: {
    name: string;
    voen: string;
    categories: string[];
    city: string;
    address: string;
    lat: number;
    lng: number;
    phone: string;
    hours: string;
    deal: string;
    description: string;
  };
  events: {
    title: string;
    category: string;
    description: string;
    start_time: string;
    capacity: number;
    location: string;
    offsetDays: number;
  }[];
}

export const demoAccounts: Record<DemoKind, DemoAccount> = {
  makan: {
    email: 'demo.makan@qoshul.az',
    password: 'Demo2026!',
    firstName: 'Demo',
    lastName: 'Məkan',
    partner: {
      name: 'Demo Məkan — Kafe & Lounge',
      voen: '9000000001',
      categories: ['Kafe', 'Şam yeməyi', 'Karaoke'],
      city: 'Bakı',
      address: 'Nizami küç. 12, Bakı',
      lat: 40.4093,
      lng: 49.8671,
      phone: '+994 50 000 00 01',
      hours: '10:00–23:00',
      deal: 'Demo təklif: ilk sifarişdə 15% endirim',
      description: 'Demo hesabıdır. Qoshul.az partnyor panelinin bütün imkanlarını sınamaq üçün yaradılıb: rezervasiyalar, tədbirlər və reytinq.',
    },
    events: [
      { title: 'Demo: Axşam söhbəti və şahmat gecəsi', category: 'Şahmat', description: 'Demo məkanda keçirilən nümunə tədbir.', start_time: '19:00', capacity: 20, location: 'Nizami küç. 12, Bakı', offsetDays: 3 },
      { title: 'Demo: Qəhvə dequstasiyası', category: 'Qəhvə', description: 'Demo məkanda keçirilən nümunə tədbir.', start_time: '17:30', capacity: 15, location: 'Nizami küç. 12, Bakı', offsetDays: 7 },
    ],
  },
  tur: {
    email: 'demo.tur@qoshul.az',
    password: 'Demo2026!',
    firstName: 'Demo',
    lastName: 'Tur',
    partner: {
      name: 'Demo Tur — Şəhər Turları',
      voen: '9000000002',
      categories: ['Şəhər turu', 'Tarix turu', 'Foto-gəzinti'],
      city: 'Bakı',
      address: 'İçərişəhər, Bakı',
      lat: 40.3663,
      lng: 49.8354,
      phone: '+994 50 000 00 02',
      hours: '09:00–20:00',
      deal: 'Demo təklif: qrup turlarında 10% endirim',
      description: 'Demo hesabıdır. Tur şirkəti panelini sınamaq üçün yaradılıb: tur tədbirləri, rezervasiyalar və reytinq.',
    },
    events: [
      { title: 'Demo: İçərişəhər tarix turu', category: 'Tarix turu', description: 'Demo tur şirkətinin nümunə tədbiri.', start_time: '11:00', capacity: 25, location: 'İçərişəhər, Bakı', offsetDays: 4 },
      { title: 'Demo: Bakı foto-gəzintisi', category: 'Foto-gəzinti', description: 'Demo tur şirkətinin nümunə tədbiri.', start_time: '16:00', capacity: 12, location: 'Dənizkənarı bulvar, Bakı', offsetDays: 9 },
    ],
  },
};

function nextDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export type DemoResult = { ok: true } | { ok: false; error: string };

/** Signs in (or first-run signs up) the shared demo partner account and makes sure its profile, partner row and sample events exist. */
export async function demoLogin(kind: DemoKind): Promise<DemoResult> {
  const acc = demoAccounts[kind];

  // 1) Sign in; on first run the account does not exist yet, so sign up.
  let user: { id: string } | null = null;
  const signIn = await supabase.auth.signInWithPassword({ email: acc.email, password: acc.password });
  if (!signIn.error) {
    user = signIn.data.user;
  } else {
    const { data: up } = await supabase.auth.signUp({
      email: acc.email,
      password: acc.password,
      options: { data: { first_name: acc.firstName, last_name: acc.lastName } },
    });
    if (up.session && up.user) {
      user = up.user;
    } else {
      // Email confirmation may be pending, or the account exists with a different password.
      const retry = await supabase.auth.signInWithPassword({ email: acc.email, password: acc.password });
      user = retry.data.user ?? null;
      if (!user) return { ok: false, error: 'Demo hesabı hazırda açıla bilmədi. Bir az sonra yenidən cəhd et.' };
    }
  }
  if (!user) return { ok: false, error: 'Demo hesabı hazırda açıla bilmədi. Bir az sonra yenidən cəhd et.' };
  const uid = user.id;

  // 2) Make sure the profile is onboarded so the panel opens directly.
  await supabase.from('profiles').update({ onboarded: true, first_name: acc.firstName, last_name: acc.lastName, city: 'Bakı' }).eq('id', uid);
  const { data: profile } = await supabase.from('profiles').select('id').eq('id', uid).maybeSingle();
  if (!profile) await supabase.from('profiles').insert({ id: uid, onboarded: true, first_name: acc.firstName, last_name: acc.lastName, city: 'Bakı' });

  // 3) Make sure the demo partner row exists (status approved so the panel is active).
  let partnerId: string | null = null;
  const { data: existing } = await supabase.from('partners').select('id').eq('owner_id', uid).maybeSingle();
  if (existing) {
    partnerId = existing.id;
  } else {
    const insertFull = await supabase.from('partners').insert({ ...acc.partner, owner_id: uid, status: 'approved', is_sample: true }).select('id').single();
    if (insertFull.data) {
      partnerId = insertFull.data.id;
    } else {
      // Row-level security may restrict some fields; retry with the minimum the venue form itself requires.
      const { data: p2 } = await supabase.from('partners').insert({
        name: acc.partner.name, voen: acc.partner.voen, categories: acc.partner.categories, city: acc.partner.city,
        address: acc.partner.address, lat: acc.partner.lat, lng: acc.partner.lng, owner_id: uid,
      }).select('id').single();
      partnerId = p2?.id ?? null;
    }
  }
  if (!partnerId) return { ok: false, error: 'Demo partnyor məlumatları hazırlana bilmədi. Yenidən cəhd et.' };

  // 4) Seed sample events for the panel once.
  const { data: existingEvents } = await supabase.from('events').select('id').eq('partner_id', partnerId);
  if (!existingEvents?.length) {
    const rows = acc.events.map(e => ({
      title: e.title, category: e.category, description: e.description, city: acc.partner.city,
      lat: acc.partner.lat, lng: acc.partner.lng, location: e.location,
      starts_on: nextDate(e.offsetDays), start_time: e.start_time, capacity: e.capacity,
      partner: true, partner_id: partnerId, created_by: uid, is_sample: true,
      approval: true, host_name: acc.partner.name, price: 0, format: 'Yerində', level: 'Başlanğıc',
      language: 'Azərbaycan dili', age_limit: 'Bütün yaşlar', recurring: 'Yoxdur', tags: [],
    }));
    await supabase.from('events').insert(rows);
  }

  return { ok: true };
}
