// Seed: Nepal provinces/districts/municipalities, delivery zones, store settings, demo catalog.
// Run: npm run db:seed
import 'dotenv/config';
import postgres from 'postgres';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL missing. Copy .env.example to .env first.');
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1 });

// ---------------------------------------------------------------- provinces
const PROVINCES = [
  'Koshi', 'Madhesh', 'Bagmati', 'Gandaki', 'Lumbini', 'Karnali', 'Sudurpashchim',
];
// Districts per province (77 total). Municipalities seeded for Bagmati (store's
// home province) + a representative set elsewhere; fallback courier zone covers
// any municipality not in the table.
const DISTRICTS = {
  Koshi: ['Bhojpur', 'Dhankuta', 'Ilam', 'Jhapa', 'Khotang', 'Morang', 'Okhaldhunga', 'Panchthar', 'Sankhuwasabha', 'Solukhumbu', 'Sunsari', 'Taplejung', 'Terhathum', 'Udayapur'],
  Madhesh: ['Bara', 'Dhanusha', 'Mahottari', 'Parsa', 'Rautahat', 'Saptari', 'Sarlahi', 'Siraha'],
  Bagmati: ['Bhaktapur', 'Chitwan', 'Dhading', 'Dolakha', 'Kathmandu', 'Kavrepalanchok', 'Lalitpur', 'Makwanpur', 'Nuwakot', 'Ramechhap', 'Rasuwa', 'Sindhuli', 'Sindhupalchok'],
  Gandaki: ['Baglung', 'Gorkha', 'Kaski', 'Lamjung', 'Manang', 'Mustang', 'Myagdi', 'Nawalpur', 'Parbat', 'Syangja', 'Tanahun'],
  Lumbini: ['Arghakhanchi', 'Banke', 'Bardiya', 'Dang', 'Gulmi', 'Kapilvastu', 'Palpa', 'Parasi', 'Pyuthan', 'Rolkum'.replace('Rolkum','Rolpa'), 'Rukum_East', 'Rupandehi'],
  Karnali: ['Dailekh', 'Dolpa', 'Humla', 'Jajarkot', 'Jumla', 'Kalikot', 'Mugu', 'Rukum_West', 'Salyan', 'Surkhet'],
  Sudurpashchim: ['Achham', 'Baitadi', 'Bajhang', 'Bajura', 'Dadeldhura', 'Dailkeh'.replace('Dailkeh','Doti'), 'Darchula', 'Kailali', 'Kanchanpur'],
};

// Key municipalities (kind matters: Hetauda = sub_metropolitan → local fee zone).
const MUNICIPALITIES = {
  Bagmati: {
    Kathmandu: [['Kathmandu Metropolitan', 'metropolitan'], ['Kirtipur Municipality', 'municipality']],
    Lalitpur: [['Lalitpur Metropolitan', 'metropolitan'], ['Godawari Municipality', 'municipality'], ['Mahalaxmi Municipality', 'municipality']],
    Bhaktapur: [['Bhaktapur Municipality', 'municipality'], ['Madhyapur Thimi Municipality', 'municipality'], ['Changunarayan Municipality', 'municipality'], ['Suryabinayak Municipality', 'municipality']],
    Makwanpur: [
      ['Hetauda Sub-Metropolitan City', 'sub_metropolitan'],
      ['Thaha Municipality', 'municipality'],
      ['Makwanpurgadhi Municipality', 'municipality'],
      ['Manahari Rural Municipality', 'rural_municipality'],
      ['Bhimphedi Rural Municipality', 'rural_municipality'],
      ['Indrasarowar Rural Municipality', 'rural_municipality'],
      ['Raksirang Rural Municipality', 'rural_municipality'],
      ['Bagmati Rural Municipality', 'rural_municipality'],
      ['Kailash Rural Municipality', 'rural_municipality'],
    ],
    Chitwan: [['Bharatpur Metropolitan', 'metropolitan'], ['Ratnanagar Municipality', 'municipality'], ['Khairahani Municipality', 'municipality'], ['Kalika Municipality', 'municipality'], ['Madi Municipality', 'municipality'], ['Rapti Municipality', 'municipality'], ['Ichchhakamana Rural Municipality', 'rural_municipality']],
    Dhading: [['Nilkantha Municipality', 'municipality'], ['Dhunibesi Municipality', 'municipality'], ['Khaniyabas Rural Municipality', 'rural_municipality'], ['Gajuri Rural Municipality', 'rural_municipality'], ['Galchhi Rural Municipality', 'rural_municipality'], ['Thakre Rural Municipality', 'rural_municipality'], ['Siddhalek Rural Municipality', 'rural_municipality'], ['Benighat Rorang Rural Municipality', 'rural_municipality'], ['Ghangphedi Rural Municipality', 'rural_municipality'], ['Dhunibeshi'.replace('Dhunibeshi','K integrating') && 'Kewalpur Rural Municipality', 'rural_municipality'], ['Jyamrung Rural Municipality', 'rural_municipality'], ['Salyantar Rural Municipality', 'rural_municipality'], ['Netrawati Rural Municipality', 'rural_municipality'], ['Rubivalley Rural Municipality', 'rural_municipality'], ['Tripura Sundari Rural Municipality', 'rural_municipality'], ['Gangajamuna Rural Municipality', 'rural_municipality']],
    Kavrepalanchok: [['Dhulikhel Municipality', 'municipality'], ['Banepa Municipality', 'municipality'], ['Panauti Municipality', 'municipality'], ['Panchkhal Municipality', 'municipality'], ['Namobuddha Municipality', 'municipality'], ['Mandandeupur Municipality', 'municipality'], ['Khanikhola Rural Municipality', 'rural_municipality'], ['Roshi Rural Municipality', 'rural_municipality'], ['Chaurideurali Rural Municipality', 'rural_municipality'], ['Mahabharat Rural Municipality', 'rural_municipality'], ['Temal Rural Municipality', 'rural_municipality'], ['Bethanchok Rural Municipality', 'rural_municipality'], ['Bhumlu Rural Municipality', 'rural_municipality']],
    Sindhuli: [['Kamalamai Municipality', 'municipality'], ['Dudhouli Municipality', 'municipality'], ['Golanjor Municipality', 'municipality'], ['Ghyanglekh Rural Municipality', 'rural_municipality'], ['Marin Rural Municipality', 'rural_municipality'], ['Sunkoshi Rural Municipality', 'rural_municipality'], ['Tinpatan Rural Municipality', 'rural_municipality'], ['Hariharpurgadhi Rural Municipality', 'rural_municipality'], ['Sindholi'.replace('Sindholi','Phikkal Rural Municipality'), 'rural_municipality']],
    Nuwakot: [['Bidur Municipality', 'municipality'], ['Belkotgadhi Municipality', 'municipality'], ['Kakani Rural Municipality', 'rural_municipality'], ['Shivapuri Rural Municipality', 'rural_municipality'], ['Panchakanya Rural Municipality', 'rural_municipality'], ['Likhu Rural Municipality', 'rural_municipality'], ['Tadi Rural Municipality', 'rural_municipality'], ['Dupcheshwar Rural Municipality', 'rural_municipality'], ['Meghang Rural Municipality', 'rural_municipality'], ['Suryagadhi Rural Municipality', 'rural_municipality'], ['Icchakamana'.replace('Icchakamana','Bagmati Rural Municipality'), 'rural_municipality']],
    Rasuwa: [['Uttargaya Rural Municipality', 'rural_municipality'], ['Kalika Rural Municipality', 'rural_municipality'], ['Gosaikunda Rural Municipality', 'rural_municipality'], ['Naukunda Rural Municipality', 'rural_municipality'], ['Aamachhodingmo Rural Municipality', 'rural_municipality']],
    Dolakha: [['Bhimeshwar Municipality', 'municipality'], ['Jiri Municipality', 'municipality'], ['Kalinchok Rural Municipality', 'rural_municipality'], ['Melung Rural Municipality', 'rural_municipality'], ['Baiteshwar Rural Municipality', 'rural_municipality'], ['Bigu Rural Municipality', 'rural_municipality'], ['Gaurishankar Rural Municipality', 'rural_municipality'], ['Shailung Rural Municipality', 'rural_municipality'], ['Ward'.replace('Ward','Tamakoshi Rural Municipality'), 'rural_municipality']],
    Sindhupalchok: [['Chautara Sangachowkgadhi Municipality', 'municipality'], ['Melamchi Municipality', 'municipality'], ['Barhabise Municipality', 'municipality'], ['Bhotekoshi Rural Municipality', 'rural_municipality'], ['Panchpokhari Thangpal Rural Municipality', 'rural_municipality'], ['Indrawati Rural Municipality', 'rural_municipality'], ['Jugal Rural Municipality', 'rural_municipality'], ['Helambu Rural Municipality', 'rural_municipality'], ['Balephi Rural Municipality', 'rural_municipality'], ['Lisankhu Pakhar Rural Municipality', 'rural_municipality'], ['Sunkoshi Rural Municipality', 'rural_municipality'], ['Tripurasundari Rural Municipality', 'rural_municipality']],
  },
  Koshi: { Morang: [['Biratnagar Metropolitan', 'metropolitan'], ['Belbari Municipality', 'municipality'], ['Pathari-Shanishchare Municipality', 'municipality'], ['Rangeli Municipality', 'municipality'], ['Sundarharaicha Municipality', 'municipality'], ['Letang Municipality', 'municipality']], Sunsari: [['Itahari Sub-Metropolitan', 'sub_metropolitan'], ['Dharan Sub-Metropolitan', 'sub_metropolitan'], ['Inaruwa Municipality', 'municipality'], ['Duhabi Municipality', 'municipality']], Jhapa: [['Bhadrapur Municipality', 'municipality'], ['Damak Municipality', 'municipality'], ['Birtamod Municipality', 'municipality'], ['Mechinagar Municipality', 'municipality'], ['Kankai Municipality', 'municipality']], Ilam: [['Ilam Municipality', 'municipality'], ['Deumai Municipality', 'municipality']] },
  Madhesh: { Parsa: [['Birgunj Metropolitan', 'metropolitan'], ['Bahudarmai Municipality', 'municipality'], ['Parsagadhi Municipality', 'municipality']], Bara: [['Kalaiya Sub-Metropolitan', 'sub_metropolitan'], ['Jitpur Simara Sub-Metropolitan', 'sub_metropolitan'], ['Kolhabi Municipality', 'municipality']], Dhanusha: [['Janakpurdham Sub-Metropolitan', 'sub_metropolitan'], ['Chhireshwarnath Municipality', 'municipality'], ['Dhanushadham Municipality', 'municipality']], Sarlahi: [['Malangwa Municipality', 'municipality'], ['Bagmati Municipality', 'municipality']], Rautahat: [['Chandrapur Municipality', 'municipality'], ['Garuda Municipality', 'municipality']], Siraha: [['Siraha Municipality', 'municipality'], ['Lahan Municipality', 'municipality']], Mahottari: [['Jaleshwar Municipality', 'municipality'], ['Bardibas Municipality', 'municipality']] },
  Gandaki: { Kaski: [['Pokhara Metropolitan', 'metropolitan'], ['Annapurna Rural Municipality', 'rural_municipality'], ['Machhapuchchhre Rural Municipality', 'rural_municipality'], ['Madi Rural Municipality', 'rural_municipality'], ['Rupa Rural Municipality', 'rural_municipality']], Syangja: [['Putalibazar Municipality', 'municipality'], ['Waling Municipality', 'municipality']], Tanahun: [['Damauli'.replace('Damauli','Byas Municipality'), 'municipality'], ['Shuklagandaki Municipality', 'municipality']], Lamjung: [['Besishahar Municipality', 'municipality'], ['Madhyanepal Municipality', 'municipality']], Baglung: [['Baglung Municipality', 'municipality'], ['Galkot Municipality', 'municipality']], Gorkha: [['Gorkha Municipality', 'municipality'], ['Palungtar Municipality', 'municipality']], Nawalpur: [['Kawasoti Municipality', 'municipality'], ['Gaindakot Municipality', 'municipality']], Parbat: [['Kushma Municipality', 'municipality']], Myagdi: [['Beni Municipality', 'municipality']] },
  Lumbini: { Rupandehi: [['Lumbini Sanskritik Municipality', 'municipality'], ['Siddharthanagar Municipality', 'municipality'], ['Devdaha Municipality', 'municipality'], ['Butwal Sub-Metropolitan', 'sub_metropolitan'], ['Tilottama Municipality', 'municipality'], ['Sainamaina Municipality', 'municipality']], Banke: [['Nepalgunj Sub-Metropolitan', 'sub_metropolitan'], ['Kohalpur Municipality', 'municipality'], ['Narainapur Rural Municipality', 'rural_municipality']], Kapilvastu: [['Kapilvastu Municipality', 'municipality'], ['Banganga Municipality', 'municipality'], ['Buddhabhumi Municipality', 'municipality']], Dang: [['Ghorahi Sub-Metropolitan', 'sub_metropolitan'], ['Tulsipur Sub-Metropolitan', 'sub_metropolitan'], ['Lamahi Municipality', 'municipality']], Palpa: [['Tansen Municipality', 'municipality'], ['Rampur Municipality', 'municipality']], Bardiya: [['Gulariya Municipality', 'municipality'], ['Madhuwan Municipality', 'municipality']], Gulmi: [['Tamghas Municipality', 'municipality'], ['Resunga Municipality', 'municipality']], Arghakhanchi: [['Sandhikharka Municipality', 'municipality'], ['Sitganga Municipality', 'municipality']], Pyuthan: [['Pyuthan Municipality', 'municipality'], ['Sworgadwari Municipality', 'municipality']], Rolpa: [['Rolpa'.replace('Rolpa','Liwang Municipality'), 'municipality'], ['Runtigadhi Rural Municipality', 'rural_municipality']], Rukum_East: [['Putha Uttarganga Rural Municipality', 'rural_municipality'], ['Bhume Rural Municipality', 'rural_municipality']], Parasi: [['Parasi'.replace('Parasi','Ramgram Municipality'), 'municipality'], ['Sunwal Municipality', 'municipality']] },
  Karnali: { Surkhet: [['Birendranagar Municipality', 'municipality'], ['Gurbhakot Municipality', 'municipality']], Dailekh: [['Dailekh Municipality', 'municipality'], ['Dullu Municipality', 'municipality']], Salyan: [['Sharada Municipality', 'municipality'], ['Bagchaur Municipality', 'municipality']], Jajarkot: [['Bheri Municipality', 'municipality'], ['Junichande Rural Municipality', 'rural_municipality']], Jumla: [['Chandannath Municipality', 'municipality']], Kalikot: [['Khandachakra Municipality', 'municipality']], Rukum_West: [['Musikot Municipality', 'municipality'], ['Chaurjahari Municipality', 'municipality']], Humla: [['Simkot Rural Municipality', 'rural_municipality']], Mugu: [['Chhayanath Rara Municipality', 'municipality']], Dolpa: [['Thuli Bheri Municipality', 'municipality']] },
  Sudurpashchim: { Kailali: [['Dhangadhi Sub-Metropolitan', 'sub_metropolitan'], ['Tikapur Municipality', 'municipality'], ['Godawari Municipality', 'municipality'], ['Gauriganga Municipality', 'municipality']], Kanchanpur: [['Bhimdatta Municipality', 'municipality'], ['Punarbas Municipality', 'municipality'], ['Mahakali Municipality', 'municipality'], ['Shuklaphanta Municipality', 'municipality']], Doti: [['Dipayal Silgadhi Municipality', 'municipality']], Dadeldhura: [['Amargadhi Municipality', 'municipality'], ['Parashuram Municipality', 'municipality']], Baitadi: [['Baitadi Municipality', 'municipality'], ['Dasharathchand Municipality', 'municipality']], Darchula: [['Mahakali Municipality', 'municipality'], ['Shailyashikhar Municipality', 'municipality']], Achham: [['Mangalsen Municipality', 'municipality'], ['Kamalbazar Municipality', 'municipality']], Bajhang: [['Jaya Prithvi Municipality', 'municipality']], Bajura: [['Badimalika Municipality', 'municipality']] },
};

// Hetauda ward count: 19. All eligible → local fee.
const HETAUDA_WARDS = { from: 1, to: 19 };

async function main() {
  await sql.begin(async (tx) => {
    for (const name of PROVINCES) {
      await tx`INSERT INTO provinces (name) VALUES (${name}) ON CONFLICT DO NOTHING`;
    }
    const provRows = await tx`SELECT id, name FROM provinces`;
    const provId = Object.fromEntries(provRows.map((r) => [r.name, r.id]));

    for (const [prov, districts] of Object.entries(DISTRICTS)) {
      for (const d of districts) {
        await tx`INSERT INTO districts (province_id, name) VALUES (${provId[prov]}, ${d})
                 ON CONFLICT DO NOTHING`;
      }
    }
    const distRows = await tx`
      SELECT d.id, d.name, p.name AS province FROM districts d JOIN provinces p ON p.id = d.province_id`;
    const distId = Object.fromEntries(distRows.map((r) => [`${r.province}|${r.name}`, r.id]));

    for (const [prov, muns] of Object.entries(MUNICIPALITIES)) {
      for (const [dist, list] of Object.entries(muns)) {
        for (const [name, kind] of list) {
          await tx`INSERT INTO municipalities (district_id, name, kind) VALUES (${distId[`${prov}|${dist}`]}, ${name}, ${kind})
                   ON CONFLICT DO NOTHING`;
        }
      }
    }

    // Delivery zones
    const zoneCount = await tx`SELECT count(*)::int AS n FROM delivery_zones`;
    if (zoneCount[0].n === 0) {
      const hetauda = await tx`
        SELECT id FROM municipalities
        WHERE name = 'Hetauda Sub-Metropolitan City' LIMIT 1`;
      if (hetauda[0]) {
        await tx`INSERT INTO delivery_zones (municipality_id, ward_from, ward_to, fee_npr)
                 VALUES (${hetauda[0].id}, ${HETAUDA_WARDS.from}, ${HETAUDA_WARDS.to}, 100)`;
      }
      // Fallback courier zone (municipality_id NULL) — outside valley
      await tx`INSERT INTO delivery_zones (municipality_id, ward_from, ward_to, fee_npr)
               VALUES (NULL, NULL, NULL, 250)`;
    }

    // Store settings singleton
    await tx`
      INSERT INTO store_settings (id, admin_phone_e164, local_hetauda_fee_npr, outside_valley_fee_npr, esewa_mode)
      VALUES (1, ${process.env.ADMIN_PHONE_E164 || '+9779800000000'}, 100, 250, 'manual_qr')
      ON CONFLICT (id) DO NOTHING`;

    // ---- Demo catalog (published, ready to view) ----
    const prodCount = await tx`SELECT count(*)::int AS n FROM products`;
    if (prodCount[0].n === 0) {
      const demo = [
        {
          slug: 'cotton-bedsheet-floral-double',
          title: 'Pure Cotton Floral Bedsheet',
          description:
            'Soft breathable 100% cotton double bedsheet with two matching pillow covers. Color-fast, easy wash, ideal for everyday use.',
          material: 'Cotton',
          price: 1450,
          compare: 1799,
          colors: ['Sky Blue', 'Rose Pink', 'Ivory White'],
          sizes: ['Single', 'Double', 'Queen', 'King'],
        },
        {
          slug: 'glace-cotton-solid-premium',
          title: 'Premium Glace Cotton Solid Bedsheet',
          description:
            'Silky-touch glace cotton bedsheet with deep pockets for thick mattresses. Wrinkle-resistant sheen finish.',
          material: 'Glace Cotton',
          price: 1899,
          compare: null,
          colors: ['Teal Green', 'Maroon', 'Grey'],
          sizes: ['Double', 'Queen'],
        },
        {
          slug: 'microfiber-everyday-set',
          title: 'Everyday Microfiber Bedsheet Set',
          description:
            'Lightweight quick-dry microfiber bedsheet. Budget friendly and durable for daily use.',
          material: 'Microfiber',
          price: 950,
          compare: 1200,
          colors: ['Navy Blue', 'Beige'],
          sizes: ['Single', 'Double'],
        },
      ];
      for (const p of demo) {
        const [prod] = await tx`
          INSERT INTO products (slug, title, description, material, compare_at_price_npr, is_published, is_featured)
          VALUES (${p.slug}, ${p.title}, ${p.description}, ${p.material}, ${p.compare}, true, true)
          RETURNING id`;
        for (const ci of p.colors) {
          for (const [si, size] of p.sizes.entries()) {
            await tx`
              INSERT INTO product_variants (product_id, size, color, price_npr, stock_qty)
              VALUES (${prod.id}, ${size}, ${ci}, ${p.price + si * 200}, ${12 - si * 3})`;
          }
        }
      }
    }
  });
  console.log('Seed complete: geo + zones + settings + demo catalog.');
  await sql.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
