import type { EventCategory } from '../types/event';

/** One demo event, before it is stored. Seats available start equal to totalSeats. */
export interface SeedEvent {
  code: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  ticketPriceInPaise: number;
  totalSeats: number;
}

interface Template {
  code: string;
  name: string;
  /** "Venue name, City": the city is whatever follows the last comma. */
  venue: string;
  category: EventCategory;
  /** Whole days after the day of `now`. 15 to 59, so every start is 14 to 60 days away. */
  daysAhead: number;
  /** Start time in UTC, as "HH:MM". 13:30 UTC is 19:00 in India. */
  timeUtc: string;
  priceInRupees: number;
  totalSeats: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Real venues, invented events: every name ends in "(Demo)" and every code starts with DEMO-,
// so nobody reads this as a real schedule. Prices are written in rupees and stored in paise.
const TEMPLATES: Template[] = [
  {
    code: 'DEMO-MUM-INDIE-01',
    name: 'Winter Indie Night (Demo)',
    venue: 'Jio World Garden, Mumbai',
    category: 'CONCERT',
    daysAhead: 16,
    timeUtc: '13:30',
    priceInRupees: 1499,
    totalSeats: 2000,
  },
  {
    code: 'DEMO-DEL-SUFI-01',
    name: 'Sufi Evenings Live (Demo)',
    venue: 'Siri Fort Auditorium, New Delhi',
    category: 'CONCERT',
    daysAhead: 22,
    timeUtc: '13:00',
    priceInRupees: 999,
    totalSeats: 1200,
  },
  {
    code: 'DEMO-BLR-DEVSUMMIT-01',
    name: 'Bengaluru Developer Summit (Demo)',
    venue: 'Palace Grounds, Bengaluru',
    category: 'CONFERENCE',
    daysAhead: 30,
    timeUtc: '04:00',
    priceInRupees: 2499,
    totalSeats: 800,
  },
  {
    code: 'DEMO-HYD-AIMEETUP-01',
    name: 'Hyderabad AI Builders Meetup (Demo)',
    venue: 'T-Hub, Hyderabad',
    category: 'CONFERENCE',
    daysAhead: 18,
    timeUtc: '12:30',
    priceInRupees: 0,
    totalSeats: 250,
  },
  {
    code: 'DEMO-CHN-T20-01',
    name: 'Chennai T20 Showcase Match (Demo)',
    venue: 'M. A. Chidambaram Stadium, Chennai',
    category: 'SPORTS',
    daysAhead: 35,
    timeUtc: '13:30',
    priceInRupees: 799,
    totalSeats: 25000,
  },
  {
    code: 'DEMO-KOL-FOOTBALL-01',
    name: 'Kolkata City Football Cup (Demo)',
    venue: 'Salt Lake Stadium, Kolkata',
    category: 'SPORTS',
    daysAhead: 41,
    timeUtc: '11:30',
    priceInRupees: 499,
    totalSeats: 40000,
  },
  {
    code: 'DEMO-PUN-NATAK-01',
    name: 'Marathi Natak Repertory Evening (Demo)',
    venue: 'Balgandharva Rangmandir, Pune',
    category: 'THEATRE',
    daysAhead: 20,
    timeUtc: '13:00',
    priceInRupees: 350,
    totalSeats: 900,
  },
  {
    code: 'DEMO-AMD-STAGE-01',
    name: 'Gujarati Stage Classics (Demo)',
    venue: 'Tagore Memorial Hall, Ahmedabad',
    category: 'THEATRE',
    daysAhead: 27,
    timeUtc: '14:00',
    priceInRupees: 250,
    totalSeats: 600,
  },
  {
    code: 'DEMO-JAI-FOLKLIT-01',
    name: 'Folk & Literature Weekend (Demo)',
    venue: 'Diggi Palace, Jaipur',
    category: 'FESTIVAL',
    daysAhead: 48,
    timeUtc: '04:30',
    priceInRupees: 750,
    totalSeats: 3000,
  },
  {
    code: 'DEMO-COK-FOODFEST-01',
    name: 'Backwater Food Festival (Demo)',
    venue: 'Marine Drive Grounds, Kochi',
    category: 'FESTIVAL',
    daysAhead: 55,
    timeUtc: '10:30',
    priceInRupees: 199,
    totalSeats: 5000,
  },
  {
    code: 'DEMO-GOI-COMEDY-01',
    name: 'Stand-up Comedy Night (Demo)',
    venue: 'Kala Academy, Panaji',
    category: 'OTHER',
    daysAhead: 25,
    timeUtc: '14:30',
    priceInRupees: 699,
    totalSeats: 700,
  },
  {
    code: 'DEMO-IXC-PHOTOWALK-01',
    name: 'Photography Walk and Workshop (Demo)',
    venue: 'Rock Garden, Chandigarh',
    category: 'OTHER',
    daysAhead: 58,
    timeUtc: '02:30',
    priceInRupees: 1200,
    totalSeats: 60,
  },
];

/**
 * The 12 demo events, dated relative to `now`: each starts on a whole-day offset from the day
 * of `now`, so for one `now` the result never changes, and moving `now` moves every date by the
 * same amount. Every start is 14 to 60 days after `now`, so a deployed demo stays upcoming
 * through the review period.
 */
export function buildSeedEvents(now: Date): SeedEvent[] {
  const startOfDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return TEMPLATES.map((template) => {
    const [hours = 0, minutes = 0] = template.timeUtc.split(':').map(Number);
    return {
      code: template.code,
      name: template.name,
      venue: template.venue,
      category: template.category,
      startsAt: new Date(
        startOfDay + template.daysAhead * DAY_MS + (hours * 60 + minutes) * 60 * 1000,
      ),
      ticketPriceInPaise: template.priceInRupees * 100,
      totalSeats: template.totalSeats,
    };
  });
}
