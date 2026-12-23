/**
 * Optional development-only hackathon demonstration dataset.
 * Usage: npm.cmd --prefix server run seed-demo
 *
 * Keeps demo records tagged with is_demo = 1 and never overwrites real user data.
 */
const { db, createNotification } = require('../src/db');
const { recalculateMatchesForLost, recalculateMatchesForFound } = require('../src/services/matching');

function main() {
  const existing = db.prepare("SELECT COUNT(*) AS c FROM lost_items WHERE report_id = 'LST-DEMO-0001'").get().c;
  if (existing > 0) {
    console.log('Demo dataset already seeded. Nothing changed.');
    return;
  }

  const today = new Date().toISOString().slice(0, 10);

  const l1 = db.prepare(`
    INSERT OR IGNORE INTO lost_items
      (report_id, reporter_id, reporter_label, item_name, category, description, brand, color, date_lost, time_lost, location, extra_info, private_details, status, is_demo)
    VALUES ('LST-DEMO-0001', NULL, 'Demo Student Desk', 'Casio fx-991EX Scientific Calculator', 'Calculators',
            'Lost black scientific calculator after engineering mathematics lecture near middle seating.', 'Casio', 'Black',
            ?, '10:30', 'AS Block (Academic Block)', 'Inside a light grey slide cover', 'Small initials K.S. scratched behind battery lid', 'Reported', 1)
  `).run(today);

  const f1 = db.prepare(`
    INSERT OR IGNORE INTO found_items
      (report_id, reporter_id, reporter_label, item_name, category, description, brand, color, date_found, time_found, location, storage_location, extra_info, private_details, verification_question, status, is_demo)
    VALUES ('FND-DEMO-0001', NULL, 'Campus Security Desk', 'Casio fx-991EX Calculator', 'Calculators',
            'Found black Casio scientific calculator with sliding case left on desk in Academic Block.', 'Casio', 'Black',
            ?, '11:45', 'AS Block (Academic Block)', 'Submitted to campus security', 'Clean working display', 'Initials K.S. etched on back battery door',
            'Are there any initials or unique marks on the back of the calculator?', 'Available', 1)
  `).run(today);

  const f2 = db.prepare(`
    INSERT OR IGNORE INTO found_items
      (report_id, reporter_id, reporter_label, item_name, category, description, brand, color, date_found, time_found, location, storage_location, extra_info, private_details, verification_question, status, is_demo)
    VALUES ('FND-DEMO-0002', NULL, 'Library Helpdesk', 'Hydro Steel Water Bottle', 'Water Bottles',
            'Insulated matte teal stainless steel bottle found near reading hall desk 12.', 'Milton', 'Teal',
            ?, '15:10', 'Central Library', 'Submitted to the lost and found collection centre', 'Minor dent near rim', 'Blue hexagon sticker on base',
            'Describe any sticker or mark on the bottom of the bottle.', 'Available', 1)
  `).run(today);

  db.prepare(`
    INSERT OR IGNORE INTO lost_items
      (report_id, reporter_id, reporter_label, item_name, category, description, brand, color, date_lost, time_lost, location, extra_info, private_details, status, is_demo)
    VALUES ('LST-DEMO-0002', NULL, 'Demo Faculty Desk', 'Brown Leather Wallet', 'Wallets',
            'Bi-fold brown wallet misplaced near food court billing counter.', 'Wildcraft', 'Brown',
            ?, '13:15', 'Main Cafeteria / Food Court', 'Contains college library card', 'Has red stitching inside coin flap', 'Reported', 1)
  `).run(today);

  recalculateMatchesForLost(db, createNotification, Number(l1.lastInsertRowid));
  recalculateMatchesForFound(db, createNotification, Number(f1.lastInsertRowid));
  recalculateMatchesForFound(db, createNotification, Number(f2.lastInsertRowid));

  console.log('Seeded CampFound CD01 demo dataset and computed intelligent rule-based matches!');
}

main();
