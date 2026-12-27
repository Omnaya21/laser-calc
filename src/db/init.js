const fs = require('fs');
const path = require('path');
const pool = require('./pool');
const { seedWorkshopDefaults } = require('./defaults');

async function migrateLegacyUsersToWorkshops(client) {
  // Backfill any v1 users that don't yet have a workshop_id
  const orphans = await client.query('SELECT id, name FROM users WHERE workshop_id IS NULL');
  for (const user of orphans.rows) {
    const legacySet = await client.query(
      'SELECT * FROM user_settings WHERE user_id = $1',
      [user.id]
    );
    const bizName =
      legacySet.rows[0] && legacySet.rows[0].business_name
        ? legacySet.rows[0].business_name
        : `${user.name}'s Workshop`;

    const wsRes = await client.query(
      'INSERT INTO workshops (name) VALUES ($1) RETURNING id',
      [bizName]
    );
    const workshopId = wsRes.rows[0].id;

    await client.query(
      "UPDATE users SET workshop_id = $1, role = COALESCE(role, 'admin') WHERE id = $2",
      [workshopId, user.id]
    );

    if (legacySet.rows.length > 0) {
      const s = legacySet.rows[0];
      await client.query(
        `INSERT INTO workshop_settings (
          workshop_id, business_name, logo_data_url, currency_code, currency_symbol,
          cut_hourly_rate, engrave_hourly_rate, electricity_hourly_rate,
          labor_hourly_rate, default_margin_percent
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT (workshop_id) DO NOTHING`,
        [
          workshopId,
          s.business_name,
          s.logo_data_url,
          s.currency_code,
          s.currency_symbol,
          s.cut_hourly_rate,
          s.engrave_hourly_rate,
          s.electricity_hourly_rate,
          s.labor_hourly_rate,
          s.default_margin_percent,
        ]
      );
    }

    await client.query(
      'UPDATE materials SET workshop_id = $1 WHERE user_id = $2 AND workshop_id IS NULL',
      [workshopId, user.id]
    );
    await client.query(
      'UPDATE quotes SET workshop_id = $1 WHERE user_id = $2 AND workshop_id IS NULL',
      [workshopId, user.id]
    );
    await seedWorkshopDefaults(client, workshopId, user.id);
  }
}

async function initDatabase(targetPool = pool) {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await targetPool.query(sql);

  const client = await targetPool.connect();
  try {
    await client.query('BEGIN');
    await migrateLegacyUsersToWorkshops(client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  if (!process.env.DATABASE_URL) {
    console.error('Error: DATABASE_URL is not set. Copy .env.example to .env and configure it first.');
    process.exit(1);
  }

  initDatabase()
    .then(() => {
      console.log('Database schema initialized and migrated successfully.');
      return pool.end();
    })
    .catch((err) => {
      console.error('Failed to initialize database:', err.message);
      process.exit(1);
    });
}

module.exports = { initDatabase };
