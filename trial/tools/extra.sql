-- Rows that only the trial has, on top of the demo seed: accounts for the fictional solvers, an admin, and what waits for a mentor
-- and an admin. All made up. build-data.mjs loads this file into its own in-memory database; it never runs on the server.

-- ---------- accounts ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-00000000d0e1', 'dx01@demo.industrybridge.test', '{"full_name":"Dr. Lim Shu Fen (demo expert)"}'),
  ('00000000-0000-4000-8000-00000000d0e2', 'dx02@demo.industrybridge.test', '{"full_name":"Assoc. Prof. Ravi Chandran (demo expert)"}'),
  ('00000000-0000-4000-8000-00000000d001', 'dp01@demo.industrybridge.test', '{"full_name":"Lensa Automation (demo partner)"}'),
  ('00000000-0000-4000-8000-00000000d002', 'dp02@demo.industrybridge.test', '{"full_name":"Pintar Vision Integrators (demo partner)"}'),
  ('00000000-0000-4000-8000-00000000d0ad', 'admin@demo.industrybridge.test', '{"full_name":"Devi Anand (demo admin)"}'),
  ('00000000-0000-4000-8000-00000000d0f1', 'new1@demo.industrybridge.test', '{"full_name":"Faizal Osman (demo)"}'),
  ('00000000-0000-4000-8000-00000000d0f2', 'new2@demo.industrybridge.test', '{"full_name":"Grace Tan (demo)"}'),
  ('00000000-0000-4000-8000-00000000d0f3', 'new3@demo.industrybridge.test', '{"full_name":"Nurul Huda (demo)"}');
update public.profiles set is_demo = true where email like '%@demo.industrybridge.test';
update public.profiles set registered_at = created_at where registered_at is null;   -- the demo people filled in the registration form long ago (20261224400000)
insert into public.user_roles (user_id, role) values
  ('00000000-0000-4000-8000-00000000d0e1', 'expert'), ('00000000-0000-4000-8000-00000000d001', 'partner'),
  ('00000000-0000-4000-8000-00000000d002', 'partner'), ('00000000-0000-4000-8000-00000000d0ad', 'admin') on conflict do nothing;

-- the fictional solvers have claimed their profile (DX02 only asks for it, below) and saved the "My agent" card; the floors are those of seed/challenge.json
update public.experts set claimed_by = '00000000-0000-4000-8000-00000000d0e1' where code = 'DX01';
update public.partners set claimed_by = '00000000-0000-4000-8000-00000000d001' where code = 'DP01';
update public.partners set claimed_by = '00000000-0000-4000-8000-00000000d002' where code = 'DP02';
insert into public.agent_settings (owner_id, handle, topics, availability, is_demo) values
  ('00000000-0000-4000-8000-00000000d0e1', 'dr-lim', '{visual inspection,defect detection,reading codes}', 'from February, 1 day a week', true),
  ('00000000-0000-4000-8000-00000000d001', 'lensa', '{AOI integration,edge AI,camera stations}', 'two engineers free from February', true),
  ('00000000-0000-4000-8000-00000000d002', 'pintar', '{machine vision}', null, true);
insert into public.offer_floors (owner_id, floor_rm) values
  ('00000000-0000-4000-8000-00000000d0e1', 42000), ('00000000-0000-4000-8000-00000000d001', 60000), ('00000000-0000-4000-8000-00000000d002', 50000);

-- ---------- the mentor: a finished program to look back on, a new invite, a team that booked a time ----------
insert into public.mentor_invites (id, program_id, mentor_id, status, direction, message, created_by, responded_at)
  select '00000000-0000-4000-8000-0000000a0001', g.id, m.id, 'accepted', 'invite', 'Could you read the three entries and tell the teams what to do next?', g.host_id, now()
  from public.programs g, public.profiles m where g.code = 'P005' and m.email = 'm01@demo.industrybridge.test';
insert into public.mentor_invites (id, program_id, mentor_id, status, direction, message, created_by)
  select '00000000-0000-4000-8000-0000000a0002', g.id, m.id, 'invited', 'invite', 'We need somebody who knows how a packing line works. Two hours a week in March?', g.host_id
  from public.programs g, public.profiles m where g.code = 'P003' and m.email = 'm01@demo.industrybridge.test';
insert into public.mentor_comments (id, submission_id, author_id, author_role, comment, tag)
  select '00000000-0000-4000-8000-0000000a0003', s.id, m.id, 'mentor', 'You tested it with real receipts from three shops. Keep that habit, it is the best part of your entry.', 'strength'
  from public.submissions s, public.profiles m where s.title like 'Receipt Radar%' and m.email = 'm01@demo.industrybridge.test';
insert into public.mentor_slots (id, mentor_id, program_id, starts_at, ends_at, kind, status, team_id, booked_by, topic, meeting_link, is_demo)
  select '00000000-0000-4000-8000-0000000a0004', m.id, t.program_id, '2027-01-22 12:00+00', '2027-01-22 12:30+00', 'online', 'booked', t.id, t.leader_id,
         'Our pictures are too dark near the edge of the board. Which light should we try first?', 'https://meet.example.org/smart-factory', true
  from public.teams t join public.programs g on g.id = t.program_id, public.profiles m
  where g.code = 'P001' and t.team_name = 'Muhammad Haziq Azman (solo)' and m.email = 'm01@demo.industrybridge.test';

-- ---------- the student: the certificate of a finished program ----------
insert into public.certificates (id, program_id, user_id, verify_code, stage, issued_at)
  select '00000000-0000-4000-8000-0000000d0001', h.program_id, h.user_id, 'CERT-7K2M9Q', 'issued', '2026-12-22 02:00+00'
  from public.hall_records h join public.programs g on g.id = h.program_id join public.profiles p on p.id = h.user_id
  where g.code = 'P006' and p.email = 's01@demo.industrybridge.test';

-- ---------- students who wait for a team from the agents ----------
insert into public.hall_consents (program_id, user_id, is_demo)
  select g.id, p.id, true from public.programs g, public.profiles p
  where g.code = 'P001' and p.full_name in ('Muhammad Haziq Azman', 'Chong Mei Ling', 'Wong Kai Xuan');

-- ---------- a competition found online that nobody has claimed, and one that waits for the admin ----------
insert into public.sources (id, kind, url, label) values
  ('00000000-0000-4000-8000-0000000b0001', 'web', 'https://example.org/events', 'Campus events page (demo)'),
  ('00000000-0000-4000-8000-0000000b0002', 'devpost', 'https://example.org/hackathons', 'Hackathon list (demo)');
insert into public.programs (id, code, name, host_org, theme, description, format, status, starts_on, deadline_registration, deadline_submission, ends_on, prize_pool_rm,
    min_team_size, max_team_size, source_url, source_platform, confidence, review_status, tracks, skills, created_at, is_demo) values
  ('00000000-0000-4000-8000-0000000b0003', 'S001', 'Klang River Data Hack', 'Klang River Volunteers (demo)', 'Environment',
   'Students turn two years of water readings from the Klang river into something a volunteer can use on a Saturday morning. Found online by the site, not yet run by its organiser here.',
   'hybrid', 'open', '2027-02-26', '2027-02-19', '2027-03-14', '2027-03-14', 6000, 2, 4, 'https://example.org/klang-river', 'Campus events page (demo)', 0.91, 'approved',
   '{Water quality,Volunteer tools}', '{Python,SQL,Figma}', '2026-12-02 02:00+00', true),
  ('00000000-0000-4000-8000-0000000b0004', 'S002', 'Penang Night Market Robot Challenge', null, 'Robotics',
   'Build a small robot that carries a tray through a crowded night market without spilling.', 'physical', 'open', '2027-03-06', '2027-02-27', '2027-03-07', '2027-03-07', 8000, 2, 5,
   'https://example.org/night-market-robots', 'Hackathon list (demo)', 0.74, 'pending', '{Robotics}', '{Arduino,ROS}', '2026-12-20 02:00+00', true);
insert into public.scraped_items (id, source_id, url, url_normalised, title, confidence, status, program_id, created_at) values
  ('00000000-0000-4000-8000-0000000b0005', '00000000-0000-4000-8000-0000000b0001', 'https://example.org/klang-river-2', 'example.org/klang-river-2', 'Klang River Data Hack, second page', 0.88, 'review', null, '2026-12-20 02:00+00'),
  ('00000000-0000-4000-8000-0000000b0006', '00000000-0000-4000-8000-0000000b0002', 'https://example.org/quiz-night', 'example.org/quiz-night', 'Faculty quiz night', 0.32, 'new', null, '2026-12-21 02:00+00');

-- ---------- what waits for an admin ----------
insert into public.role_requests (id, user_id, role, organisation, message, created_at) values
  ('00000000-0000-4000-8000-0000000c0001', '00000000-0000-4000-8000-00000000d0f1', 'client', 'Osman Packaging, Klang (demo)', 'We make cartons and lose a lot of board when the glue misses. I want to post the problem here.', '2026-12-21 03:00+00');
insert into public.role_requests (id, user_id, role, organisation, message, expert_id, created_at)
  select '00000000-0000-4000-8000-0000000c0002', '00000000-0000-4000-8000-00000000d0e2', 'expert', 'Demo university', 'This profile is mine. Please link it, so that invitations reach me.', id, '2026-12-22 03:00+00'
  from public.experts where code = 'DX02';
insert into public.mentor_applications (id, user_id, company, position, created_at) values
  ('00000000-0000-4000-8000-0000000c0003', '00000000-0000-4000-8000-00000000d0f2', 'Demo Semiconductor, Penang', 'Test engineer', '2026-12-21 05:00+00');
insert into public.claim_requests (id, program_id, user_id, organisation, official_email, proof_url, message, created_at) values
  ('00000000-0000-4000-8000-0000000c0004', '00000000-0000-4000-8000-0000000b0003', '00000000-0000-4000-8000-00000000d0f3', 'Klang River Volunteers (demo)', 'hello@klang-river.test', 'https://example.org/klang-river/team',
   'We organise this hack. We would like to run the sign-ups here.', '2026-12-22 05:00+00');
insert into public.optouts (email, scope, topic, reason) values ('dx09@demo.industrybridge.test', 'topic', 'Soldering', 'Not my field any more.') on conflict do nothing;

-- ---------- the company's answers for the funding step (8.10): a medium factory with a product on the market ----------
insert into public.funding_facts (challenge_id, facts, saved_by)
  select id, '{"sector": "manufacturing", "sales": "s6", "stage": "trial", "staff": 180, "years": 12, "kwh": null, "malaysian": true, "big_group": false, "product": true, "other_grant": false}', owner_id
  from public.challenges where code = 'CH001';
