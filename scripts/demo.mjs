// Invented stories from invented outlets, for working on the design offline.
import { buildEdition } from './edition.mjs';
import { idFor } from './parse.mjs';

const sources = { wire: 'Sample Wire', post: 'Sample Post', courier: 'Sample Courier', herald: 'Sample Herald', signal: 'Sample Signal', review: 'Sample Review' };
// section | hours ago | source | title | summary
const rows = `
world|1|wire|Coastal nations sign treaty to protect the high seas after a decade of talks|The agreement creates protected zones across a third of international waters and sets up a shared fund to patrol them. Ratification is expected to take two years.
world|1.6|post|High seas treaty signed as coastal nations end decade of talks|Delegates applauded for four minutes. The harder question, who pays for patrols, was left to a working group.
world|2.2|courier|What the high seas treaty signed by coastal nations actually changes|Fishing quotas, seabed mining and shipping lanes would all fall under new rules.
world|3|herald|Fishing fleets warn high seas treaty will push coastal nations into disputes|Industry groups say the protected zones overlap with their most productive grounds.
world|4|review|Coastal nations' high seas treaty: the five sticking points|A clause on seabed mining nearly ended negotiations on Tuesday night.
world|2|post|Night trains return to the northern line after eleven years|Sleeper services will run four times a week, with tickets starting below the price of a budget flight.
world|5|wire|Flood defences hold as river crests above the old city|Officials credited new upstream reservoirs. Two outlying villages were evacuated as a precaution.
world|6|courier|River crests above old city but flood defences hold|Residents spent the night moving furniture upstairs before the all-clear came at dawn.
world|8|herald|Capital votes to close its ring road to private cars on Sundays|The trial begins in spring and covers 14 kilometres.
india|1.2|post|Monsoon forecasting centre opens in Pune with public data|Farmers will get village-level forecasts by text message.
india|5|courier|Metro line links the airport to the old town at last|Trains run every nine minutes.
india|8|herald|A stepwell is cleaned, and the water comes back|Volunteers removed forty truckloads of silt.
business|1.5|signal|Central bank holds interest rates and hints at a spring cut|Policymakers voted seven to two to hold. The statement dropped a line warning that inflation remained too high.
business|2|wire|Interest rates held as central bank signals spring cut|Bond yields fell within minutes of the announcement.
business|3|post|Central bank interest rates decision: what a spring cut means for mortgages|Lenders have already begun repricing two-year fixed deals.
business|5|courier|The shipping company that decided to slow down|Cutting speed by a fifth saved more fuel than its new fleet did.
business|7|review|Why small bakeries are buying their own mills|Flour prices have doubled in three years, and customers can taste the difference.
business|11|signal|Office landlords try a new pitch: fewer desks, more daylight|
biotech|5|signal|Enzyme maker cuts the washing cycle to cold water only|The new blend works at 15 degrees and goes on sale in spring.
biotech|9|post|New enzyme lets washing cycle run on cold water only|Rivals are testing similar blends.
biotech|14|review|Fermented protein plant doubles capacity before it opens|Demand from bakers and pet food makers outran the plan.
biotech|30|courier|Farmers trial a microbe that replaces a third of fertiliser|
capability|4|wire|Capability centres hire more engineers than accountants for the first time|Finance work is still growing, but product teams are growing faster.
capability|12|herald|Shared services team closes the books in two days|It took eleven days three years ago.
capability|26|signal|Second-tier cities win a third of new capability centres|Lower attrition matters more than lower rent, managers say.
technology|0.7|signal|Open-source chip design reaches its first mass-market phone|The handset uses a processor anyone can inspect, modify and manufacture without paying a licence fee.
technology|1.4|review|First mass-market phone with open-source chip design goes on sale|Early benchmarks put it level with mid-range rivals, with better battery life.
technology|4|post|A browser that forgets everything by default|Its makers say history should be something you choose to keep.
technology|6|signal|Repair kits outsell new laptops at one manufacturer|Spare screens and batteries now bring in more revenue than hardware.
technology|9|herald|Satellite internet comes to the last unconnected island school|Forty-one pupils logged on together on Monday morning.
science|2.5|review|Telescope spots water vapour on a planet twice the size of Earth|The signal appeared in all six observations, though the team cautions that the planet is too hot for oceans.
science|3.5|wire|Water vapour spotted on planet twice the size of Earth, telescope team says|Follow-up observations are booked for the autumn.
science|7|post|Crows remember a kindness for at least a decade|Researchers returned to the same park ten years on. The birds had not forgotten them.
science|10|courier|The deepest cave survey yet finds a river nobody knew about|
climate|3|courier|Heat pumps overtake gas boilers in new homes for the first time|Installations rose by 38 percent in a year as running costs fell.
climate|6|herald|A drained wetland is back, and so are the cranes|Eleven breeding pairs were counted this season, up from none.
climate|9|wire|Offshore wind farm powers up two months early|
health|2|herald|A single-dose malaria vaccine clears its largest trial|Protection held at 77 percent after a year among more than nine thousand children.
health|2.8|wire|Malaria vaccine clears largest trial with a single dose|Regulators are expected to review the data within months.
health|8|post|The hospital that prescribes gardening|Patients on the scheme needed fewer return visits.
culture|4|review|The lost reel: a silent film resurfaces in a village cinema|It had been used to prop up a projector since the 1950s.
culture|7|post|A novelist's last book arrives with half its pages blank|The publisher says that is exactly how it was delivered.
culture|12|courier|Why every museum suddenly wants a listening room|
sport|1|herald|Teenager wins mountain stage on her first grand tour|She attacked with nine kilometres left and nobody could follow.
sport|1.9|post|Teenager wins grand tour mountain stage at first attempt|The favourites finished more than two minutes behind.
sport|6|wire|Underdogs reach cup final on penalties after a goalless night|Their goalkeeper saved three.
sport|13|courier|The groundskeeper who has never watched a match|`;

export function demoEdition(config, now = Date.now()) {
  const articles = rows.trim().split('\n').map((row, rank) => {
    const [section, hours, source, title, summary] = row.split('|');
    const url = `https://example.com/${idFor(title)}`;
    return { id: idFor(url), title, url, summary, source, section, at: now - hours * 36e5, image: '', rank: rank % 9 };
  });
  return buildEdition({ articles, config: { ...config, sources }, now, sample: true, health: Object.keys(sources).map(source => ({ source, section: 'world', ok: true, count: 6 })) });
}
