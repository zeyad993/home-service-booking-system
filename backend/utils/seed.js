const bcrypt = require('bcryptjs');
const { db } = require('../config/db');

function seedPromosIfEmpty() {
  const promoCount = db.prepare('SELECT COUNT(*) AS count FROM promo_codes').get().count;
  if (promoCount > 0) return;

  const insertPromo = db.prepare(`
    INSERT INTO promo_codes (code, discount_type, discount_value, min_order, max_discount, is_active)
    VALUES (?, ?, ?, ?, ?, 1)
  `);

  insertPromo.run('WELCOME15', 'percent', 15, 0, 200);
  insertPromo.run('HOMECARE50', 'fixed', 50, 300, null);
  insertPromo.run('VIP20', 'percent', 20, 500, 350);
}

function seedExpandedEgyptianCatalog() {
  const hash = (pw) => bcrypt.hashSync(pw, 10);

  // 1. Ensure all 9 categories exist
  const extraCategories = [
    ['Plumbing', 'plumbing', '', 'Pipe repairs, leak detection, mixers & water heaters'],
    ['Electrical', 'electrical', '', 'Breaker panels, wiring, lighting & stabilizers'],
    ['Cleaning', 'cleaning', '', 'Apartment deep cleaning, kitchen & upholstery steam'],
    ['AC & HVAC', 'ac-hvac', '', 'Split AC washing, Freon refill, piping & installation'],
    ['Carpentry', 'carpentry', '', 'Wardrobes, doors, kitchens & furniture assembly'],
    ['Painting', 'painting', '', 'Wall repainting, putty prep & humidity treatment'],
    ['Appliances', 'appliances', '', 'Washing machines, refrigerators, ovens & cookers'],
    ['Alumetal & Locks', 'alumetal-locks', '', 'Sliding aluminum windows, shutters & door locks'],
    ['Satellite & CCTV', 'satellite-cctv', '', 'Dish alignment, receivers, CCTV & home Wi-Fi']
  ];

  const insertCat = db.prepare(`
    INSERT OR IGNORE INTO categories (name, slug, icon, description)
    VALUES (?, ?, ?, ?)
  `);
  for (const c of extraCategories) {
    insertCat.run(...c);
  }

  const getCatId = (slug) => db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug)?.id;

  // 2. Ensure additional Egyptian workers exist
  const extraWorkers = [
    [
      'Mostafa Abdelrahman',
      'mostafa.pro@homecare.com',
      'Home Appliances Technician',
      '+20 106 334 8821',
      'Heliopolis, Cairo',
      'Specialist in automatic washing machines, No-Frost refrigerators, and gas cookers.'
    ],
    [
      'Mahmoud El-Shazly',
      'mahmoud@homecare.com',
      'AC & Refrigeration Specialist',
      '+20 100 778 4412',
      'Fifth Settlement, New Cairo',
      'HVAC technician for Carrier, Sharp, and LG split air conditioners.'
    ],
    [
      'Hassan El-Naggar',
      'hassan@homecare.com',
      'Master Carpenter & Kitchens',
      '+20 114 552 9011',
      'Dokki, Giza',
      'Custom woodwork, bedroom wardrobes, wooden doors, and kitchen cabinets.'
    ],
    [
      'Tarek El-Masry',
      'tarek@homecare.com',
      'Painting & Wall Finishing',
      '+20 112 889 3045',
      'Sheikh Zayed, Giza',
      'Clean interior painting, Jotun washable coats, and ceiling humidity repair.'
    ],
    [
      'Yasser Gomaa',
      'yasser@homecare.com',
      'Alumetal, Locks & Satellite',
      '+20 109 441 7230',
      '6th of October, Giza',
      'PS/Tango Alumetal window maintenance, armored door locks, and dish alignment.'
    ],
    [
      'Heba Farouk',
      'heba@homecare.com',
      'Deep Cleaning & Upholstery',
      '+20 102 991 6640',
      'Rehab City, New Cairo',
      'Residential deep cleaning, post-finishing detailing, and sofa steam sanitization.'
    ]
  ];

  const findUser = db.prepare('SELECT id FROM users WHERE email = ?');
  const insertWorker = db.prepare(`
    INSERT INTO users (name, email, password_hash, phone, address, role, specialty, bio)
    VALUES (?, ?, ?, ?, ?, 'provider', ?, ?)
  `);

  let cachedProHash = null;
  for (const [name, email, specialty, phone, address, bio] of extraWorkers) {
    if (!findUser.get(email)) {
      if (!cachedProHash) cachedProHash = hash('provider123');
      insertWorker.run(name, email, cachedProHash, phone, address, specialty, bio);
    }
  }

  const userIdByEmail = (email) => findUser.get(email)?.id;

  // 3. Upgrade existing initial 9 services to use authentic Egyptian technician images
  const imageUpgrades = [
    ['Emergency Leak Repair & Pipe Fixing', '/images/egyptian_plumber_sink.jpg'],
    ['Water Heater Installation & Maintenance', '/images/egyptian_plumber_heater.jpg'],
    ['Split AC Deep Cleaning & Gas Refill', '/images/egyptian_ac_tech.jpg'],
    ['Full Apartment Deep Cleaning', '/images/egyptian_cleaner_home.jpg'],
    ['Sofa & Carpet Steam Sanitization', '/images/egyptian_steam_sofa.jpg'],
    ['Electrical Panel & Circuit Breaker Repair', '/images/egyptian_electrician_panel.jpg'],
    ['Smart Lighting & Chandelier Installation', '/images/egyptian_electrician_lighting.jpg'],
    ['IKEA & Custom Furniture Assembly', '/images/egyptian_carpenter.jpg'],
    ['Room Repainting & Wall Touch-Up', '/images/egyptian_painter.jpg']
  ];

  const updateImg = db.prepare('UPDATE services SET image_url = ? WHERE title = ?');
  for (const [title, img] of imageUpgrades) {
    updateImg.run(img, title);
  }

  // 4. Insert 18 additional realistic Egyptian home services (total 27 services)
  const additionalServices = [
    [
      'provider@homecare.com',
      'plumbing',
      'Kitchen & Bathroom Mixer Tap Replacement',
      'Install or repair Grohe/Ideal Standard kitchen and shower mixers, flexible hoses, and angle valves.',
      300,
      45,
      'Maadi & New Cairo',
      '/images/egyptian_plumber_sink.jpg',
      4.8,
      6
    ],
    [
      'mahmoud@homecare.com',
      'ac-hvac',
      'New Split AC Full Installation & Copper Piping',
      'Mount indoor and outdoor AC units, vacuum test copper lines, and verify cooling performance.',
      950,
      120,
      'New Cairo, Rehab & Madinaty',
      '/images/egyptian_ac_tech.jpg',
      4.9,
      9
    ],
    [
      'mahmoud@homecare.com',
      'ac-hvac',
      'AC Water Leak & Compressor Troubleshooting',
      'Unclog blocked indoor AC drainage lines, inspect capacitor/fan motor, and stop indoor dripping.',
      400,
      60,
      'Nasr City & Heliopolis',
      '/images/egyptian_ac_tech.jpg',
      4.8,
      5
    ],
    [
      'karim@homecare.com',
      'electrical',
      'Apartment Voltage Protection & Wall Sockets Fix',
      'Replace burnt power outlets, install whole-apartment voltage protection relay, and balance phases.',
      350,
      60,
      'Nasr City & Heliopolis',
      '/images/egyptian_electrician_panel.jpg',
      4.9,
      7
    ],
    [
      'mostafa.pro@homecare.com',
      'appliances',
      'Automatic Washing Machine Drain & Spin Repair',
      'Fix drain pump errors, door interlock, drum bearings, and shock absorbers for LG, Zanussi & Bosch.',
      450,
      75,
      'Heliopolis, Nasr City & New Cairo',
      '/images/egyptian_appliance_tech.jpg',
      5.0,
      11
    ],
    [
      'mostafa.pro@homecare.com',
      'appliances',
      'No-Frost Refrigerator Cooling & Fan Servicing',
      'Diagnose weak cooling, defrost timer/sensor, thermostat, and compressor relay on home refrigerators.',
      500,
      75,
      'All Cairo & Giza',
      '/images/egyptian_appliance_tech.jpg',
      4.8,
      8
    ],
    [
      'mostafa.pro@homecare.com',
      'appliances',
      'Gas Cooker Burners, Oven Flame & Door Hinges Fix',
      'Clean and calibrate gas jets, thermocouple safety valves, auto-ignition, and heavy oven door springs.',
      350,
      60,
      'Cairo & Giza',
      '/images/egyptian_appliance_tech.jpg',
      4.7,
      4
    ],
    [
      'heba@homecare.com',
      'cleaning',
      'Post-Finishing & Move-In Apartment Detailing',
      'Remove paint spots, cement dust, Alumetal tracks dirt, and sanitize all bathrooms and kitchen cabinets.',
      950,
      240,
      'New Cairo & Sheikh Zayed',
      '/images/egyptian_cleaner_home.jpg',
      4.9,
      10
    ],
    [
      'heba@homecare.com',
      'cleaning',
      'Kitchen Deep Degreasing & Hood Sanitization',
      'Intensive steam degreasing for kitchen tiles, range hood filters, oven interior, and cabinets.',
      500,
      120,
      'Rehab, Madinaty & Maadi',
      '/images/egyptian_cleaner_home.jpg',
      5.0,
      6
    ],
    [
      'hassan@homecare.com',
      'carpentry',
      'Wooden Door Planing, Hinges & Lock Mortise Fix',
      'Fix rubbing or sagging apartment and room wooden doors, replace hinges, and align door frames.',
      300,
      60,
      'Dokki, Mohandessin & Zamalek',
      '/images/egyptian_carpenter.jpg',
      4.8,
      7
    ],
    [
      'hassan@homecare.com',
      'carpentry',
      'Kitchen Cabinets Soft-Close Hinges & Drawer Repair',
      'Replace broken kitchen cabinet hinges, heavy drawer runners, and realign sagging cabinet doors.',
      400,
      75,
      'Cairo & Giza',
      '/images/egyptian_carpenter.jpg',
      5.0,
      5
    ],
    [
      'tarek@homecare.com',
      'painting',
      'Bathroom & Ceiling Humidity Treatment + Repaint',
      'Scrape peeling paint, apply anti-moisture sealer, two putty coats, and Jotun anti-mold finish.',
      700,
      180,
      'Sheikh Zayed & 6th of October',
      '/images/egyptian_painter.jpg',
      4.9,
      8
    ],
    [
      'tarek@homecare.com',
      'painting',
      'Reception & Hallway Jotun Fenomastic Refresh',
      'Clean masking of floors and switches, wall crack filling, and two coats of washable Jotun paint.',
      1200,
      300,
      'Cairo & Giza',
      '/images/egyptian_painter.jpg',
      4.8,
      6
    ],
    [
      'yasser@homecare.com',
      'alumetal-locks',
      'Alumetal Sliding Window & Balcony Door Overhaul',
      'Replace worn sliding rollers, rubber weather strips, handles, and latches for smooth dust-tight closure.',
      350,
      60,
      '6th of October, Zayed & Giza',
      '/images/egyptian_alumetal_locks.jpg',
      4.9,
      9
    ],
    [
      'yasser@homecare.com',
      'alumetal-locks',
      'Armored Door Cylinder & Smart Fingerprint Lock',
      'Upgrade Turkish/armored apartment main door cylinders or fit smart keypad and fingerprint locks.',
      450,
      60,
      'All Cairo & Giza',
      '/images/egyptian_alumetal_locks.jpg',
      4.8,
      7
    ],
    [
      'yasser@homecare.com',
      'alumetal-locks',
      'Window Mosquito Mesh & Shish Hasira Strap Fix',
      'Re-mesh torn fiberglass insect screens and replace broken roller shutter belts and gearboxes.',
      400,
      75,
      'Giza & New Cairo',
      '/images/egyptian_alumetal_locks.jpg',
      4.8,
      4
    ],
    [
      'yasser@homecare.com',
      'satellite-cctv',
      'Roof Dish Alignment, LNB & 4K Receiver Setup',
      'Precision Nilesat dish calibration with digital signal meter, 4-port LNB replacement, and cable routing.',
      250,
      45,
      'All Cairo & Giza',
      '/images/egyptian_satellite_cctv.jpg',
      4.8,
      12
    ],
    [
      'karim@homecare.com',
      'satellite-cctv',
      'Home 4-Camera Hikvision CCTV & Mobile App View',
      'Install indoor/doorstep HD cameras, DVR wiring, and configure live remote viewing on your phone.',
      850,
      150,
      'New Cairo, Nasr City & Maadi',
      '/images/egyptian_satellite_cctv.jpg',
      5.0,
      5
    ]
  ];

  const findSvc = db.prepare('SELECT id FROM services WHERE title = ?');
  const insertSvc = db.prepare(`
    INSERT INTO services (
      provider_id, category_id, title, description, price, duration_minutes,
      location, image_url, rating_avg, rating_count, is_available
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  for (const [email, catSlug, title, desc, price, dur, loc, img, rAvg, rCnt] of additionalServices) {
    if (!findSvc.get(title)) {
      const pId = userIdByEmail(email);
      const cId = getCatId(catSlug);
      if (pId && cId) {
        insertSvc.run(pId, cId, title, desc, price, dur, loc, img, rAvg, rCnt);
      }
    } else {
      db.prepare('UPDATE services SET image_url = ?, rating_avg = ? WHERE title = ?').run(img, rAvg, title);
    }
  }
}

function seedJobRequestsIfEmpty() {
  const reqCount = db.prepare('SELECT COUNT(*) AS count FROM job_requests').get().count;
  if (reqCount > 0) return;

  const cust1 = db.prepare("SELECT id FROM users WHERE email = 'customer@homecare.com'").get();
  const cust2 = db.prepare("SELECT id FROM users WHERE email = 'nourhan@homecare.com'").get();
  const fallbackCust = db.prepare("SELECT id FROM users WHERE role = 'customer' LIMIT 1").get();

  const c1Id = cust1?.id || fallbackCust?.id;
  const c2Id = cust2?.id || c1Id;
  if (!c1Id) return;

  const getCatId = (slug) =>
    db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug)?.id ||
    db.prepare('SELECT id FROM categories LIMIT 1').get()?.id;

  const insertReq = db.prepare(`
    INSERT INTO job_requests (customer_id, category_id, title, description, address, preferred_date, preferred_time, budget, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')
  `);

  const sampleRequests = [
    [
      c2Id,
      getCatId('plumbing'),
      'Kitchen Sink Pipe Leak & Mixer Fix',
      'Pipe under kitchen sink is leaking water when tap opens. Need a plumber with spare seals.',
      'Compound Allegria, Sheikh Zayed',
      '2026-12-29',
      '11:00',
      350
    ],
    [
      c1Id,
      getCatId('electrical'),
      'Install 2 Ceiling Chandeliers & Smart Dimmer',
      'Need an electrician with ladder to mount two living-room lights and wire a wall dimmer.',
      'Villa 14, Fifth Settlement, New Cairo',
      '2026-12-29',
      '16:00',
      500
    ],
    [
      c2Id,
      getCatId('ac-hvac'),
      'Bedroom Split AC Not Cooling Well',
      'AC fan runs but air is warm; likely needs filter wash and R410A gas check.',
      'Sheikh Zayed, District 8, Giza',
      '2026-12-30',
      '14:00',
      550
    ],
    [
      c1Id,
      getCatId('appliances'),
      'LG Washing Machine Not Draining Water (OE Error)',
      'Front-load washing machine stops mid-cycle full of water. Need pump inspection.',
      'Fifth Settlement, New Cairo',
      '2026-12-29',
      '18:00',
      450
    ],
    [
      c2Id,
      getCatId('alumetal-locks'),
      'Balcony Alumetal Sliding Door Stuck Off Track',
      'Heavy balcony door rollers are worn out and rubber seal lets dust in.',
      'Dokki, Giza',
      '2026-12-30',
      '11:00',
      350
    ],
    [
      c1Id,
      getCatId('cleaning'),
      'Post-Gathering Living Room & Carpet Cleaning',
      'Need deep sofa/carpet steam wash and living area cleanup.',
      'Fifth Settlement, New Cairo',
      '2026-12-30',
      '10:00',
      600
    ]
  ];

  for (const r of sampleRequests) {
    if (r[1]) insertReq.run(...r);
  }
}

function seedIfEmpty() {
  const existingUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (existingUsers.count > 0) {
    seedPromosIfEmpty();
    seedExpandedEgyptianCatalog();
    seedJobRequestsIfEmpty();
    db.exec(`
      UPDATE users SET specialty = 'Plumber & HVAC' WHERE email = 'provider@homecare.com' AND (specialty IS NULL OR specialty = '');
      UPDATE users SET specialty = 'Cleaning & Detailing' WHERE email = 'sara@homecare.com' AND (specialty IS NULL OR specialty = '');
      UPDATE users SET specialty = 'Electrician & Smart Home' WHERE email = 'karim@homecare.com' AND (specialty IS NULL OR specialty = '');
    `);
    return false;
  }

  const hash = (pw) => bcrypt.hashSync(pw, 10);

  const insertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, phone, address, role, specialty, bio)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const adminId = Number(
    insertUser.run(
      'System Admin',
      'admin@homecare.com',
      hash('admin123'),
      '+20 100 000 0001',
      'New Cairo, Egypt',
      'admin',
      '',
      'Platform administrator overseeing HomeCare operations.'
    ).lastInsertRowid
  );

  const provider1Id = Number(
    insertUser.run(
      'Ahmed Hassan',
      'provider@homecare.com',
      hash('provider123'),
      '+20 101 234 5678',
      'Maadi, Cairo',
      'provider',
      'Plumber & HVAC',
      'Certified master plumber & HVAC technician with 10+ years of residential experience.'
    ).lastInsertRowid
  );

  const provider2Id = Number(
    insertUser.run(
      'Sara El-Sayed',
      'sara@homecare.com',
      hash('provider123'),
      '+20 102 345 6789',
      'Zamalek, Cairo',
      'provider',
      'Cleaning & Detailing',
      'Professional home cleaning & interior detailing specialist.'
    ).lastInsertRowid
  );

  const provider3Id = Number(
    insertUser.run(
      'Karim Mansour',
      'karim@homecare.com',
      hash('provider123'),
      '+20 109 876 5432',
      'Nasr City, Cairo',
      'provider',
      'Electrician & Smart Home',
      'Licensed electrician, smart home installer, and CCTV technician.'
    ).lastInsertRowid
  );

  const customer1Id = Number(
    insertUser.run(
      'Zeyad Mohamed',
      'customer@homecare.com',
      hash('customer123'),
      '+20 111 222 3334',
      'Fifth Settlement, New Cairo',
      'customer',
      '',
      'Homeowner in New Cairo.'
    ).lastInsertRowid
  );

  const customer2Id = Number(
    insertUser.run(
      'Nourhan Adel',
      'nourhan@homecare.com',
      hash('customer123'),
      '+20 112 555 6677',
      'Sheikh Zayed, Giza',
      'customer',
      '',
      'Apartment resident.'
    ).lastInsertRowid
  );

  const insertCategory = db.prepare(`
    INSERT INTO categories (name, slug, icon, description)
    VALUES (?, ?, ?, ?)
  `);

  const categories = [
    ['Plumbing', 'plumbing', '', 'Pipe repairs, leak detection, faucet & water heater installation'],
    ['Electrical', 'electrical', '', 'Wiring, lighting, circuit breakers, and smart home setups'],
    ['Cleaning', 'cleaning', '', 'Deep home cleaning, kitchen sanitization, and upholstery care'],
    ['AC & HVAC', 'ac-hvac', '', 'AC servicing, gas refill, installation, and cooling repairs'],
    ['Carpentry', 'carpentry', '', 'Furniture assembly, door repair, and custom woodwork'],
    ['Painting', 'painting', '', 'Interior & exterior wall painting, touch-ups, and wallpaper']
  ];

  const catIds = {};
  for (const [name, slug, icon, desc] of categories) {
    catIds[slug] = Number(insertCategory.run(name, slug, icon, desc).lastInsertRowid);
  }

  const insertService = db.prepare(`
    INSERT INTO services (provider_id, category_id, title, description, price, duration_minutes, location, image_url, rating_avg, rating_count, is_available)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const servicesData = [
    [
      provider1Id,
      catIds['plumbing'],
      'Emergency Leak Repair & Pipe Fixing',
      'Fast inspection and repair of kitchen, bathroom, or concealed water pipe leaks with 90-day workmanship warranty.',
      350,
      60,
      'Cairo & Giza',
      '/images/egyptian_plumber_sink.jpg',
      5.0,
      2
    ],
    [
      provider1Id,
      catIds['plumbing'],
      'Water Heater Installation & Maintenance',
      'Safe installation or servicing of electric and gas water heaters including thermostat check and valve replacement.',
      500,
      90,
      'Cairo & Giza',
      '/images/egyptian_plumber_heater.jpg',
      4.9,
      4
    ],
    [
      provider1Id,
      catIds['ac-hvac'],
      'Split AC Deep Cleaning & Gas Refill',
      'Complete indoor/outdoor coil chemical wash, drain unclogging, and R410A refrigerant top-up for peak cooling.',
      600,
      90,
      'New Cairo & Maadi',
      '/images/egyptian_ac_tech.jpg',
      5.0,
      1
    ],
    [
      provider2Id,
      catIds['cleaning'],
      'Full Apartment Deep Cleaning',
      'Comprehensive top-to-bottom cleaning for up to 3 bedrooms including floors, bathrooms, kitchen degreasing, and windows.',
      750,
      180,
      'All Cairo',
      '/images/egyptian_cleaner_home.jpg',
      4.9,
      6
    ],
    [
      provider2Id,
      catIds['cleaning'],
      'Sofa & Carpet Steam Sanitization',
      'Eco-friendly hot water extraction and stain removal for fabric sofas, mattresses, and area rugs.',
      450,
      120,
      'Cairo & Sheikh Zayed',
      '/images/egyptian_steam_sofa.jpg',
      4.8,
      5
    ],
    [
      provider3Id,
      catIds['electrical'],
      'Electrical Panel & Circuit Breaker Repair',
      'Diagnose tripping breakers, faulty sockets, and load balancing with certified safety testing.',
      400,
      60,
      'Cairo & Nasr City',
      '/images/egyptian_electrician_panel.jpg',
      4.9,
      8
    ],
    [
      provider3Id,
      catIds['electrical'],
      'Smart Lighting & Chandelier Installation',
      'Mount chandeliers, LED strips, smart switches, and dimmer setups cleanly with concealed wiring.',
      550,
      90,
      'New Cairo & Zamalek',
      '/images/egyptian_electrician_lighting.jpg',
      5.0,
      4
    ],
    [
      provider3Id,
      catIds['carpentry'],
      'IKEA & Custom Furniture Assembly',
      'Precision assembly of wardrobes, beds, TV units, and office desks plus wall anchoring.',
      300,
      75,
      'All Cairo',
      '/images/egyptian_carpenter.jpg',
      4.8,
      5
    ],
    [
      provider2Id,
      catIds['painting'],
      'Room Repainting & Wall Touch-Up',
      'Smooth putty prep and two coats of premium washable matte paint for a single bedroom or living area.',
      950,
      240,
      'Cairo & Giza',
      '/images/egyptian_painter.jpg',
      4.9,
      3
    ]
  ];

  const serviceIds = servicesData.map((s) => Number(insertService.run(...s).lastInsertRowid));

  seedPromosIfEmpty();

  const insertBooking = db.prepare(`
    INSERT INTO bookings (
      customer_id, service_id, provider_id, scheduled_date, scheduled_time,
      address, notes, subtotal_price, discount_amount, promo_code, total_price,
      status, payment_status, payment_method
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const booking1Id = Number(
    insertBooking.run(
      customer1Id,
      serviceIds[0],
      provider1Id,
      '2026-12-18',
      '10:00',
      'Villa 14, Fifth Settlement, New Cairo',
      'Under-sink pipe dripping steadily.',
      350,
      0,
      '',
      350,
      'completed',
      'paid',
      'card'
    ).lastInsertRowid
  );

  const booking2Id = Number(
    insertBooking.run(
      customer2Id,
      serviceIds[0],
      provider1Id,
      '2026-12-19',
      '14:00',
      'Compound Allegria, Sheikh Zayed',
      'Bathroom mixer leak.',
      350,
      0,
      '',
      350,
      'completed',
      'paid',
      'wallet'
    ).lastInsertRowid
  );

  const booking3Id = Number(
    insertBooking.run(
      customer1Id,
      serviceIds[2],
      provider1Id,
      '2026-12-20',
      '11:00',
      'Villa 14, Fifth Settlement, New Cairo',
      'Living room AC not cooling well.',
      600,
      50,
      'HOMECARE50',
      550,
      'completed',
      'paid',
      'card'
    ).lastInsertRowid
  );

  const booking4Id = Number(
    insertBooking.run(
      customer1Id,
      serviceIds[3],
      provider2Id,
      '2026-12-28',
      '09:00',
      'Villa 14, Fifth Settlement, New Cairo',
      'Please bring eco-friendly products.',
      750,
      0,
      '',
      750,
      'confirmed',
      'paid',
      'card'
    ).lastInsertRowid
  );

  const booking5Id = Number(
    insertBooking.run(
      customer2Id,
      serviceIds[1],
      provider1Id,
      '2026-12-29',
      '14:00',
      'Compound Allegria, Sheikh Zayed',
      'Electric water heater thermostat replacement.',
      500,
      0,
      '',
      500,
      'pending',
      'unpaid',
      ''
    ).lastInsertRowid
  );

  const insertReview = db.prepare(`
    INSERT INTO reviews (booking_id, customer_id, service_id, rating, comment, provider_reply, replied_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertReview.run(
    booking1Id,
    customer1Id,
    serviceIds[0],
    5,
    'Arrived on time and fixed the leak cleanly in 40 minutes!',
    'Thank you Zeyad! Glad we could get your kitchen pipe sorted quickly.',
    '2026-12-18 16:00:00'
  );
  insertReview.run(
    booking2Id,
    customer2Id,
    serviceIds[0],
    5,
    'Very professional and left the bathroom spotless.',
    '',
    null
  );
  insertReview.run(
    booking3Id,
    customer1Id,
    serviceIds[2],
    5,
    'AC is ice cold again. Highly recommended!',
    '',
    null
  );

  db.prepare('INSERT INTO favorites (user_id, service_id) VALUES (?, ?)').run(customer1Id, serviceIds[0]);
  db.prepare('INSERT INTO favorites (user_id, service_id) VALUES (?, ?)').run(customer1Id, serviceIds[3]);

  const insertMsg = db.prepare(`
    INSERT INTO booking_messages (booking_id, sender_id, message)
    VALUES (?, ?, ?)
  `);
  insertMsg.run(booking4Id, customer1Id, 'Hi Sara, compound gate entry pass will be ready under your name.');
  insertMsg.run(booking4Id, provider2Id, 'Thank you Zeyad! Our team will arrive at 09:00 AM sharp with eco-safe supplies.');

  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, type, title, message, link_view, booking_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run(
    customer1Id,
    'booking_status',
    'Booking Confirmed',
    'Sara El-Sayed confirmed your "Full Apartment Deep Cleaning" appointment.',
    'bookings',
    booking4Id
  );
  insertNotif.run(
    customer1Id,
    'promo',
    'Promo Code Available',
    'Use code WELCOME15 for 15% off or HOMECARE50 for 50 EGP off bookings over 300 EGP!',
    'explore',
    null
  );
  insertNotif.run(
    provider1Id,
    'booking_new',
    'New Booking Request',
    'Nourhan Adel requested "Water Heater Installation & Maintenance" on 2026-12-29 at 14:00.',
    'provider',
    booking5Id
  );

  seedExpandedEgyptianCatalog();
  seedJobRequestsIfEmpty();

  console.log('Database seeded successfully with expanded Egyptian catalog.');
  return true;
}

if (require.main === module) {
  require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
  seedIfEmpty();
}

module.exports = { seedIfEmpty };
